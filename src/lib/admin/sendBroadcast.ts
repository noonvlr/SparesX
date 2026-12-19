import { Types } from "mongoose";
import { connectDB } from "@/lib/db/connect";
import { sanitizeChatText } from "@/lib/chat/sanitize";
import {
  getOrCreateConversation,
  sendMessage,
} from "@/lib/chat/chatService";
import { User } from "@/lib/models/User";
import { Broadcast } from "@/lib/models/Broadcast";
import { BroadcastRecipient } from "@/lib/models/BroadcastRecipient";
import {
  BROADCAST_MAX_RECIPIENTS,
  BROADCAST_MAX_TEXT,
  applyMessageVariables,
  resolveBroadcastAudience,
  type BroadcastFilters,
} from "@/lib/admin/broadcastAudience";

export async function previewBroadcastAudience(filters: BroadcastFilters) {
  const audience = await resolveBroadcastAudience(filters);
  const sampleName = await sampleRecipientName(audience.userIds[0]);
  return {
    matched: audience.matchedCount,
    eligible: audience.eligibleCount,
    overLimit: audience.overLimit,
    maxRecipients: audience.maxRecipients,
    canSend:
      audience.eligibleCount > 0 &&
      !audience.overLimit &&
      audience.matchedCount <= audience.maxRecipients,
    exclusions: audience.exclusions,
    description: audience.description,
    chips: audience.chips,
    sampleName,
  };
}

async function sampleRecipientName(userId?: string): Promise<string | null> {
  if (!userId) return null;
  const u = await User.findById(userId).select("name").lean();
  return u?.name?.trim() || null;
}

function serializeBroadcast(doc: {
  _id: Types.ObjectId;
  createdBy: Types.ObjectId;
  text: string;
  filters: Record<string, unknown>;
  audienceDescription: string;
  status: string;
  matchedCount: number;
  eligibleCount: number;
  attemptedCount: number;
  sentCount: number;
  failedCount: number;
  skippedCount: number;
  maxRecipients: number;
  overLimit: boolean;
  errorSummary: string[];
  startedAt?: Date;
  completedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
  idempotencyKey?: string;
}) {
  return {
    _id: String(doc._id),
    createdBy: String(doc.createdBy),
    text: doc.text,
    filters: doc.filters,
    audienceDescription: doc.audienceDescription,
    status: doc.status,
    matchedCount: doc.matchedCount,
    eligibleCount: doc.eligibleCount,
    attemptedCount: doc.attemptedCount,
    sentCount: doc.sentCount,
    failedCount: doc.failedCount,
    skippedCount: doc.skippedCount,
    maxRecipients: doc.maxRecipients,
    overLimit: doc.overLimit,
    errorSummary: doc.errorSummary || [],
    startedAt: doc.startedAt?.toISOString?.() || doc.startedAt || null,
    completedAt: doc.completedAt?.toISOString?.() || doc.completedAt || null,
    createdAt: doc.createdAt?.toISOString?.() || doc.createdAt,
    updatedAt: doc.updatedAt?.toISOString?.() || doc.updatedAt,
  };
}

async function deliverBroadcastRecipients(params: {
  broadcast: InstanceType<typeof Broadcast>;
  adminId: string;
  text: string;
  userIds: string[];
}) {
  const nameMap = new Map<string, string>();
  const nameDocs = await User.find({
    _id: { $in: params.userIds.map((id) => new Types.ObjectId(id)) },
  })
    .select("name")
    .lean();
  for (const u of nameDocs) {
    nameMap.set(String(u._id), u.name || "there");
  }

  const errors: string[] = [];
  const chunkSize = 8;

  for (let i = 0; i < params.userIds.length; i += chunkSize) {
    const chunk = params.userIds.slice(i, i + chunkSize);
    const results = await Promise.allSettled(
      chunk.map(async (peerId) => {
        const personalized = applyMessageVariables(params.text, {
          name: nameMap.get(peerId),
        });
        const conversation = await getOrCreateConversation({
          userId: params.adminId,
          peerId,
          skipRateLimit: true,
        });
        const result = await sendMessage({
          conversationId: String(conversation._id),
          senderId: params.adminId,
          type: "text",
          text: personalized,
          receiverOnline: false,
          receiverViewing: false,
          skipRateLimit: true,
        });
        await BroadcastRecipient.updateOne(
          { broadcastId: params.broadcast._id, userId: peerId },
          {
            $set: {
              status: "sent",
              conversationId: conversation._id,
              messageId: result.message._id,
              sentAt: new Date(),
              error: undefined,
            },
          },
        );
      }),
    );

    for (let j = 0; j < results.length; j++) {
      const r = results[j];
      const peerId = chunk[j];
      if (r.status !== "fulfilled") {
        const msg =
          r.reason instanceof Error ? r.reason.message : "send failed";
        if (errors.length < 8) errors.push(msg);
        await BroadcastRecipient.updateOne(
          { broadcastId: params.broadcast._id, userId: peerId },
          {
            $set: {
              status: "failed",
              error: String(msg).slice(0, 300),
            },
          },
        );
      }
    }

    const [sentCount, failedCount] = await Promise.all([
      BroadcastRecipient.countDocuments({
        broadcastId: params.broadcast._id,
        status: "sent",
      }),
      BroadcastRecipient.countDocuments({
        broadcastId: params.broadcast._id,
        status: "failed",
      }),
    ]);
    await Broadcast.updateOne(
      { _id: params.broadcast._id },
      { $set: { sentCount, failedCount, errorSummary: errors } },
    );
  }

  const [sent, failed, pending] = await Promise.all([
    BroadcastRecipient.countDocuments({
      broadcastId: params.broadcast._id,
      status: "sent",
    }),
    BroadcastRecipient.countDocuments({
      broadcastId: params.broadcast._id,
      status: "failed",
    }),
    BroadcastRecipient.countDocuments({
      broadcastId: params.broadcast._id,
      status: "pending",
    }),
  ]);

  const status =
    pending > 0
      ? "processing"
      : failed === 0
        ? "completed"
        : sent === 0
          ? "failed"
          : "partial";

  params.broadcast.status = status;
  params.broadcast.sentCount = sent;
  params.broadcast.failedCount = failed;
  params.broadcast.errorSummary = errors;
  params.broadcast.completedAt = pending > 0 ? undefined : new Date();
  await params.broadcast.save();

  return {
    ...serializeBroadcast(params.broadcast),
    duplicate: false,
    pendingCount: pending,
    message:
      pending > 0
        ? `Broadcast still processing: ${pending} remaining`
        : status === "completed"
          ? `Sent ${sent} of ${params.broadcast.attemptedCount} messages`
          : status === "partial"
            ? `Partially completed: ${sent} sent, ${failed} failed`
            : `Broadcast failed: ${failed} errors`,
  };
}

export async function sendAdminBroadcast(params: {
  adminId: string;
  text: string;
  filters: BroadcastFilters;
  idempotencyKey: string;
}) {
  const key = String(params.idempotencyKey || "").trim().slice(0, 80);
  if (!key || key.length < 8) {
    throw Object.assign(new Error("Idempotency key required"), { status: 400 });
  }

  const clean = sanitizeChatText(params.text || "", BROADCAST_MAX_TEXT);
  if (!clean || clean.length < 2) {
    throw Object.assign(new Error("Message text is required"), { status: 400 });
  }
  if (clean.length > BROADCAST_MAX_TEXT) {
    throw Object.assign(
      new Error(`Message is too long (max ${BROADCAST_MAX_TEXT} characters)`),
      { status: 400 },
    );
  }

  await connectDB();

  const existing = await Broadcast.findOne({ idempotencyKey: key }).lean();
  if (existing) {
    return {
      ...serializeBroadcast(existing as never),
      duplicate: true,
      message: `Broadcast already ${existing.status}`,
    };
  }

  const filters: BroadcastFilters = {
    ...params.filters,
    excludeUserId: params.adminId,
  };

  const audience = await resolveBroadcastAudience(filters);

  if (audience.overLimit) {
    throw Object.assign(
      new Error(
        `${audience.matchedCount} users match, but broadcasts are limited to ${BROADCAST_MAX_RECIPIENTS}. Narrow your filters before sending.`,
      ),
      { status: 400 },
    );
  }

  if (audience.eligibleCount === 0 || audience.userIds.length === 0) {
    throw Object.assign(
      new Error("No eligible users match these filters"),
      { status: 400 },
    );
  }

  let broadcast;
  try {
    broadcast = await Broadcast.create({
      createdBy: params.adminId,
      idempotencyKey: key,
      text: clean,
      filters,
      audienceDescription: audience.description,
      status: "processing",
      matchedCount: audience.matchedCount,
      eligibleCount: audience.eligibleCount,
      attemptedCount: audience.userIds.length,
      sentCount: 0,
      failedCount: 0,
      skippedCount: 0,
      maxRecipients: BROADCAST_MAX_RECIPIENTS,
      overLimit: false,
      startedAt: new Date(),
      errorSummary: [],
    });
  } catch (err: unknown) {
    // Race on unique idempotencyKey
    const again = await Broadcast.findOne({ idempotencyKey: key }).lean();
    if (again) {
      return {
        ...serializeBroadcast(again as never),
        duplicate: true,
        message: `Broadcast already ${again.status}`,
      };
    }
    throw err;
  }

  await BroadcastRecipient.insertMany(
    audience.userIds.map((userId) => ({
      broadcastId: broadcast._id,
      userId,
      status: "pending",
    })),
    { ordered: false },
  ).catch(() => {
    // ignore duplicate insert races
  });

  return deliverBroadcastRecipients({
    broadcast,
    adminId: params.adminId,
    text: clean,
    userIds: audience.userIds,
  });
}

export async function resumeAdminBroadcast(params: {
  id: string;
  adminId: string;
}) {
  await connectDB();
  if (!Types.ObjectId.isValid(params.id)) {
    throw Object.assign(new Error("Broadcast not found"), { status: 404 });
  }
  const broadcast = await Broadcast.findById(params.id);
  if (!broadcast) {
    throw Object.assign(new Error("Broadcast not found"), { status: 404 });
  }
  if (broadcast.status === "cancelled") {
    throw Object.assign(new Error("Cancelled broadcasts cannot be resumed"), {
      status: 400,
    });
  }
  if (broadcast.status === "completed") {
    return {
      ...serializeBroadcast(broadcast),
      duplicate: true,
      message: "Broadcast already completed",
    };
  }

  const pending = await BroadcastRecipient.find({
    broadcastId: broadcast._id,
    status: { $in: ["pending", "failed"] },
  })
    .select("userId")
    .lean();
  const userIds = pending.map((row) => String(row.userId));
  if (userIds.length === 0) {
    broadcast.status = broadcast.failedCount > 0 ? "partial" : "completed";
    broadcast.completedAt = new Date();
    await broadcast.save();
    return {
      ...serializeBroadcast(broadcast),
      duplicate: false,
      message: "No remaining recipients to send",
    };
  }

  broadcast.status = "processing";
  broadcast.completedAt = undefined;
  await broadcast.save();

  return deliverBroadcastRecipients({
    broadcast,
    adminId: params.adminId,
    text: broadcast.text,
    userIds,
  });
}

export async function listBroadcastHistory(params: {
  page?: number;
  limit?: number;
}) {
  await connectDB();
  const page = Math.max(1, params.page || 1);
  const limit = Math.min(50, Math.max(1, params.limit || 20));
  const total = await Broadcast.countDocuments();
  const rows = await Broadcast.find()
    .sort({ createdAt: -1 })
    .skip((page - 1) * limit)
    .limit(limit)
    .populate("createdBy", "name email")
    .lean();

  return {
    total,
    page,
    limit,
    totalPages: Math.max(1, Math.ceil(total / limit) || 1),
    rows: rows.map((doc) => ({
      ...serializeBroadcast(doc as never),
      admin:
        doc.createdBy && typeof doc.createdBy === "object"
          ? {
              _id: String((doc.createdBy as { _id: Types.ObjectId })._id),
              name: (doc.createdBy as { name?: string }).name || "Admin",
              email: (doc.createdBy as { email?: string }).email || "",
            }
          : null,
    })),
  };
}

export async function getBroadcastDetail(
  id: string,
  opts: { page?: number; limit?: number } = {},
) {
  await connectDB();
  if (!Types.ObjectId.isValid(id)) {
    throw Object.assign(new Error("Broadcast not found"), { status: 404 });
  }
  const doc = await Broadcast.findById(id)
    .populate("createdBy", "name email")
    .lean();
  if (!doc) {
    throw Object.assign(new Error("Broadcast not found"), { status: 404 });
  }

  const page = Math.max(1, opts.page || 1);
  const limit = Math.min(100, Math.max(1, opts.limit || 50));
  const [totalRecipients, recipients] = await Promise.all([
    BroadcastRecipient.countDocuments({ broadcastId: doc._id }),
    BroadcastRecipient.find({ broadcastId: doc._id })
      .sort({ updatedAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate("userId", "name email role city")
      .lean(),
  ]);

  return {
    recipientPage: page,
    recipientPages: Math.max(1, Math.ceil(totalRecipients / limit) || 1),
    recipientTotal: totalRecipients,
    broadcast: {
      ...serializeBroadcast(doc as never),
      admin:
        doc.createdBy && typeof doc.createdBy === "object"
          ? {
              _id: String((doc.createdBy as { _id: Types.ObjectId })._id),
              name: (doc.createdBy as { name?: string }).name || "Admin",
              email: (doc.createdBy as { email?: string }).email || "",
            }
          : null,
    },
    recipients: recipients.map((r) => ({
      _id: String(r._id),
      status: r.status,
      error: r.error || null,
      sentAt: r.sentAt ? new Date(r.sentAt).toISOString() : null,
      conversationId: r.conversationId ? String(r.conversationId) : null,
      messageId: r.messageId ? String(r.messageId) : null,
      user:
        r.userId && typeof r.userId === "object"
          ? {
              _id: String((r.userId as { _id: Types.ObjectId })._id),
              name: (r.userId as { name?: string }).name || "—",
              email: (r.userId as { email?: string }).email || "",
              role: (r.userId as { role?: string }).role || "",
              city: (r.userId as { city?: string }).city || "",
            }
          : { _id: String(r.userId), name: "—", email: "", role: "", city: "" },
    })),
  };
}
