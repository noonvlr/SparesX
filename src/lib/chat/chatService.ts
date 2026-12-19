import { Types } from "mongoose";
import { connectDB } from "@/lib/db/connect";
import { Conversation, IConversation, conversationPairKey, ensureConversationIndexes } from "@/lib/models/Conversation";
import { Message, IMessage, MessageType } from "@/lib/models/Message";
import { User } from "@/lib/models/User";
import { Product } from "@/lib/models/Product";
import { previewFromMessage, sanitizeChatText } from "@/lib/chat/sanitize";
import {
  allowConversationCreate,
  allowMessageSend,
} from "@/lib/chat/rateLimit";
import { isPeerBlocked } from "@/lib/chat/peerBlock";
import { pickTrustFields } from "@/lib/trust";
import {
  recomputeResponseRate,
  RESPONSE_WINDOW_MS,
} from "@/lib/trust/responseRate";
import {
  MAX_VIEWING_IDS,
  ONLINE_WINDOW_MS,
  TYPING_WINDOW_MS,
  VIEWING_TTL_MS,
  decideChatEmail,
  isRecentlyOnline,
  isViewingConversation,
} from "@/lib/chat/presenceRules";

void User;
void Product;

export { ONLINE_WINDOW_MS, TYPING_WINDOW_MS };

function toOid(id: string | Types.ObjectId) {
  return typeof id === "string" ? new Types.ObjectId(id) : id;
}

function validIds(ids: unknown, max: number): string[] {
  if (!Array.isArray(ids)) return [];
  const out = new Set<string>();
  for (const raw of ids) {
    if (typeof raw !== "string" || !Types.ObjectId.isValid(raw)) continue;
    out.add(raw);
    if (out.size >= max) break;
  }
  return [...out];
}

function isActivelyTyping(
  typingUserId: unknown,
  typingUntil: Date | string | null | undefined,
  peerId: string,
) {
  if (!typingUserId || !typingUntil) return false;
  if (String(typingUserId) !== String(peerId)) return false;
  const t = new Date(typingUntil).getTime();
  if (Number.isNaN(t)) return false;
  return t > Date.now();
}

function sortedPair(a: string, b: string): [string, string] {
  return a < b ? [a, b] : [b, a];
}

export function assertParticipant(
  conversation: IConversation,
  userId: string,
): boolean {
  return conversation.participants.some(
    (p) => String((p as any)?._id || p) === String(userId),
  );
}

export async function getOrCreateConversation(params: {
  userId: string;
  peerId: string;
  productId?: string;
  /** Admin/system bulk sends — skip per-user conversation create limits. */
  skipRateLimit?: boolean;
}) {
  const { userId, peerId, productId, skipRateLimit } = params;
  if (userId === peerId) {
    throw Object.assign(new Error("Cannot chat with yourself"), { status: 400 });
  }
  if (!skipRateLimit && !(await allowConversationCreate(userId))) {
    throw Object.assign(new Error("Too many conversation requests"), {
      status: 429,
    });
  }

  if (await isPeerBlocked(userId, peerId)) {
    throw Object.assign(new Error("You cannot message this user"), {
      status: 403,
    });
  }

  await connectDB();
  await ensureConversationIndexes();

  const peer = await User.findById(peerId).select("_id isBlocked").lean();
  if (!peer || peer.isBlocked) {
    throw Object.assign(new Error("User not found"), { status: 404 });
  }

  if (productId) {
    const product = await Product.findById(productId).select("_id technician").lean();
    if (!product) {
      throw Object.assign(new Error("Product not found"), { status: 404 });
    }
  }

  const [p1, p2] = sortedPair(userId, peerId);
  const pairKey = conversationPairKey(p1, p2);
  const productOid = productId ? toOid(productId) : undefined;

  const pairMatch = {
    $or: [
      { pairKey },
      {
        participants: { $all: [toOid(p1), toOid(p2)], $size: 2 },
      },
    ],
  };

  const filter: Record<string, unknown> = productOid
    ? { productId: productOid, ...pairMatch }
    : {
        $and: [
          { $or: [{ productId: { $exists: false } }, { productId: null }] },
          pairMatch,
        ],
      };

  let conversation = await Conversation.findOne(filter);
  if (conversation) {
    if (!conversation.pairKey) {
      conversation.pairKey = pairKey;
      await conversation.save().catch(() => {});
    }
    return conversation;
  }

  try {
    conversation = await Conversation.create({
      participants: [toOid(p1), toOid(p2)],
      pairKey,
      ...(productOid ? { productId: productOid } : {}),
      unreadCounts: new Map([
        [userId, 0],
        [peerId, 0],
      ]),
    });
    try {
      const { trackMarketplaceEvent } = await import("@/lib/analytics/events");
      void trackMarketplaceEvent({
        type: "chat_start",
        productId: productId || undefined,
      });
    } catch {
      // ignore
    }
  } catch (err: unknown) {
    // Race: another request created the same pair — return existing
    const code = (err as { code?: number })?.code;
    if (code === 11000) {
      conversation = await Conversation.findOne(
        productOid
          ? { pairKey, productId: productOid }
          : {
              pairKey,
              $or: [{ productId: { $exists: false } }, { productId: null }],
            },
      );
      if (!conversation) {
        conversation = await Conversation.findOne({
          participants: { $all: [toOid(p1), toOid(p2)], $size: 2 },
          ...(productOid
            ? { productId: productOid }
            : {
                $or: [{ productId: { $exists: false } }, { productId: null }],
              }),
        });
      }
      if (conversation) return conversation;
    }
    throw err;
  }

  return conversation;
}

export async function listConversations(userId: string, page = 1, limit = 30) {
  await connectDB();
  const skip = (page - 1) * limit;
  const filter = { participants: toOid(userId) };

  const [items, total, unreadRows] = await Promise.all([
    Conversation.find(filter)
      .sort({ lastMessageTime: -1, updatedAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate("participants", "name profilePicture lastSeen role phoneVerified emailVerified kycVerified businessVerified addressVerified isTrusted trustScore activeBadgeKeys specialBadgeKeys createdAt")
      .populate("productId", "name images price brand deviceModel slug status")
      .lean(),
    Conversation.countDocuments(filter),
    Message.aggregate([
      {
        $match: {
          receiverId: toOid(userId),
          read: false,
          deletedFor: { $ne: toOid(userId) },
        },
      },
      { $group: { _id: "$conversationId", count: { $sum: 1 } } },
    ]),
  ]);

  const unreadByConv = new Map<string, number>(
    unreadRows.map((r: { _id: Types.ObjectId; count: number }) => [
      String(r._id),
      r.count,
    ]),
  );

  const conversations = items.map((c) => {
    const peer = (c.participants as any[]).find(
      (p) => String(p._id) !== String(userId),
    );
    const peerId = peer?._id ? String(peer._id) : "";
    return {
      ...c,
      unreadCount: unreadByConv.get(String(c._id)) || 0,
      peer: peer
        ? {
            ...peer,
            ...pickTrustFields(peer),
            _id: peerId,
            online: isRecentlyOnline(peer.lastSeen),
          }
        : peer,
      peerOnline: isRecentlyOnline(peer?.lastSeen),
      peerTyping: isActivelyTyping(
        (c as any).typingUserId,
        (c as any).typingUntil,
        peerId,
      ),
    };
  });

  return { conversations, total, page, pages: Math.ceil(total / limit) || 1 };
}

export async function getConversationForUser(
  conversationId: string,
  userId: string,
) {
  await connectDB();
  const conversation = await Conversation.findById(conversationId)
    .populate("participants", "name profilePicture lastSeen role phoneVerified emailVerified kycVerified businessVerified addressVerified isTrusted trustScore activeBadgeKeys specialBadgeKeys createdAt")
    .populate("productId", "name images price brand deviceModel slug status")
    .lean();
  if (!conversation) return null;
  if (
    !conversation.participants.some(
      (p: any) => String(p._id || p) === String(userId),
    )
  ) {
    return null;
  }
  const peer = (conversation.participants as any[]).find(
    (p) => String(p._id) !== String(userId),
  );
  const peerId = peer?._id ? String(peer._id) : "";
  const unread = await Message.countDocuments({
    conversationId: conversation._id,
    receiverId: toOid(userId),
    read: false,
    deletedFor: { $ne: toOid(userId) },
  });
  return {
    ...conversation,
    peer: peer
      ? {
          ...peer,
          ...pickTrustFields(peer),
          _id: peerId,
          online: isRecentlyOnline(peer.lastSeen),
        }
      : peer,
    peerOnline: isRecentlyOnline(peer?.lastSeen),
    peerTyping: isActivelyTyping(
      (conversation as any).typingUserId,
      (conversation as any).typingUntil,
      peerId,
    ),
    unreadCount: unread,
  };
}

export async function listMessages(params: {
  conversationId: string;
  userId: string;
  cursor?: string;
  limit?: number;
}) {
  const { conversationId, userId, cursor } = params;
  const limit = Math.min(50, Math.max(1, params.limit ?? 40));
  await connectDB();

  const conversation = await Conversation.findById(conversationId).lean();
  if (!conversation || !assertParticipant(conversation as any, userId)) {
    throw Object.assign(new Error("Forbidden"), { status: 403 });
  }

  const query: Record<string, unknown> = {
    conversationId: toOid(conversationId),
    deletedFor: { $ne: toOid(userId) },
  };
  if (cursor) {
    query.createdAt = { $lt: new Date(cursor) };
  }

  const messages = await Message.find(query)
    .sort({ createdAt: -1 })
    .limit(limit)
    .lean();

  const nextCursor =
    messages.length === limit
      ? messages[messages.length - 1].createdAt.toISOString()
      : null;

  const peerId =
    (conversation.participants as unknown[])
      .map(String)
      .find((id) => id !== String(userId)) || "";

  return {
    messages: messages.reverse(),
    nextCursor,
    hasMore: Boolean(nextCursor),
    peerTyping: isActivelyTyping(
      (conversation as { typingUserId?: unknown }).typingUserId,
      (conversation as { typingUntil?: Date }).typingUntil,
      peerId,
    ),
  };
}

export async function sendMessage(params: {
  conversationId: string;
  senderId: string;
  type?: MessageType;
  text?: string;
  mediaUrl?: string;
  /** Omit to derive from the receiver's `lastSeen` (REST presence). */
  receiverOnline?: boolean;
  /**
   * When true, skip in-app/email notify (receiver has the thread open).
   * A fresh `viewingUntil` lease on the conversation also counts.
   */
  receiverViewing?: boolean;
  /** Admin/system bulk sends — skip per-user message rate limits. */
  skipRateLimit?: boolean;
}) {
  const {
    conversationId,
    senderId,
    type = "text",
    text,
    mediaUrl,
    skipRateLimit = false,
  } = params;

  if (!skipRateLimit && !(await allowMessageSend(senderId))) {
    throw Object.assign(new Error("Too many messages"), { status: 429 });
  }

  await connectDB();
  const conversation = await Conversation.findById(conversationId);
  if (!conversation || !assertParticipant(conversation, senderId)) {
    throw Object.assign(new Error("Forbidden"), { status: 403 });
  }

  const receiverId = conversation.participants
    .map(String)
    .find((id) => id !== senderId);
  if (!receiverId) {
    throw Object.assign(new Error("Invalid conversation"), { status: 400 });
  }

  if (await isPeerBlocked(senderId, receiverId)) {
    throw Object.assign(new Error("You cannot message this user"), {
      status: 403,
    });
  }

  let cleanText: string | undefined;
  let safeImageUrl: string | undefined;
  if (type === "text") {
    cleanText = sanitizeChatText(text || "");
    if (!cleanText) {
      throw Object.assign(new Error("Message text required"), { status: 400 });
    }
  } else if (type === "image") {
    const { sanitizeStoredImageUrl } = await import(
      "@/lib/security/allowedImageUrl"
    );
    const safeMedia = sanitizeStoredImageUrl(mediaUrl, {
      allowGoogleAvatar: false,
    });
    if (!safeMedia) {
      throw Object.assign(new Error("Valid mediaUrl required"), { status: 400 });
    }
    safeImageUrl = safeMedia;
  } else {
    throw Object.assign(new Error("Unsupported message type"), { status: 400 });
  }

  const previousUnread = conversation.unreadCounts.get(receiverId) || 0;

  const receiverViewing =
    params.receiverViewing === true ||
    isViewingConversation(conversation.viewingUntil, receiverId);
  let receiverOnline = params.receiverOnline;
  if (receiverOnline === undefined) {
    if (receiverViewing) {
      receiverOnline = true;
    } else {
      const receiver = await User.findById(receiverId).select("lastSeen").lean();
      receiverOnline = isRecentlyOnline(receiver?.lastSeen);
    }
  }

  const message = await Message.create({
    conversationId: conversation._id,
    senderId: toOid(senderId),
    receiverId: toOid(receiverId),
    type,
    text: cleanText,
    mediaUrl: type === "image" ? safeImageUrl : undefined,
    delivered: receiverOnline,
    deliveredAt: receiverOnline ? new Date() : undefined,
    read: false,
  });

  const preview = previewFromMessage(type, cleanText);
  conversation.lastMessage = preview;
  conversation.lastMessageType = type;
  conversation.lastMessageTime = message.createdAt;
  conversation.lastMessageSenderId = toOid(senderId);

  conversation.unreadCounts.set(receiverId, previousUnread + 1);
  conversation.unreadCounts.set(senderId, 0);
  // Sending ends the sender's typing state (saves the client a stop request).
  if (String(conversation.typingUserId || "") === String(senderId)) {
    conversation.typingUserId = undefined;
    conversation.typingUntil = undefined;
  }
  await conversation.save();

  // Closed-loop responseRate: new inbound burst → opportunity on receiver;
  // first reply within 24h → hit on sender.
  void trackResponseRateOnSend({
    conversationId: conversation._id,
    senderId,
    receiverId,
    messageCreatedAt: message.createdAt,
    previousUnread,
  });

  const notification: Promise<void> = receiverViewing
    ? Promise.resolve()
    : notifyOfflineChatMessage({
        receiverId,
        senderId,
        conversationId: String(conversation._id),
        preview,
        // First unread burst always; also email when recipient looks offline
        // (with cooldown inside notify for follow-up messages).
        sendEmail: previousUnread === 0 || !receiverOnline,
        receiverOnline,
        isFirstUnreadBurst: previousUnread === 0,
      });

  return { message, conversation, receiverId, receiverViewing, notification };
}

async function trackResponseRateOnSend(params: {
  conversationId: Types.ObjectId;
  senderId: string;
  receiverId: string;
  messageCreatedAt: Date;
  previousUnread: number;
}) {
  try {
    const {
      conversationId,
      senderId,
      receiverId,
      messageCreatedAt,
      previousUnread,
    } = params;

    if (previousUnread === 0) {
      await User.updateOne(
        { _id: toOid(receiverId) },
        { $inc: { chatInboundOpportunities: 1 } },
      );
      await recomputeResponseRate(receiverId);
    }

    const lastInbound = await Message.findOne({
      conversationId,
      senderId: toOid(receiverId),
      receiverId: toOid(senderId),
      createdAt: { $lt: messageCreatedAt },
    })
      .sort({ createdAt: -1 })
      .select("_id createdAt")
      .lean();

    if (!lastInbound?.createdAt) return;

    const alreadyReplied = await Message.exists({
      conversationId,
      senderId: toOid(senderId),
      createdAt: {
        $gt: lastInbound.createdAt,
        $lt: messageCreatedAt,
      },
    });
    if (alreadyReplied) return;

    const withinWindow =
      messageCreatedAt.getTime() - new Date(lastInbound.createdAt).getTime() <=
      RESPONSE_WINDOW_MS;
    if (!withinWindow) return;

    await User.updateOne(
      { _id: toOid(senderId) },
      { $inc: { chatResponseHits: 1 } },
    );
    await recomputeResponseRate(senderId);
  } catch (err) {
    console.warn("[chat] responseRate track failed:", err);
  }
}

async function notifyOfflineChatMessage(params: {
  receiverId: string;
  senderId: string;
  conversationId: string;
  preview: string;
  sendEmail: boolean;
  receiverOnline?: boolean;
  isFirstUnreadBurst?: boolean;
}) {
  try {
    const { createNotification } = await import("@/lib/notifications/create");
    const { Notification } = await import("@/lib/models/Notification");
    const deepLink = `/messages?open=${encodeURIComponent(params.conversationId)}`;
    const result = await createNotification({
      userId: params.receiverId,
      type: "chat_message",
      title: "New chat message",
      body: String(params.preview || "You have a new message").slice(0, 200),
      href: deepLink,
      collapseKey: `chat:${params.conversationId}`,
      meta: {
        conversationId: params.conversationId,
        fromUserId: params.senderId,
      },
    });

    if (!params.sendEmail || !result.id) return;

    let lastEmailAt: string | number | null = null;
    if (!result.created && !params.receiverOnline) {
      const existing = await Notification.findById(result.id)
        .select("meta")
        .lean();
      const lastRaw = existing?.meta?.lastEmailAt;
      if (typeof lastRaw === "string" || typeof lastRaw === "number") {
        lastEmailAt = lastRaw;
      }
    }

    const shouldEmail = decideChatEmail({
      sendEmail: params.sendEmail,
      created: result.created,
      isFirstUnreadBurst: Boolean(params.isFirstUnreadBurst),
      receiverOnline: Boolean(params.receiverOnline),
      lastEmailAt,
    });
    if (!shouldEmail) return;

    const receiver = await User.findById(params.receiverId)
      .select("email name")
      .lean();
    if (receiver?.email) {
      const { sendChatMessageEmail } = await import(
        "@/lib/services/emailService"
      );
      const { absoluteUrl } = await import("@/lib/seo/site");
      const sent = await sendChatMessageEmail({
        recipientEmail: receiver.email,
        recipientName: receiver.name || receiver.email.split("@")[0],
        preview: params.preview,
        href: absoluteUrl(deepLink),
      });
      if (sent) {
        await Notification.updateOne(
          { _id: result.id },
          { $set: { "meta.lastEmailAt": new Date().toISOString() } },
        );
      }
    }
  } catch (err) {
    console.warn("[chat] offline notify failed:", err);
  }
}

export async function markConversationRead(params: {
  conversationId: string;
  userId: string;
  /**
   * True when the thread was just opened: also clears the thread's chat
   * notifications even if no message changed state.
   */
  opened?: boolean;
}) {
  const { conversationId, userId, opened = true } = params;
  if (!Types.ObjectId.isValid(conversationId)) {
    throw Object.assign(new Error("Forbidden"), { status: 403 });
  }
  await connectDB();

  const conversation = await Conversation.findById(conversationId);
  if (!conversation || !assertParticipant(conversation, userId)) {
    throw Object.assign(new Error("Forbidden"), { status: 403 });
  }

  const now = new Date();
  const result = await Message.updateMany(
    {
      conversationId: conversation._id,
      receiverId: toOid(userId),
      read: false,
      deletedFor: { $ne: toOid(userId) },
    },
    { $set: { read: true, readAt: now, delivered: true, deliveredAt: now } },
  );

  const counterDirty = (conversation.unreadCounts.get(userId) || 0) !== 0;
  if (result.modifiedCount === 0 && !counterDirty && !opened) {
    return { conversation, modifiedCount: 0, peerIds: [] as string[] };
  }

  if (counterDirty) {
    await Conversation.updateOne(
      { _id: conversation._id },
      { $set: { [`unreadCounts.${userId}`]: 0 } },
    );
    conversation.unreadCounts.set(userId, 0);
  }

  // Clear collapsed chat notifications when the thread is opened.
  try {
    const { Notification } = await import("@/lib/models/Notification");
    await Notification.updateMany(
      {
        user: toOid(userId),
        readAt: null,
        $or: [
          { collapseKey: `chat:${conversationId}` },
          {
            type: "chat_message",
            "meta.conversationId": conversationId,
          },
        ],
      },
      { $set: { readAt: now } },
    );
  } catch (err) {
    console.warn("[chat] mark notifications read failed:", err);
  }

  const senderIds =
    result.modifiedCount > 0
      ? await Message.distinct("senderId", {
          conversationId: conversation._id,
          receiverId: toOid(userId),
          read: true,
          readAt: now,
        })
      : [];

  return {
    conversation,
    modifiedCount: result.modifiedCount,
    peerIds: senderIds.map(String),
  };
}

export async function softDeleteMessage(params: {
  messageId: string;
  userId: string;
}) {
  const { messageId, userId } = params;
  await connectDB();

  const message = await Message.findById(messageId);
  if (!message) {
    throw Object.assign(new Error("Message not found"), { status: 404 });
  }

  const conversation = await Conversation.findById(message.conversationId);
  if (!conversation || !assertParticipant(conversation, userId)) {
    throw Object.assign(new Error("Forbidden"), { status: 403 });
  }

  if (!message.deletedFor.some((id) => String(id) === userId)) {
    message.deletedFor.push(toOid(userId));
    await message.save();
  }

  return message;
}

export async function markMessagesDelivered(params: {
  receiverId: string;
  conversationId?: string;
}) {
  await connectDB();
  const filter: Record<string, unknown> = {
    receiverId: toOid(params.receiverId),
    delivered: false,
  };
  if (params.conversationId) {
    filter.conversationId = toOid(params.conversationId);
  }
  const now = new Date();
  await Message.updateMany(filter, {
    $set: { delivered: true, deliveredAt: now },
  });
}

export async function getTotalUnread(userId: string) {
  await connectDB();
  return Message.countDocuments({
    receiverId: toOid(userId),
    read: false,
    deletedFor: { $ne: toOid(userId) },
  });
}

export async function updateLastSeen(userId: string) {
  await connectDB();
  await User.findByIdAndUpdate(userId, { lastSeen: new Date() });
}

/** Force offline immediately (logout / tab close). */
export async function markUserOffline(userId: string) {
  await connectDB();
  const offlineAt = new Date(Date.now() - ONLINE_WINDOW_MS - 5_000);
  const viewingKey = `viewingUntil.${userId}`;
  await Promise.all([
    User.findByIdAndUpdate(userId, { lastSeen: offlineAt }),
    Conversation.updateMany(
      { typingUserId: toOid(userId) },
      { $unset: { typingUserId: 1, typingUntil: 1 } },
    ),
    Conversation.updateMany(
      { participants: toOid(userId), [viewingKey]: { $exists: true } },
      { $unset: { [viewingKey]: 1 } },
      { timestamps: false },
    ),
  ]);
}

/**
 * Refresh / release "viewing" leases for threads the user has open.
 * Participant check is part of each update filter, so ids for conversations
 * the user is not in are silently ignored.
 */
export async function setConversationViewing(params: {
  userId: string;
  viewing?: unknown;
  stopViewing?: unknown;
  now?: number;
}) {
  const { userId } = params;
  const viewing = validIds(params.viewing, MAX_VIEWING_IDS);
  const stopViewing = validIds(params.stopViewing, MAX_VIEWING_IDS * 2).filter(
    (id) => !viewing.includes(id),
  );
  if (viewing.length === 0 && stopViewing.length === 0) {
    return { viewing: [] as string[], stopped: [] as string[] };
  }

  await connectDB();
  const key = `viewingUntil.${userId}`;
  const until = new Date((params.now ?? Date.now()) + VIEWING_TTL_MS);
  const me = toOid(userId);

  await Promise.all([
    viewing.length
      ? Conversation.updateMany(
          { _id: { $in: viewing.map(toOid) }, participants: me },
          { $set: { [key]: until } },
          { timestamps: false },
        )
      : null,
    stopViewing.length
      ? Conversation.updateMany(
          { _id: { $in: stopViewing.map(toOid) }, participants: me },
          { $unset: { [key]: 1 } },
          { timestamps: false },
        )
      : null,
  ]);

  return { viewing, stopped: stopViewing };
}

export async function setConversationTyping(params: {
  conversationId: string;
  userId: string;
  typing: boolean;
}) {
  const { conversationId, userId, typing } = params;
  if (!Types.ObjectId.isValid(conversationId)) {
    throw Object.assign(new Error("Forbidden"), { status: 403 });
  }
  await connectDB();
  const conversation = await Conversation.findById(conversationId);
  if (!conversation || !assertParticipant(conversation, userId)) {
    throw Object.assign(new Error("Forbidden"), { status: 403 });
  }

  const peerId = conversation.participants
    .map((p) => String(p))
    .find((id) => id !== String(userId));
  if (peerId && (await isPeerBlocked(userId, peerId))) {
    // Silent no-op for blocked peers (do not leak block state via typing).
    return { typingUserId: null, typingUntil: null };
  }

  if (typing) {
    await Conversation.updateOne(
      { _id: conversation._id },
      {
        $set: {
          typingUserId: toOid(userId),
          typingUntil: new Date(Date.now() + TYPING_WINDOW_MS),
        },
      },
    );
    return {
      typingUserId: userId,
      typingUntil: new Date(Date.now() + TYPING_WINDOW_MS),
    };
  }

  if (String(conversation.typingUserId || "") === String(userId)) {
    await Conversation.updateOne(
      { _id: conversation._id },
      { $unset: { typingUserId: 1, typingUntil: 1 } },
    );
  }
  return { typingUserId: null, typingUntil: null };
}

/** Admin: list all conversations for dispute review (bypasses participant check). */
export async function adminListConversations(params: {
  page?: number;
  limit?: number;
  q?: string;
}) {
  await connectDB();
  const page = Math.max(1, params.page || 1);
  const limit = Math.min(50, Math.max(1, params.limit || 30));
  const skip = (page - 1) * limit;
  const q = (params.q || "").trim();

  let filter: Record<string, unknown> = {};
  if (q) {
    const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const users = await User.find({
      $or: [
        { name: { $regex: escaped, $options: "i" } },
        { email: { $regex: escaped, $options: "i" } },
      ],
    })
      .select("_id")
      .limit(200)
      .lean();
    const ids = users.map((u) => u._id);
    if (Types.ObjectId.isValid(q)) {
      ids.push(new Types.ObjectId(q));
      filter = {
        $or: [
          { participants: { $in: ids } },
          { _id: new Types.ObjectId(q) },
        ],
      };
    } else if (ids.length) {
      filter = { participants: { $in: ids } };
    } else {
      return { conversations: [], total: 0, page, pages: 1 };
    }
  }

  const [items, total, conversationCount, messageCount] = await Promise.all([
    Conversation.find(filter)
      .sort({ lastMessageTime: -1, updatedAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate("participants", "name email profilePicture role lastSeen isBlocked phoneVerified emailVerified kycVerified businessVerified addressVerified isTrusted trustScore activeBadgeKeys specialBadgeKeys createdAt")
      .populate("productId", "name images price brand deviceModel status")
      .lean(),
    Conversation.countDocuments(filter),
    Conversation.countDocuments(),
    Message.countDocuments(),
  ]);

  const convIds = items.map((c) => c._id);
  const messageCounts = await Message.aggregate([
    { $match: { conversationId: { $in: convIds } } },
    { $group: { _id: "$conversationId", count: { $sum: 1 } } },
  ]);
  const countMap = new Map<string, number>(
    messageCounts.map((r: { _id: Types.ObjectId; count: number }) => [
      String(r._id),
      r.count,
    ]),
  );

  const conversations = items.map((c) => ({
    ...c,
    _id: String(c._id),
    participants: (c.participants as any[]).map((p) => ({
      ...p,
      _id: String(p._id),
      online: isRecentlyOnline(p.lastSeen),
    })),
    productId:
      c.productId && typeof c.productId === "object"
        ? {
            ...(c.productId as object),
            _id: String((c.productId as any)._id),
          }
        : c.productId
          ? String(c.productId)
          : undefined,
    messageCount: countMap.get(String(c._id)) || 0,
  }));

  return {
    conversations,
    total,
    page,
    pages: Math.ceil(total / limit) || 1,
    stats: { conversationCount, messageCount },
  };
}

/** Admin: full conversation + messages for dispute review. */
export async function adminGetConversation(conversationId: string) {
  await connectDB();
  const conversation = await Conversation.findById(conversationId)
    .populate("participants", "name email profilePicture role lastSeen isBlocked phoneVerified emailVerified kycVerified businessVerified addressVerified isTrusted trustScore activeBadgeKeys specialBadgeKeys createdAt")
    .populate("productId", "name images price brand deviceModel status slug")
    .lean();
  if (!conversation) return null;

  const conversationOid = toOid(conversationId);
  const [latest, messageCount] = await Promise.all([
    Message.find({ conversationId: conversationOid })
      .sort({ createdAt: -1 })
      .limit(500)
      .lean(),
    Message.countDocuments({ conversationId: conversationOid }),
  ]);
  const messages = latest.reverse();

  return {
    truncated: messageCount > messages.length,
    messageCount,
    conversation: {
      ...conversation,
      _id: String(conversation._id),
      participants: (conversation.participants as any[]).map((p) => ({
        ...p,
        _id: String(p._id),
        online: isRecentlyOnline(p.lastSeen),
      })),
      productId:
        conversation.productId && typeof conversation.productId === "object"
          ? {
              ...(conversation.productId as object),
              _id: String((conversation.productId as any)._id),
            }
          : conversation.productId
            ? String(conversation.productId)
            : undefined,
    },
    messages: messages.map((m) => ({
      ...m,
      _id: String(m._id),
      conversationId: String(m.conversationId),
      senderId: String(m.senderId),
      receiverId: String(m.receiverId),
    })),
  };
}

/** Admin: hard-delete a message (moderation). */
export async function adminDeleteMessage(messageId: string) {
  await connectDB();
  const msg = await Message.findByIdAndDelete(messageId);
  if (!msg) {
    throw Object.assign(new Error("Message not found"), { status: 404 });
  }

  const conversation = await Conversation.findById(msg.conversationId);
  if (conversation) {
    const last = await Message.findOne({ conversationId: msg.conversationId })
      .sort({ createdAt: -1 })
      .lean();
    if (last) {
      conversation.lastMessage = previewFromMessage(last.type, last.text);
      conversation.lastMessageType = last.type;
      conversation.lastMessageTime = last.createdAt;
      conversation.lastMessageSenderId = last.senderId;
    } else {
      conversation.lastMessage = "";
      conversation.lastMessageType = undefined;
      conversation.lastMessageTime = conversation.createdAt;
      conversation.lastMessageSenderId = undefined;
    }
    await conversation.save();
  }

  return { deleted: true, messageId: String(messageId) };
}

export type { IMessage, IConversation };
