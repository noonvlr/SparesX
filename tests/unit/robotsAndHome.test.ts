import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { GET } from "@/app/robots.txt/route";
import { HOME_META } from "@/lib/seo/entities";

describe("robots and homepage metadata", () => {
  it("keeps public technician pages crawlable", async () => {
    const response = await GET();
    const body = await response.text();
    assert.match(body, /Disallow: \/technician\$/);
    assert.match(body, /Disallow: \/technician\//);
    assert.doesNotMatch(body, /Disallow: \/technician\n/);
    assert.match(body, /Sitemap: https:\/\/www\.sparesx\.com\/sitemap\.xml/);
    assert.match(body, /Allow: \//);
    assert.match(body, /Disallow: \/admin/);
    assert.match(body, /Disallow: \/dashboard/);
    assert.match(body, /Disallow: \/api/);
  });

  it("uses India commercial homepage metadata", () => {
    assert.equal(
      HOME_META.title,
      "SparesX | Buy & Sell New and Used Mobile Spare Parts in India",
    );
    assert.match(HOME_META.description, /mobile spare parts in India/);
  });
});
