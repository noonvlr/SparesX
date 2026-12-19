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
import { categoryHubIntro } from "@/lib/products/categoryLabels";
import {
  getPartsHubBrands,
  getPartsHubCategories,
  getPartsHubCategory,
  loadPartsHubScopedListings,
} from "@/lib/seo/partsHubs";
import { slugifyPathSegment } from "@/lib/seo/partsPath";
import { SITE_NAME } from "@/lib/seo/site";

export const revalidate = 3600;

type Params = {
  params: Promise<{ category: string }>;
};

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { category: raw } = await params;
  const categorySlug = slugifyPathSegment(raw);
  const category = categorySlug
    ? await getPartsHubCategory(categorySlug)
    : null;

  if (!category) {
    return {
      title: "Parts",
      robots: { index: false, follow: true },
    };
  }

  const path = `/parts/${category.slug}`;
  const title = `${category.label} in India`;
  const description = `${categoryHubIntro(category.label)} Compare ${category.listingCount} live listings on ${SITE_NAME}.`;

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
    robots: { index: category.listingCount >= 2, follow: true },
  };
}

export default async function PartsCategoryPage({ params }: Params) {
  const { category: raw } = await params;
  const categorySlug = slugifyPathSegment(raw);
  if (!categorySlug) notFound();

  const category = await getPartsHubCategory(categorySlug);
  if (!category) notFound();

  const [brands, listings, related] = await Promise.all([
    getPartsHubBrands(category.slug),
    loadPartsHubScopedListings({ categorySlug: category.slug, limit: 24 }),
    getPartsHubCategories(),
  ]);

  const path = `/parts/${category.slug}`;
  const jsonLdCrumbs = [
    { name: "Parts", href: "/parts" },
    { name: category.label, href: path },
  ];
  const relatedCategories = related
    .filter((item) => item.slug !== category.slug)
    .slice(0, 8);
  const browseHref = `/products?partType=${encodeURIComponent(category.slug)}`;

  return (
    <main className="min-h-screen bg-[var(--surface-2)]">
      <BreadcrumbJsonLd items={jsonLdCrumbs} />

      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
        <Breadcrumbs
          items={[
            { name: "Parts", href: "/parts" },
            { name: category.label },
          ]}
        />

        <PageHeader
          className="mb-4"
          title={category.label}
          description={categoryHubIntro(category.label)}
        />

        <p className="mb-6 text-sm text-[var(--muted)]">
          {category.listingCount} live listing
          {category.listingCount === 1 ? "" : "s"} from technicians and
          spare-parts sellers. Buyers and sellers connect directly on {SITE_NAME}.
        </p>

        {brands.length > 0 ? (
          <>
            <h2 className="mb-3 text-lg font-semibold text-[var(--ink)]">
              Brands with {category.label.toLowerCase()}
            </h2>
            <ul className="mb-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {brands.map((brand) => (
                <li key={brand.slug}>
                  <Link
                    href={`/parts/${category.slug}/${brand.slug}`}
                    className="block rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] px-4 py-4 hover:border-[var(--brand-muted)] transition-colors"
                  >
                    <span className="text-base font-semibold text-[var(--ink)]">
                      {brand.label}
                    </span>
                    <span className="mt-1 block text-sm text-[var(--muted)]">
                      {brand.listingCount} listing
                      {brand.listingCount === 1 ? "" : "s"} · {brand.modelCount}{" "}
                      model{brand.modelCount === 1 ? "" : "s"}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        ) : null}

        <h2 className="mb-3 text-lg font-semibold text-[var(--ink)]">
          Current {category.label.toLowerCase()} listings
        </h2>
        {listings.products.length === 0 ? (
          <p className="text-sm text-[var(--muted)]">
            No public listings are available in this category right now.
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

        {relatedCategories.length > 0 ? (
          <nav aria-label="Related categories" className="mt-10">
            <h2 className="mb-3 text-lg font-semibold text-[var(--ink)]">
              Related categories
            </h2>
            <ul className="flex flex-wrap gap-2">
              {relatedCategories.map((item) => (
                <li key={item.slug}>
                  <Link
                    href={`/parts/${item.slug}`}
                    className="inline-flex rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm font-medium text-[var(--ink)] hover:border-[var(--brand-muted)]"
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        ) : null}
      </section>
    </main>
  );
}
