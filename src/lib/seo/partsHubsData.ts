import { connectDB } from "@/lib/db/connect";
import { Product } from "@/lib/models/Product";
import { resolveCategoryLabel } from "@/lib/products/categoryLabels";
import { slugifyPathSegment } from "@/lib/seo/partsPath";

/** Soft ceiling so serverless aggregation cannot run unbounded. */
export const PARTS_HUB_SOFT_LIMIT = 10_000;

/** Sitemap leaf URL cap (unchanged from prior sitemap behavior). */
export const PARTS_HUB_SITEMAP_LEAF_LIMIT = 1500;

/**
 * Inventory thresholds for indexable hubs.
 * Category and brand pages can qualify from total stock even when no single
 * model has enough listings for a leaf hub.
 */
export const PARTS_HUB_MIN_LISTINGS = {
  category: 2,
  brand: 2,
  model: 2,
} as const;

/** One exact partType × brand × deviceModel bucket from approved products. */
export type PartsHubRawGroup = {
  partType: string;
  brand: string;
  deviceModel: string;
  count: number;
  updatedAt: Date;
};

export type QualifyingPartsHub = {
  categorySlug: string;
  brandSlug: string;
  modelSlug: string;
  /** Representative display labels (prefer raw product field values). */
  categoryLabel: string;
  brandLabel: string;
  modelLabel: string;
  count: number;
  updatedAt: Date;
  path: string;
};

export type PartsHubCategory = {
  slug: string;
  label: string;
  brandCount: number;
  hubCount: number;
  listingCount: number;
  updatedAt: Date;
};

export type PartsHubBrand = {
  slug: string;
  label: string;
  modelCount: number;
  hubCount: number;
  listingCount: number;
  updatedAt: Date;
};

export type PartsHubModel = {
  slug: string;
  label: string;
  count: number;
  updatedAt: Date;
  path: string;
};

export type PartsHubLeafMembership = {
  path: string;
  categorySlug: string;
  brandSlug: string;
  modelSlug: string;
  categoryLabel: string;
  brandLabel: string;
  modelLabel: string;
  /** Exact approved-listing count for this URL (sum of matching raw groups). */
  total: number;
  rawGroups: PartsHubRawGroup[];
};

function asDate(value: unknown): Date {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value;
  if (typeof value === "string" || typeof value === "number") {
    const d = new Date(value);
    if (!Number.isNaN(d.getTime())) return d;
  }
  return new Date();
}

function preferLabel(current: string, candidate: string): string {
  const next = String(candidate || "").trim();
  if (!next) return current;
  if (!current) return next;
  return next.length > current.length ? next : current;
}

function labelFromSlug(slug: string): string {
  return slug
    .split("-")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

type RawHubRow = {
  _id: {
    partType?: string | null;
    brand?: string | null;
    deviceModel?: string | null;
  };
  updatedAt: Date;
  count: number;
};

/**
 * All approved partType × brand × deviceModel buckets (any count).
 * Shared foundation for qualifying hubs (>=2) and leaf membership.
 */
export async function loadRawPartsHubGroups(): Promise<PartsHubRawGroup[]> {
  await connectDB();

  const { loadBlockedTechnicianObjectIds, technicianNotIn } = await import(
    "@/lib/users/blockedSellers"
  );
  const blocked = technicianNotIn(await loadBlockedTechnicianObjectIds());

  const rows = await Product.aggregate<RawHubRow>([
    {
      $match: {
        status: "approved",
        partType: { $exists: true, $nin: [null, ""] },
        brand: { $exists: true, $nin: [null, ""] },
        deviceModel: { $exists: true, $nin: [null, ""] },
        ...blocked,
      },
    },
    {
      $group: {
        _id: {
          partType: "$partType",
          brand: "$brand",
          deviceModel: "$deviceModel",
        },
        updatedAt: { $max: "$updatedAt" },
        count: { $sum: 1 },
      },
    },
    { $sort: { updatedAt: -1 } },
    { $limit: PARTS_HUB_SOFT_LIMIT },
  ]);

  return rows
    .map((row) => {
      const partType = String(row._id.partType || "").trim();
      const brand = String(row._id.brand || "").trim();
      const deviceModel = String(row._id.deviceModel || "").trim();
      if (!partType || !brand || !deviceModel) return null;
      if (
        !slugifyPathSegment(partType) ||
        !slugifyPathSegment(brand) ||
        !slugifyPathSegment(deviceModel)
      ) {
        return null;
      }
      return {
        partType,
        brand,
        deviceModel,
        count: row.count,
        updatedAt: asDate(row.updatedAt),
      };
    })
    .filter((row): row is PartsHubRawGroup => Boolean(row));
}

/** Merge raw buckets that share a slugified `/parts/...` path. */
export function mergeRawGroupsByPath(
  raw: PartsHubRawGroup[],
): Map<string, QualifyingPartsHub & { rawGroups: PartsHubRawGroup[] }> {
  const byPath = new Map<
    string,
    QualifyingPartsHub & { rawGroups: PartsHubRawGroup[] }
  >();

  for (const row of raw) {
    const categorySlug = slugifyPathSegment(row.partType);
    const brandSlug = slugifyPathSegment(row.brand);
    const modelSlug = slugifyPathSegment(row.deviceModel);
    if (!categorySlug || !brandSlug || !modelSlug) continue;

    // unstable_cache JSON.stringifies this payload, so a cache hit returns
    // updatedAt as a string. Revive it before any Date method.
    const updatedAt = asDate(row.updatedAt);
    const group: PartsHubRawGroup = { ...row, updatedAt };
    const path = `/parts/${categorySlug}/${brandSlug}/${modelSlug}`;
    const existing = byPath.get(path);

    if (!existing) {
      byPath.set(path, {
        categorySlug,
        brandSlug,
        modelSlug,
        categoryLabel: resolveCategoryLabel(row.partType || categorySlug, "hub"),
        brandLabel: row.brand || labelFromSlug(brandSlug),
        modelLabel: row.deviceModel || labelFromSlug(modelSlug),
        count: row.count,
        updatedAt,
        path,
        rawGroups: [group],
      });
      continue;
    }

    existing.count += row.count;
    existing.rawGroups.push(group);
    if (updatedAt.getTime() > existing.updatedAt.getTime()) {
      existing.updatedAt = updatedAt;
    }
    existing.categoryLabel = resolveCategoryLabel(
      existing.categorySlug,
      "hub",
    );
    existing.brandLabel = preferLabel(existing.brandLabel, row.brand);
    existing.modelLabel = preferLabel(existing.modelLabel, row.deviceModel);
  }

  return byPath;
}

/**
 * Authoritative SEO hub eligibility: path-merged raw groups with at least
 * 2 approved listings (same convention as sitemap leaf inclusion).
 */
export function buildQualifyingPartsHubsFromRaw(
  raw: PartsHubRawGroup[],
): QualifyingPartsHub[] {
  return [...mergeRawGroupsByPath(raw).values()]
    .filter((hub) => hub.count >= PARTS_HUB_MIN_LISTINGS.model)
    .map((hub) => ({
      categorySlug: hub.categorySlug,
      brandSlug: hub.brandSlug,
      modelSlug: hub.modelSlug,
      categoryLabel: hub.categoryLabel,
      brandLabel: hub.brandLabel,
      modelLabel: hub.modelLabel,
      count: hub.count,
      updatedAt: hub.updatedAt,
      path: hub.path,
    }))
    .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
}

/** @deprecated Prefer buildQualifyingPartsHubsFromRaw(getRaw…). Kept for scripts. */
export async function loadQualifyingPartsHubs(): Promise<QualifyingPartsHub[]> {
  return buildQualifyingPartsHubsFromRaw(await loadRawPartsHubGroups());
}

export function resolvePartsHubLeafMembershipFromRaw(
  raw: PartsHubRawGroup[],
  categorySlug: string,
  brandSlug: string,
  modelSlug: string,
): PartsHubLeafMembership | null {
  const cat = slugifyPathSegment(categorySlug);
  const brand = slugifyPathSegment(brandSlug);
  const model = slugifyPathSegment(modelSlug);
  if (!cat || !brand || !model) return null;

  const path = `/parts/${cat}/${brand}/${model}`;
  const merged = mergeRawGroupsByPath(raw).get(path);
  if (!merged) return null;

  return {
    path: merged.path,
    categorySlug: merged.categorySlug,
    brandSlug: merged.brandSlug,
    modelSlug: merged.modelSlug,
    categoryLabel: resolveCategoryLabel(merged.categorySlug, "hub"),
    brandLabel: merged.brandLabel,
    modelLabel: merged.modelLabel,
    total: merged.count,
    rawGroups: merged.rawGroups,
  };
}

export function buildPartsHubCategoriesFromRaw(
  raw: PartsHubRawGroup[],
): PartsHubCategory[] {
  const map = new Map<string, PartsHubCategory>();
  const brandsByCategory = new Map<string, Set<string>>();
  const modelHubs = new Set(
    buildQualifyingPartsHubsFromRaw(raw).map((hub) => hub.categorySlug),
  );
  const hubCountByCategory = new Map<string, number>();
  for (const hub of buildQualifyingPartsHubsFromRaw(raw)) {
    hubCountByCategory.set(
      hub.categorySlug,
      (hubCountByCategory.get(hub.categorySlug) || 0) + 1,
    );
  }

  for (const row of raw) {
    const categorySlug = slugifyPathSegment(row.partType);
    const brandSlug = slugifyPathSegment(row.brand);
    if (!categorySlug || !brandSlug) continue;
    const updatedAt = asDate(row.updatedAt);

    let brands = brandsByCategory.get(categorySlug);
    if (!brands) {
      brands = new Set();
      brandsByCategory.set(categorySlug, brands);
    }
    brands.add(brandSlug);

    const existing = map.get(categorySlug);
    if (!existing) {
      map.set(categorySlug, {
        slug: categorySlug,
        label: resolveCategoryLabel(categorySlug, "hub"),
        brandCount: 0,
        hubCount: 0,
        listingCount: row.count,
        updatedAt,
      });
      continue;
    }
    existing.listingCount += row.count;
    if (updatedAt.getTime() > existing.updatedAt.getTime()) {
      existing.updatedAt = updatedAt;
    }
  }

  const eligible: PartsHubCategory[] = [];
  for (const [slug, cat] of map) {
    if (cat.listingCount < PARTS_HUB_MIN_LISTINGS.category) continue;
    cat.brandCount = brandsByCategory.get(slug)?.size ?? 0;
    cat.hubCount = hubCountByCategory.get(slug) || (modelHubs.has(slug) ? 1 : 0);
    eligible.push(cat);
  }

  return eligible.sort((a, b) =>
    a.label.localeCompare(b.label, undefined, { sensitivity: "base" }),
  );
}

/** @deprecated Prefer buildPartsHubCategoriesFromRaw. Kept for older tests. */
export function buildPartsHubCategories(
  hubs: QualifyingPartsHub[],
): PartsHubCategory[] {
  return buildPartsHubCategoriesFromRaw(
    hubs.map((hub) => ({
      partType: hub.categorySlug,
      brand: hub.brandSlug,
      deviceModel: hub.modelSlug,
      count: hub.count,
      updatedAt: hub.updatedAt,
    })),
  );
}

export function buildPartsHubBrandsFromRaw(
  raw: PartsHubRawGroup[],
  categorySlug: string,
): PartsHubBrand[] {
  const slug = slugifyPathSegment(categorySlug);
  if (!slug) return [];

  const qualifying = buildQualifyingPartsHubsFromRaw(raw).filter(
    (hub) => hub.categorySlug === slug,
  );
  const map = new Map<string, PartsHubBrand>();
  const modelsByBrand = new Map<string, Set<string>>();
  const hubCountByBrand = new Map<string, number>();

  for (const hub of qualifying) {
    hubCountByBrand.set(
      hub.brandSlug,
      (hubCountByBrand.get(hub.brandSlug) || 0) + 1,
    );
  }

  for (const row of raw) {
    const category = slugifyPathSegment(row.partType);
    const brandSlug = slugifyPathSegment(row.brand);
    const modelSlug = slugifyPathSegment(row.deviceModel);
    if (category !== slug || !brandSlug || !modelSlug) continue;
    const updatedAt = asDate(row.updatedAt);

    let models = modelsByBrand.get(brandSlug);
    if (!models) {
      models = new Set();
      modelsByBrand.set(brandSlug, models);
    }
    models.add(modelSlug);

    const existing = map.get(brandSlug);
    if (!existing) {
      map.set(brandSlug, {
        slug: brandSlug,
        label: row.brand || labelFromSlug(brandSlug),
        modelCount: 0,
        hubCount: 0,
        listingCount: row.count,
        updatedAt,
      });
      continue;
    }
    existing.listingCount += row.count;
    existing.label = preferLabel(existing.label, row.brand);
    if (updatedAt.getTime() > existing.updatedAt.getTime()) {
      existing.updatedAt = updatedAt;
    }
  }

  const eligible: PartsHubBrand[] = [];
  for (const [brandSlug, brand] of map) {
    if (brand.listingCount < PARTS_HUB_MIN_LISTINGS.brand) continue;
    brand.modelCount = modelsByBrand.get(brandSlug)?.size ?? 0;
    brand.hubCount = hubCountByBrand.get(brandSlug) || 0;
    eligible.push(brand);
  }

  return eligible.sort((a, b) =>
    a.label.localeCompare(b.label, undefined, { sensitivity: "base" }),
  );
}

export function buildPartsHubBrands(
  hubs: QualifyingPartsHub[],
  categorySlug: string,
): PartsHubBrand[] {
  return buildPartsHubBrandsFromRaw(
    hubs.map((hub) => ({
      partType: hub.categorySlug,
      brand: hub.brandLabel || hub.brandSlug,
      deviceModel: hub.modelLabel || hub.modelSlug,
      count: hub.count,
      updatedAt: hub.updatedAt,
    })),
    categorySlug,
  );
}

export function buildPartsHubModels(
  hubs: QualifyingPartsHub[],
  categorySlug: string,
  brandSlug: string,
): PartsHubModel[] {
  const cat = slugifyPathSegment(categorySlug);
  const brand = slugifyPathSegment(brandSlug);
  if (!cat || !brand) return [];

  return hubs
    .filter((h) => h.categorySlug === cat && h.brandSlug === brand)
    .map((h) => ({
      slug: h.modelSlug,
      label: h.modelLabel,
      count: h.count,
      updatedAt: h.updatedAt,
      path: h.path,
    }))
    .sort((a, b) =>
      a.label.localeCompare(b.label, undefined, { sensitivity: "base" }),
    );
}
