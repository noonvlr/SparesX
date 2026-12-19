import { connectDB } from "@/lib/db/connect";
import { Product } from "@/lib/models/Product";
import { RequestModel } from "@/lib/models/Request";
import { User } from "@/lib/models/User";
import { fetchProductList } from "@/lib/products/listQuery";
import { loadPublicProduct } from "@/lib/products/loadPublicProduct";
import { openRequestActiveFilter } from "@/lib/requests/expiry";
import { excludeBlockedSellers } from "@/lib/users/blockedSellers";
import { productPath, absoluteUrl } from "@/lib/seo/site";
import { formatListingTitle } from "@/lib/products/listingTitle";
import { resolveCategoryLabel } from "@/lib/products/categoryLabels";
import { sanitizePublicContactInfo } from "@/lib/privacy/contactInfo";

function clip(value: unknown, max = 180): string {
  const text = String(value || "")
    .replace(/\s+/g, " ")
    .trim();
  if (text.length <= max) return text;
  return `${text.slice(0, max - 1).trim()}…`;
}

export async function searchPublicListings(params: {
  query?: string;
  city?: string;
  brand?: string;
  partType?: string;
  limit?: number;
}) {
  const result = await fetchProductList({
    search: params.query,
    city: params.city,
    brand: params.brand,
    partType: params.partType,
    page: "1",
    limit: String(Math.min(Math.max(params.limit ?? 8, 1), 20)),
    sort: "newest",
  });

  return {
    total: result.total,
    listings: result.products.map((item) => ({
      name: formatListingTitle(item),
      price: item.price,
      priceNegotiable: Boolean(item.priceNegotiable),
      brand: item.brand,
      deviceModel: item.deviceModel,
      partType: item.partType,
      condition: item.condition,
      sellerCity: item.sellerCity,
      url: absoluteUrl(productPath(item)),
    })),
  };
}

export async function getPublicListing(identifier: string) {
  const loaded = await loadPublicProduct(identifier, null);
  if (!loaded.ok) return null;
  const product = loaded.product;
  const technician =
    product.technician && typeof product.technician === "object"
      ? (product.technician as Record<string, unknown>)
      : null;

  return {
    name: formatListingTitle({
      name: String(product.name || ""),
      brand: product.brand ? String(product.brand) : undefined,
      deviceModel: product.deviceModel ? String(product.deviceModel) : undefined,
      partType: product.partType ? String(product.partType) : undefined,
    }),
    description: clip(
      sanitizePublicContactInfo(String(product.description || "")),
      600,
    ),
    price: typeof product.price === "number" ? product.price : 0,
    priceNegotiable: Boolean(product.priceNegotiable),
    brand: product.brand ? String(product.brand) : undefined,
    deviceModel: product.deviceModel ? String(product.deviceModel) : undefined,
    partType: product.partType ? String(product.partType) : undefined,
    condition: product.condition ? String(product.condition) : undefined,
    deviceCategory: product.deviceCategory
      ? String(product.deviceCategory)
      : undefined,
    sellerName: technician?.name ? String(technician.name) : undefined,
    sellerCity: technician?.city ? String(technician.city) : undefined,
    sellerState: technician?.state ? String(technician.state) : undefined,
    url: absoluteUrl(
      productPath({
        _id: product._id,
        slug: product.slug ? String(product.slug) : undefined,
      }),
    ),
  };
}

export async function listPublicRequests(params: {
  query?: string;
  limit?: number;
}) {
  await connectDB();
  const limit = Math.min(Math.max(params.limit ?? 8, 1), 20);
  const query: Record<string, unknown> = {
    status: "open",
    $and: [openRequestActiveFilter()],
  };
  if (params.query?.trim()) {
    const token = params.query.trim().slice(0, 80);
    const regex = { $regex: token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" };
    (query.$and as Record<string, unknown>[]).push({
      $or: [
        { description: regex },
        { category: regex },
        { brand: regex },
        { deviceModel: regex },
      ],
    });
  }

  const rows = await RequestModel.find(query)
    .select("name category brand deviceModel deviceCategory description createdAt")
    .sort({ createdAt: -1 })
    .limit(limit)
    .lean();

  return rows.map((row) => ({
    title: [row.brand, row.deviceModel, row.category].filter(Boolean).join(" "),
    requester: sanitizePublicContactInfo(String(row.name || "")) || "Technician",
    description: clip(sanitizePublicContactInfo(String(row.description || "")), 220),
    url: absoluteUrl(`/requests?focus=${String(row._id)}`),
  }));
}

export async function listPublicTechnicians(params: {
  query?: string;
  city?: string;
  limit?: number;
}) {
  await connectDB();
  const limit = Math.min(Math.max(params.limit ?? 8, 1), 20);
  const filter: Record<string, unknown> = {
    role: "technician",
    isBlocked: false,
  };
  if (params.city?.trim()) {
    filter.city = {
      $regex: `^${params.city.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`,
      $options: "i",
    };
  }
  if (params.query?.trim()) {
    filter.name = {
      $regex: params.query.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
      $options: "i",
    };
  }

  const rows = await User.find(filter)
    .select("name city state trustScore")
    .sort({ createdAt: -1 })
    .limit(limit)
    .lean();

  return rows.map((row) => ({
    name: row.name || "Technician",
    city: row.city || undefined,
    state: row.state || undefined,
    trustScore: typeof row.trustScore === "number" ? row.trustScore : undefined,
    url: absoluteUrl(`/u/${String(row._id)}`),
  }));
}

export async function recentPublicListings(limit = 8) {
  await connectDB();
  const query = await excludeBlockedSellers<Record<string, unknown>>({
    status: "approved",
  });
  const rows = await Product.find(query)
    .select("name slug price brand deviceModel partType condition")
    .sort({ createdAt: -1 })
    .limit(limit)
    .lean();
  return rows.map((row) => ({
    name: formatListingTitle(row),
    price: typeof row.price === "number" ? row.price : 0,
    url: absoluteUrl(productPath(row)),
    note: [
      row.brand,
      row.deviceModel,
      resolveCategoryLabel(row.partType, "part"),
      row.condition,
    ]
      .filter(Boolean)
      .join(" · "),
  }));
}

export function formatListingLines(
  listings: Awaited<ReturnType<typeof searchPublicListings>>["listings"],
): string {
  if (!listings.length) return "No matching public listings.";
  return listings
    .map((item) => {
      const bits = [
        item.name,
        `₹${item.price}${item.priceNegotiable ? " negotiable" : ""}`,
        item.sellerCity,
        item.url,
      ].filter(Boolean);
      return `- ${bits.join(" — ")}`;
    })
    .join("\n");
}
