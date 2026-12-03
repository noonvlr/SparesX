import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  classifyChannel,
  parseUtm,
  stripSensitiveParams,
} from "@/lib/fp-analytics/attribution";
import { parseDevice } from "@/lib/fp-analytics/device";

describe("fp-analytics attribution", () => {
  it("treats a missing referrer as direct", () => {
    assert.equal(classifyChannel(null, {}), "direct");
    assert.equal(classifyChannel(undefined), "direct");
  });

  it("classifies referrer hosts", () => {
    assert.equal(classifyChannel("www.google.com"), "organic_search");
    assert.equal(classifyChannel("google.co.in"), "organic_search");
    assert.equal(classifyChannel("l.facebook.com"), "social");
    assert.equal(classifyChannel("wa.me"), "messaging");
    assert.equal(classifyChannel("blog.example.org"), "referral");
    assert.equal(classifyChannel("docs.google.com"), "referral");
  });

  it("prefers UTM medium over referrer", () => {
    assert.equal(classifyChannel("www.google.com", { utmMedium: "cpc" }), "paid");
    assert.equal(classifyChannel(null, { utmMedium: "email", utmSource: "news" }), "email");
    assert.equal(classifyChannel(null, { utmSource: "whatsapp" }), "messaging");
    assert.equal(classifyChannel(null, { utmSource: "partner-x" }), "other");
  });

  it("marks own hosts as internal", () => {
    assert.equal(classifyChannel("www.sparesx.in", {}, ["sparesx.in"]), "internal");
  });

  it("parses and bounds UTM params", () => {
    const utm = parseUtm(
      new URLSearchParams("utm_source=Google&utm_medium=CPC&utm_campaign=" + "x".repeat(300)),
    );
    assert.equal(utm.utmSource, "google");
    assert.equal(utm.utmMedium, "cpc");
    assert.equal(utm.utmCampaign?.length, 100);
    assert.deepEqual(parseUtm(null), {});
  });

  it("strips sensitive params and hashes", () => {
    assert.equal(
      stripSensitiveParams("/reset?token=abc&email=a@b.co&utm_source=x#frag"),
      "/reset?utm_source=x",
    );
    assert.equal(
      stripSensitiveParams("https://sparesx.in/p?access_token=1&brand=apple"),
      "https://sparesx.in/p?brand=apple",
    );
  });

  it("parses device families without storing the UA", () => {
    const iphone = parseDevice(
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
    );
    assert.deepEqual(iphone, { device: "mobile", browser: "safari", os: "ios" });

    const desktop = parseDevice(
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 Edg/120.0.0.0",
    );
    assert.deepEqual(desktop, { device: "desktop", browser: "edge", os: "windows" });

    assert.equal(
      parseDevice("Mozilla/5.0 (Linux; Android 13; SM-X700) Chrome/120.0 Safari/537.36").device,
      "tablet",
    );
    assert.equal(parseDevice("").device, "unknown");
  });
});
