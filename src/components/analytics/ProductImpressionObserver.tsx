"use client";

import { useCallback, useEffect, useRef } from "react";
import { IMPRESSION_MS, IMPRESSION_RATIO } from "@/lib/fp-analytics/config";
import { trackFpEvent } from "./fpTracker";

type Entry = {
  productId: string;
  list?: string;
  position?: number;
  key: string;
  visible: boolean;
  timer?: number;
};

const entries = new Map<Element, Entry>();
/** One impression per product + list context per page lifetime. */
const emitted = new Set<string>();
let observer: IntersectionObserver | null = null;
let visibilityBound = false;

function clearTimer(entry: Entry) {
  if (entry.timer !== undefined) {
    window.clearTimeout(entry.timer);
    entry.timer = undefined;
  }
}

function fire(el: Element, entry: Entry) {
  entry.timer = undefined;
  if (!entry.visible || document.visibilityState !== "visible") return;
  if (emitted.has(entry.key)) return;
  emitted.add(entry.key);
  entries.delete(el);
  observer?.unobserve(el);
  trackFpEvent("product_impression", {
    entityId: entry.productId,
    meta: { list: entry.list, position: entry.position },
  });
}

function arm(el: Element, entry: Entry) {
  if (entry.timer !== undefined || emitted.has(entry.key)) return;
  entry.timer = window.setTimeout(() => fire(el, entry), IMPRESSION_MS);
}

function onVisibility() {
  for (const [el, entry] of entries) {
    if (document.visibilityState === "visible") {
      if (entry.visible) arm(el, entry);
    } else {
      clearTimer(entry);
    }
  }
}

function getObserver(): IntersectionObserver | null {
  if (observer) return observer;
  if (typeof IntersectionObserver === "undefined") return null;
  observer = new IntersectionObserver(
    (changes) => {
      for (const change of changes) {
        const entry = entries.get(change.target);
        if (!entry) continue;
        entry.visible = change.isIntersecting && change.intersectionRatio >= IMPRESSION_RATIO;
        if (entry.visible) arm(change.target, entry);
        else clearTimer(entry);
      }
    },
    { threshold: [0, IMPRESSION_RATIO] },
  );
  if (!visibilityBound) {
    visibilityBound = true;
    document.addEventListener("visibilitychange", onVisibility);
  }
  return observer;
}

/** Start counting an impression once ≥50% visible for ~1s. Returns an unobserve function. */
export function observeProductImpression(
  el: Element,
  productId: string,
  list?: string,
  position?: number,
): () => void {
  if (typeof window === "undefined" || !productId) return () => {};
  const io = getObserver();
  if (!io) return () => {};

  const key = `${list || ""}|${productId}`;
  if (emitted.has(key)) return () => {};

  entries.set(el, { productId, list, position, key, visible: false });
  io.observe(el);

  return () => {
    const entry = entries.get(el);
    if (entry) clearTimer(entry);
    entries.delete(el);
    io.unobserve(el);
  };
}

/** Call on route change so a return to a list can count again. */
export function resetProductImpressions(): void {
  emitted.clear();
}

/** Ref callback for a product card: `<div ref={useProductImpression(id, "home")}>`. */
export function useProductImpression(
  productId: string,
  list?: string,
  position?: number,
): (el: Element | null) => void {
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);
  return useCallback(
    (el: Element | null) => {
      stop.current?.();
      stop.current = el ? observeProductImpression(el, productId, list, position) : null;
    },
    [productId, list, position],
  );
}
