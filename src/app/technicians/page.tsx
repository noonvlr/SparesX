import type { Metadata } from "next";
import Link from "next/link";
import TrustBadges from "@/components/TrustBadges";
import StarRatingDisplay from "@/components/StarRatingDisplay";
import { Card, EmptyState, PageHeader } from "@/components/ui/Card";
import UploadedImage from "@/components/ui/UploadedImage";
import TechniciansDirectoryFilters from "./_components/TechniciansDirectoryFilters";
import { SITE_NAME } from "@/lib/seo/site";
import { connectDB } from "@/lib/db/connect";
import { User } from "@/lib/models/User";
import { expandNearbyCities, canonicalizeCity, isSameCity } from "@/lib/geo/nearbyCities";
import { pickTrustFields } from "@/lib/trust";

type RawSearchParams = Record<string, string | string[] | undefined>;

function firstParam(value: string | string[] | undefined) {
  if (Array.isArray(value)) return value[0];
  return value;
}

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}): Promise<Metadata> {
  const raw = await searchParams;
  const city = firstParam(raw.city);
  const filtered = Boolean(city || firstParam(raw.nearby));

  return {
    title: city ? `Technicians in ${city}` : "Technicians",
    description: city
      ? `Technicians in ${city} on ${SITE_NAME}. Phone-verified and trusted technicians for mobile spare parts.`
      : "Browse technicians on SparesX. Phone-verified and trusted technicians for mobile spare parts across India.",
    keywords: [
      "phone-verified technicians",
      "technician network",
      "trusted technicians",
      "spare parts technicians",
      "mobile repair technicians",
    ],
    alternates: {
      canonical: "/technicians",
    },
    openGraph: {
      title: city
        ? `Technicians in ${city} | ${SITE_NAME}`
        : `Technicians | ${SITE_NAME}`,
      description:
        "Browse technicians on SparesX. Connect with phone-verified and trusted technicians.",
      type: "website",
      url: "/technicians",
    },
    twitter: {
      card: "summary_large_image",
      title: city
        ? `Technicians in ${city} | ${SITE_NAME}`
        : `Technicians | ${SITE_NAME}`,
      description:
        "Connect with phone-verified mobile spare parts technicians.",
    },
    robots: {
      index: !filtered,
      follow: true,
    },
  };
}

/** Same data as GET /api/sellers — queried in-process (no SSR self-fetch). */
async function loadTechnicians(opts: {
  city?: string;
  nearby?: boolean;
  search?: string;
  page?: number;
  limit?: number;
}) {
  await connectDB();
  const limit = Math.min(48, Math.max(1, opts.limit || 24));
  const page = Math.max(1, opts.page || 1);
  const filter: Record<string, unknown> = {
    role: "technician",
    isBlocked: false,
  };

  let preferred = "";
  if (opts.city) {
    preferred = canonicalizeCity(opts.city);
    const cities = opts.nearby
      ? expandNearbyCities(opts.city)
      : [preferred || opts.city];
    filter.city = {
      $in: cities.map(
        (c) => new RegExp(`^${c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i"),
      ),
    };
  }
  if (opts.search?.trim()) {
    filter.name = {
      $regex: opts.search.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
      $options: "i",
    };
  }

  const total = await User.countDocuments(filter);
  const docs = await User.find(filter)
    .select(
      "name profilePicture createdAt phoneVerified emailVerified kycVerified businessVerified addressVerified isTrusted trustScore activeBadgeKeys specialBadgeKeys role city state averageRating ratingCount responseRate chatInboundOpportunities",
    )
    .sort({ createdAt: -1 })
    .skip((page - 1) * limit)
    .limit(limit);

  let mapped = docs.map((s) => ({
    ...s.toObject(),
    ...pickTrustFields(s),
    sameCity: preferred ? isSameCity(preferred, s.city) : undefined,
  }));

  if (preferred) {
    mapped = mapped.sort(
      (a, b) => Number(Boolean(b.sameCity)) - Number(Boolean(a.sameCity)),
    );
  }

  return {
    technicians: mapped,
    total,
    page,
    pages: Math.max(1, Math.ceil(total / limit)),
  };
}

export default async function TechniciansPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  const raw = await searchParams;
  const city = firstParam(raw.city);
  const nearby =
    firstParam(raw.nearby) === "1" || firstParam(raw.nearby) === "true";
  const search = firstParam(raw.q) || firstParam(raw.search) || "";
  const page = Math.max(1, parseInt(firstParam(raw.page) || "1", 10) || 1);

  let technicians: Awaited<
    ReturnType<typeof loadTechnicians>
  >["technicians"] = [];
  let total = 0;
  let pages = 1;
  let loadError = "";
  try {
    const result = await loadTechnicians({
      city,
      nearby,
      search,
      page,
      limit: 24,
    });
    technicians = result.technicians;
    total = result.total;
    pages = result.pages;
  } catch {
    loadError = "Could not load technicians right now.";
  }

  return (
    <main className="min-h-screen bg-[var(--surface-2)]">
      <section className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10">
        <PageHeader
          title="Technicians"
          description="Look for verification (teal), reputation (gold), and special (purple) badges when choosing a technician."
        />
        <TechniciansDirectoryFilters
          city={city}
          nearby={nearby}
          search={search}
        />
        {city || search ? (
          <p className="mb-4 text-sm text-[var(--muted)]">
            {total} technician{total === 1 ? "" : "s"}
            {city ? ` in ${city}` : ""}
            {nearby && city ? " and nearby cities" : ""}
            {search ? ` matching “${search}”` : ""}.{" "}
            <Link
              href="/technicians"
              className="text-[var(--brand)] font-medium"
            >
              Clear filters
            </Link>
          </p>
        ) : null}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {loadError ? (
            <EmptyState
              className="col-span-full rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)]"
              title="Could not load technicians"
              description={loadError}
            />
          ) : technicians.length === 0 ? (
            <EmptyState
              className="col-span-full rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)]"
              title="No technicians found yet"
              description="Try another city or name, or check back as technicians join SparesX."
            />
          ) : (
            technicians.map((tech) => (
              <Card key={String(tech._id)} hover className="p-5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex items-start gap-3">
                    {tech.profilePicture ? (
                      <UploadedImage
                        src={tech.profilePicture}
                        alt=""
                        width={48}
                        height={48}
                        className="h-12 w-12 rounded-full object-cover border border-[var(--border)]"
                      />
                    ) : null}
                    <div>
                    <Link
                      href={`/u/${tech._id}`}
                      className="text-lg font-semibold text-[var(--ink)] hover:text-[var(--brand-hover)]"
                    >
                      {tech.name}
                    </Link>
                    {tech.sameCity ? (
                      <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--brand)] mt-0.5">
                        Same city
                      </p>
                    ) : null}
                    <div className="mt-1">
                      <StarRatingDisplay
                        value={tech.averageRating || 0}
                        count={tech.ratingCount || 0}
                      />
                    </div>
                    {typeof tech.responseRate === "number" &&
                    (tech.responseSampleSize || 0) >= 3 ? (
                      <p className="text-xs text-[var(--muted)] mt-1">
                        Usually replies within 24h ({tech.responseRate}%)
                      </p>
                    ) : null}
                    </div>
                  </div>
                  <TrustBadges
                    density="compact"
                    phoneVerified={tech.phoneVerified}
                    emailVerified={tech.emailVerified}
                    kycVerified={tech.kycVerified}
                    businessVerified={tech.businessVerified}
                    addressVerified={tech.addressVerified}
                    isTrusted={tech.isTrusted}
                    trustScore={tech.trustScore}
                    trustLabel={tech.trustLabel}
                    badges={tech.badges}
                    activeBadgeKeys={tech.activeBadgeKeys}
                    showScore
                  />
                </div>
                {(tech.city || tech.state) && (
                  <p className="text-sm text-[var(--muted)] mt-1">
                    {[tech.city, tech.state].filter(Boolean).join(", ")}
                  </p>
                )}
                <p className="text-sm text-[var(--muted)] mt-2">
                  Active since{" "}
                  {new Date(tech.createdAt).toLocaleDateString("en-US", {
                    year: "numeric",
                    month: "short",
                    day: "numeric",
                    timeZone: "UTC",
                  })}
                </p>
              </Card>
            ))
          )}
        </div>
        {pages > 1 ? (
          <div className="mt-6 flex items-center justify-center gap-3 text-sm">
            {page > 1 ? (
              <Link
                href={`/technicians?${new URLSearchParams({
                  ...(city ? { city } : {}),
                  ...(nearby ? { nearby: "1" } : {}),
                  ...(search ? { q: search } : {}),
                  page: String(page - 1),
                }).toString()}`}
                className="text-[var(--brand)] font-medium"
              >
                Previous
              </Link>
            ) : null}
            <span className="text-[var(--muted)]">
              Page {page} of {pages}
            </span>
            {page < pages ? (
              <Link
                href={`/technicians?${new URLSearchParams({
                  ...(city ? { city } : {}),
                  ...(nearby ? { nearby: "1" } : {}),
                  ...(search ? { q: search } : {}),
                  page: String(page + 1),
                }).toString()}`}
                className="text-[var(--brand)] font-medium"
              >
                Next
              </Link>
            ) : null}
          </div>
        ) : null}
      </section>
    </main>
  );
}
