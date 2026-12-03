import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { redactSearchQuery, searchQueryKey } from "@/lib/fp-analytics/sanitize";
import {
  istDay,
  istDayRange,
  istDaysBetween,
  parseDateRange,
} from "@/lib/fp-analytics/time";

describe("fp-analytics IST day helpers", () => {
  it("buckets instants into IST days", () => {
    assert.equal(istDay(new Date("2026-12-03T18:29:59.999Z")), "2026-12-03");
    assert.equal(istDay(new Date("2026-12-03T18:30:00.000Z")), "2026-12-04");
    assert.equal(istDay(new Date("2026-12-03T00:00:00.000Z")), "2026-12-03");
  });

  it("returns UTC bounds for an IST day", () => {
    const { start, end } = istDayRange("2026-12-04");
    assert.equal(start.toISOString(), "2026-12-03T18:30:00.000Z");
    assert.equal(end.toISOString(), "2026-12-04T18:30:00.000Z");
    assert.deepEqual(istDaysBetween("2026-12-30", "2027-01-02"), [
      "2026-12-30",
      "2026-12-31",
      "2027-01-01",
      "2027-01-02",
    ]);
  });

  it("parses date ranges with defaults, swaps and clamps", () => {
    const now = new Date("2026-12-03T10:00:00.000Z");
    const def = parseDateRange(null, null, { now, defaultDays: 7 });
    assert.equal(def.from, "2026-11-27");
    assert.equal(def.to, "2026-12-03");
    assert.equal(def.days, 7);

    const swapped = parseDateRange("2026-12-03", "2026-12-01", { now });
    assert.equal(swapped.from, "2026-12-01");
    assert.equal(swapped.to, "2026-12-03");
    assert.equal(swapped.end.toISOString(), "2026-12-03T18:30:00.000Z");

    assert.equal(parseDateRange("2020-01-01", "2026-12-03", { now, maxDays: 30 }).days, 30);
    assert.equal(parseDateRange("2026-02-31", "bad", { now }).to, "2026-12-03");
  });
});

describe("fp-analytics redactSearchQuery", () => {
  it("strips emails and phone numbers", () => {
    assert.equal(redactSearchQuery("iphone 11 screen a@b.com 98765 43210"), "iphone 11 screen");
    assert.equal(redactSearchQuery("call +91 98765-43210 now"), "call now");
    assert.equal(redactSearchQuery("9876543210"), "");
  });

  it("keeps short numbers and model names", () => {
    assert.equal(redactSearchQuery("Galaxy S21 128 GB"), "Galaxy S21 128 GB");
    assert.equal(redactSearchQuery("redmi 12 pro 5g"), "redmi 12 pro 5g");
  });

  it("bounds length, collapses whitespace and builds a key", () => {
    assert.equal(redactSearchQuery("a".repeat(500)).length, 120);
    assert.equal(redactSearchQuery("  battery \n  oppo  "), "battery oppo");
    assert.equal(searchQueryKey("  Battery   OPPO "), "battery oppo");
    assert.equal(redactSearchQuery(null), "");
  });
});
