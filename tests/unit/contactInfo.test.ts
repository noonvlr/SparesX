import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  containsPublicContactInfo,
  sanitizePublicContactInfo,
} from "@/lib/privacy/contactInfo";
import { serializeJsonLd } from "@/lib/seo/jsonLd";

describe("public contact information", () => {
  it("detects Indian mobile numbers, emails, and WhatsApp links", () => {
    assert.equal(containsPublicContactInfo("Call 9876543210 today"), true);
    assert.equal(containsPublicContactInfo("Reach me on +91 98765 43210"), true);
    assert.equal(containsPublicContactInfo("+91-9876543210"), true);
    assert.equal(containsPublicContactInfo("09876543210"), true);
    assert.equal(containsPublicContactInfo("mail seller@example.com"), true);
    assert.equal(containsPublicContactInfo("https://wa.me/919876543210"), true);
    assert.equal(
      containsPublicContactInfo(
        "nine eight seven six five four three two one zero",
      ),
      true,
    );
  });

  it("ignores model numbers, prices, RAM and board markings", () => {
    assert.equal(containsPublicContactInfo("Redmi Note 11 motherboard"), false);
    assert.equal(containsPublicContactInfo("Samsung SM-S928B"), false);
    assert.equal(containsPublicContactInfo("Price ₹12,999 negotiable"), false);
    assert.equal(containsPublicContactInfo("6 GB RAM and 128 GB storage"), false);
    assert.equal(containsPublicContactInfo("Board number 820-00165-A"), false);
    assert.equal(containsPublicContactInfo("IMEI 356938035643809"), false);
    assert.equal(containsPublicContactInfo("Model A3108"), false);
    assert.equal(containsPublicContactInfo("USB-C charging port"), false);
  });

  it("sanitises public text without deleting the rest of the description", () => {
    const cleaned = sanitizePublicContactInfo(
      "Used display with minor scratches. Call 98765 43210 for more photos.",
    );
    assert.match(cleaned, /Used display with minor scratches/);
    assert.doesNotMatch(cleaned, /98765/);
  });

  it("escapes JSON-LD so user text cannot break out of the script tag", () => {
    const json = serializeJsonLd({ name: "</script><script>alert(1)</script>" });
    assert.doesNotMatch(json, /<\/script>/);
    assert.match(json, /\\u003c\/script>/);
  });
});
