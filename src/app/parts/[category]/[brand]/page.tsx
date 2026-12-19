import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import ProductCard from "@/components/ProductCard";
import {
  BreadcrumbJsonLd,
  Breadcrumbs,
} from "@/components/seo/Breadcrumbs";
import { PageHeader } from "@/components/ui/Card";
import { buttonVariants } from "@/components/ui/button-variants";
import { resolveCategoryLabel } from "@/lib/products/categoryLabels";
import {
  getPartsHubBrand,
  getPartsHubCategory,
  getPartsHubModels,
  loadPartsHubScopedListings,
} from "@/lib/seo/partsHubs";
import { slugifyPathSegment } from "@/lib/seo/partsPath";
import { SITE_NAME } from "@/lib/seo/site";

export const revalidate = 3600;

type Params = {
  params: Promise<{ category: string; brand: string }>;
};

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const raw = await params;
  const categorySlug = slugifyPathSegment(raw.category);
  const brandSlug = slugifyPathSegment(raw.brand);
  const category = categorySlug
    ? await getPartsHubCategory(categorySlug)
    : null;
  const brand =
    category && brandSlug
      ? await getPartsHubBrand(category.slug, brandSlug)
      : null;

  if (!category || !brand) {
    return {
      title: "Parts",
      robots: { index: false, follow: true },
    };
  }

  const path = `/parts/${category.slug}/${brand.slug}`;
  const partNoun = resolveCategoryLabel(category.slug, "part");
  const title = `${brand.label} ${partNoun} Parts in India`;
  const description = `Browse ${brand.label} ${partNoun.toLowerCase()} spare parts on ${SITE_NAME}. Compare ${brand.listingCount} technician listings across India and contact the seller directly.`;

  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: {
      title: `${title} | ${SITE_NAME}`,
      description,
      type: "website",
      url: path,
    },
    twitter: {
      card: "summary_large_image",
      title: `${title} | ${SITE_NAME}`,
      description,
    },
    robots: { index: brand.listingCount >= 2, follow: true },
  };
}

export default async function PartsBrandPage({ params }: Params) {
  const raw = await params;
  const categorySlug = slugifyPathSegment(raw.category);
  const brandSlug = slugifyPathSegment(raw.brand);
  if (!categorySlug || !brandSlug) notFound();

  const category = await getPartsHubCategory(categorySlug);
  if (!category) notFound();

  const brand = await getPartsHubBrand(category.slug, brandSlug);
  if (!brand) notFound();

  const [models, listings] = await Promise.all([
    getPartsHubModels(category.slug, brand.slug),
    loadPartsHubScopedListings({
      categorySlug: category.slug,
      brandSlug: brand.slug,
      limit: 24,
    }),
  ]);

  const path = `/parts/${category.slug}/${brand.slug}`;
  const partNoun = resolveCategoryLabel(category.slug, "part");
  const jsonLdCrumbs = [
    { name: "Parts", href: "/parts" },
    { name: category.label, href: `/parts/${category.slug}` },
    { name: brand.label, href: path },
  ];
  const browseHref = `/products?partType=${encodeURIComponent(category.slug)}&brand=${encodeURIComponent(brand.label)}`;

  return (
    <main className="min-h-screen bg-[var(--surface-2)]">
      <BreadcrumbJsonLd items={jsonLdCrumbs} />

      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
        <Breadcrumbs
          items={[
            { name: "Parts", href: "/parts" },
            { name: category.label, href: `/parts/${category.slug}` },
            { name: brand.label },
          ]}
        />

        <PageHeader
          className="mb-4"
          title={`${brand.label} ${partNoun}s`}
          description={`Compare ${brand.label} ${partNoun.toLowerCase()} listings from repair technicians and spare-parts sellers across India.`}
        />

        {models.length > 0 ? (
          <>
            <h2 className="mb-3 text-lg font-semibold text-[var(--ink)]">
              Models with enough live stock
            </h2>
            <ul className="mb-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {models.map((model) => (
                <li key={model.slug}>
                  <Link
                    href={model.path}
                    className="block rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] px-4 py-4 hover:border-[var(--brand-muted)] transition-colors"
                  >
                    <span className="text-base font-semibold text-[var(--ink)]">
                      {model.label}
                    </span>
                    <span className="mt-1 block text-sm text-[var(--muted)]">
                      {model.count} listing{model.count === 1 ? "" : "s"}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        ) : null}

        <h2 className="mb-3 text-lg font-semibold text-[var(--ink)]">
          Current {brand.label} {partNoun.toLowerCase()} listings
        </h2>
        {listings.products.length === 0 ? (
          <p className="text-sm text-[var(--muted)]">
            No public listings are available for this brand right now.
          </p>
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-5">
            {listings.products.map((product, index) => (
              <ProductCard
                key={product._id}
                product={product}
                priority={index < 4}
              />
            ))}
          </div>
        )}

        {listings.total > listings.products.length ? (
          <div className="mt-8 text-center">
            <Link href={browseHref} className={buttonVariants({ variant: "outline" })}>
              See all {listings.total} listings
            </Link>
          </div>
        ) : null}
      </section>
    </main>
  );
}
