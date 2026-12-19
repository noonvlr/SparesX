import { Types } from "mongoose";
import { matchListingsForRequest } from "@/lib/requests/matchListings";
import { createNotification } from "@/lib/notifications/create";
import { User } from "@/lib/models/User";
import { Product } from "@/lib/models/Product";
import { UserBlock } from "@/lib/models/UserBlock";
import { requestBoardHref } from "@/lib/requests/demandLinks";

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function toOid(id: string) {
  return Types.ObjectId.isValid(id) ? new Types.ObjectId(id) : id;
}

/**
 * When no exact listing matches exist, notify sellers who stock the same
 * brand and/or part type (capped) so unmet demand still reaches supply.
 */
async function findCatalogOpportunitySellers(params: {
  brand?: string | null;
  category?: string | null;
  deviceModel?: string | null;
  brandId?: string | null;
  partCategoryId?: string | null;
  excludeUserId: string;
  limit: number;
}): Promise<string[]> {
  const and: Record<string, unknown>[] = [
    { status: "approved" },
    {
      technician: {
        $ne: toOid(params.excludeUserId),
      },
    },
    ...(await (async () => {
      const { loadBlockedTechnicianObjectIds } = await import(
        "@/lib/users/blockedSellers"
      );
      const blocked = await loadBlockedTechnicianObjectIds();
      return blocked.length ? [{ technician: { $nin: blocked } }] : [];
    })()),
  ];
  const or: Record<string, unknown>[] = [];

  if (params.brandId && Types.ObjectId.isValid(params.brandId)) {
    or.push({ brandId: new Types.ObjectId(params.brandId) });
  }
  if (params.partCategoryId && Types.ObjectId.isValid(params.partCategoryId)) {
    or.push({ partCategoryId: new Types.ObjectId(params.partCategoryId) });
  }
  if (params.brand?.trim()) {
    or.push({
      brand: new RegExp(`^${escapeRegex(params.brand.trim())}$`, "i"),
    });
  }
  if (params.category?.trim()) {
    const cat = escapeRegex(params.category.trim());
    or.push({ partType: new RegExp(cat, "i") });
    or.push({ category: new RegExp(cat, "i") });
  }
  if (params.deviceModel?.trim()) {
    or.push({
      deviceModel: new RegExp(escapeRegex(params.deviceModel.trim()), "i"),
    });
  }

  if (or.length === 0) return [];
  and.push({ $or: or });

  const rows = await Product.find({ $and: and })
    .select("technician")
    .limit(80)
    .lean();

  const candidateIds = [
    ...new Set(rows.map((r) => String(r.technician)).filter(Boolean)),
  ];
  if (candidateIds.length === 0) return [];

  const eligible = await User.find({
    _id: { $in: candidateIds },
    isBlocked: { $ne: true },
  })
    .select("_id")
    .lean();

  return eligible.map((u) => String(u._id)).slice(0, params.limit);
}

/** Drop sellers in a mutual block relationship with the requester. */
async function filterPeerBlockedSellers(
  requesterId: string,
  sellerIds: string[],
): Promise<string[]> {
  if (sellerIds.length === 0) return [];
  const requesterOid = toOid(requesterId);
  const sellerOids = sellerIds
    .filter((id) => Types.ObjectId.isValid(id))
    .map((id) => new Types.ObjectId(id));
  if (sellerOids.length === 0) return [];

  const blocks = await UserBlock.find({
    $or: [
      { blocker: requesterOid, blocked: { $in: sellerOids } },
      { blocked: requesterOid, blocker: { $in: sellerOids } },
    ],
  })
    .select("blocker blocked")
    .lean();

  if (blocks.length === 0) return sellerIds;

  const blocked = new Set<string>();
  for (const row of blocks) {
    const a = String(row.blocker);
    const b = String(row.blocked);
    if (a === String(requesterId)) blocked.add(b);
    if (b === String(requesterId)) blocked.add(a);
  }
  return sellerIds.filter((id) => !blocked.has(id));
}

/**
 * When a part request is posted, notify unique matching sellers (capped)
 * and tell the requester how many listings already match.
 * If nothing matches yet, still notify relevant catalog sellers + reassure requester.
 */
export async function notifyOnPartRequestCreated(params: {
  requestId: string;
  requesterId: string;
  category?: string | null;
  brand?: string | null;
  deviceModel?: string | null;
  deviceCategory?: string | null;
  description?: string | null;
  brandId?: string | null;
  partCategoryId?: string | null;
  deviceTypeId?: string | null;
}) {
  try {
    const requester = await User.findById(params.requesterId)
      .select("city")
      .lean();

    const matches = await matchListingsForRequest({
      category: params.category,
      brand: params.brand,
      deviceModel: params.deviceModel,
      deviceCategory: params.deviceCategory,
      brandId: params.brandId,
      partCategoryId: params.partCategoryId,
      deviceTypeId: params.deviceTypeId,
      city: requester?.city || null,
      excludeUserId: params.requesterId,
      limit: 20,
    });

    const label = [params.brand, params.deviceModel, params.category]
      .map((p) => (p || "").trim())
      .filter(Boolean)
      .join(" · ");

    const summary =
      label ||
      (params.description || "Part request").trim().slice(0, 80) ||
      "Part request";

    const boardHref = requestBoardHref({
      brand: params.brand,
      deviceModel: params.deviceModel,
      category: params.category,
      requestId: params.requestId,
    });

    let sellerIds =
      matches.length > 0
        ? [...new Set(matches.map((m) => m.seller._id).filter(Boolean))].slice(
            0,
            10,
          )
        : await findCatalogOpportunitySellers({
            brand: params.brand,
            category: params.category,
            deviceModel: params.deviceModel,
            brandId: params.brandId ? String(params.brandId) : null,
            partCategoryId: params.partCategoryId
              ? String(params.partCategoryId)
              : null,
            excludeUserId: params.requesterId,
            limit: 10,
          });

    sellerIds = await filterPeerBlockedSellers(params.requesterId, sellerIds);

    // Requester notice only after fanout set is known — never claim sellers
    // were alerted when nobody will be notified.
    if (matches.length > 0) {
      await createNotification({
        userId: params.requesterId,
        type: "request_match",
        title: `${matches.length} listing${matches.length === 1 ? "" : "s"} may match`,
        body: summary,
        href: `/requests?tab=mine`,
        meta: {
          requestId: params.requestId,
          matchCount: matches.length,
          sellersNotified: sellerIds.length,
        },
      });
    } else if (sellerIds.length > 0) {
      await createNotification({
        userId: params.requesterId,
        type: "request_match",
        title: "Request posted — sellers notified",
        body: "No live listings matched yet. Relevant sellers were alerted.",
        href: `/requests?tab=mine`,
        meta: {
          requestId: params.requestId,
          matchCount: 0,
          sellersNotified: sellerIds.length,
        },
      });
    } else {
      await createNotification({
        userId: params.requesterId,
        type: "request_match",
        title: "Request posted",
        body: "No matching sellers yet. Your request is on the board for others to find.",
        href: `/requests?tab=mine`,
        meta: {
          requestId: params.requestId,
          matchCount: 0,
          sellersNotified: 0,
        },
      });
    }

    if (sellerIds.length === 0) return;

    const sellers = await User.find({
      _id: { $in: sellerIds },
      isBlocked: { $ne: true },
    })
      .select("name email")
      .lean();
    const sellerMap = new Map(sellers.map((s) => [String(s._id), s]));
    // Drop any IDs that became ineligible between selection and load.
    sellerIds = sellerIds.filter((id) => sellerMap.has(String(id)));
    if (sellerIds.length === 0) return;

    const { sendPartRequestAlertEmail } = await import(
      "@/lib/services/emailService"
    );
    const { absoluteUrl } = await import("@/lib/seo/site");
    const requestsHref = absoluteUrl(boardHref);

    await Promise.all(
      sellerIds.map(async (sellerId) => {
        await createNotification({
          userId: sellerId,
          type: "part_request",
          title:
            matches.length > 0
              ? "Buyer looking for a part you stock"
              : "New demand for parts you may stock",
          body: summary,
          href: boardHref,
          meta: { requestId: params.requestId },
        });
        const seller = sellerMap.get(String(sellerId));
        if (seller?.email) {
          void sendPartRequestAlertEmail({
            recipientEmail: seller.email,
            recipientName: seller.name || "Seller",
            summary,
            href: requestsHref,
          });
        }
      }),
    );
  } catch (err) {
    console.warn("[request] seller notify failed:", err);
  }
}
