import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { resolveCategoryLabel } from "@/lib/products/categoryLabels";
import {
  formatListingAlt,
  formatListingTitle,
  formatPartTypeLabel,
} from "@/lib/products/listingTitle";
import {
  buildProductSeoDescription,
  buildProductSeoTitle,
} from "@/lib/seo/productMeta";
import { buildProductSlugBase } from "@/lib/products/productSlug";

describe("product titles and category labels", () => {
  it("formats commercial product titles without repeating Mobile", () => {
    assert.equal(
      formatListingTitle({
        brand: "Mi",
        deviceModel: "Redmi 13c 5g",
        partType: "mobile-mobile",
      }),
      "Mi Redmi 13C 5G – Mobile Phone",
    );
    assert.equal(
      formatListingTitle({
        brand: "Apple",
        deviceModel: "iPhone 12",
        partType: "mobile-camera",
      }),
      "Apple iPhone 12 Camera",
    );
    assert.equal(
      formatListingTitle({
        brand: "Samsung",
        deviceModel: "Galaxy S22 Plus 5G",
        partType: "mobile-motherboard",
      }),
      "Samsung Galaxy S22 Plus 5G Motherboard",
    );
    assert.equal(
      formatListingTitle({
        brand: "realme",
        deviceModel: "12x 5g",
        partType: "mobile-battery",
      }),
      "Realme 12x 5G Battery",
    );
    assert.equal(
      formatListingTitle({
        brand: "Redmi",
        deviceModel: "Note 11",
        partType: "mobile-charging-port",
      }),
      "Redmi Note 11 Charging Port",
    );
  });

  it("handles missing fields and preserves special identifiers", () => {
    assert.equal(formatListingTitle({ name: "Loose board" }), "Loose Board");
    assert.equal(
      formatListingTitle({
        brand: "Apple",
        deviceModel: "iPhone 12",
      }),
      "Apple iPhone 12",
    );
    assert.match(
      formatListingTitle({
        brand: "Samsung",
        deviceModel: "S22 OLED",
        partType: "mobile-display",
      }),
      /OLED/,
    );
  });

  it("uses human category labels instead of raw slugs", () => {
    assert.equal(resolveCategoryLabel("mobile-charging-port", "hub"), "Mobile Charging Ports");
    assert.equal(resolveCategoryLabel("mobile-motherboard", "hub"), "Mobile Motherboards");
    assert.equal(resolveCategoryLabel("mobile-display", "hub"), "Mobile Phone Displays");
    assert.equal(formatPartTypeLabel("mobile-camera"), "Cameras");
  });

  it("adds condition to SEO titles and keeps slugs independent of title copy", () => {
    assert.equal(
      buildProductSeoTitle({
        brand: "Samsung",
        deviceModel: "Galaxy S22 Plus 5G",
        partType: "mobile-motherboard",
        condition: "used",
      }),
      "Samsung Galaxy S22 Plus 5G Motherboard (Used)",
    );
    assert.equal(
      buildProductSlugBase({
        brand: "Samsung",
        deviceModel: "Galaxy S22 Plus 5G",
        partType: "mobile-motherboard",
        condition: "new",
      }),
      "samsung-galaxy-s22-plus-5g-mobile-motherboard-new",
    );
  });

  it("does not leak seller phone numbers into meta descriptions", () => {
    const description = buildProductSeoDescription({
      brand: "Apple",
      deviceModel: "iPhone 12",
      partType: "mobile-camera",
      condition: "used",
      price: 5000,
      description:
        "Used camera module in working condition. Call 9876543210 or WhatsApp for photos.",
    });
    assert.doesNotMatch(description, /9876543210/);
    assert.match(description, /Apple iPhone 12 Camera/);
  });

  it("builds informative alt text without stuffing", () => {
    assert.equal(
      formatListingAlt({
        brand: "Apple",
        deviceModel: "iPhone 12",
        partType: "mobile-camera",
        condition: "used",
      }),
      "Apple iPhone 12 Camera, used condition",
    );
  });
});
