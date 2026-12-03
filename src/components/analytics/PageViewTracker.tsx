"use client";

import { useEffect, useRef } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { isExcludedPath } from "@/lib/fp-analytics/sanitize";
import { trackFpEvent } from "./fpTracker";
import { resetProductImpressions } from "./ProductImpressionObserver";

const SEARCH_KEYS = ["search"];
const FILTER_KEYS = [
  "deviceCategory",
  "category",
  "brand",
  "deviceModel",
  "model",
  "partType",
  "condition",
  "minPrice",
  "maxPrice",
  "city",
  "nearby",
  "sellerType",
  "negotiable",
];
const SORT_KEY = "sort";

function entityTypeFor(pathname: string): string | undefined {
  const parts = pathname.split("/").filter(Boolean);
  if (parts.length !== 2) return undefined;
  if (parts[0] === "products") return "product";
  if (parts[0] === "requests") return "request";
  return undefined;
}

/** Fires one page_view per path (and per meaningful /products query change). */
export default function PageViewTracker() {
  const pathname = usePathname() || "/";
  const searchParams = useSearchParams();
  const lastKey = useRef<string | null>(null);
  const lastPath = useRef<string | null>(null);

  const listing = pathname === "/products";
  const search = listing ? SEARCH_KEYS.some((k) => searchParams?.get(k)) : false;
  const filters = listing ? FILTER_KEYS.some((k) => searchParams?.get(k)) : false;
  const signature = listing
    ? [...SEARCH_KEYS, ...FILTER_KEYS, SORT_KEY]
        .map((k) => `${k}=${searchParams?.get(k) ?? ""}`)
        .join("&")
    : "";

  useEffect(() => {
    if (isExcludedPath(pathname)) return;
    const key = `${pathname}?${signature}`;
    if (lastKey.current === key) return;
    lastKey.current = key;

    if (lastPath.current !== pathname) {
      lastPath.current = pathname;
      resetProductImpressions();
    }

    const meta: Record<string, unknown> = {};
    const entityType = entityTypeFor(pathname);
    if (entityType) meta.entityType = entityType;
    if (listing) {
      meta.hasSearch = search;
      meta.hasFilters = filters;
    }
    trackFpEvent("page_view", { path: pathname, meta });
  }, [pathname, signature, listing, search, filters]);

  return null;
}
