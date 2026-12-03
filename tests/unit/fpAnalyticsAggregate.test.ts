import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  applyTypeCounts,
  buildSearchRollup,
  capDays,
  emptyDailyRollup,
  resolveAggregationWindow,
  safeMapKey,
  CURSOR_MAX_DAYS,
  CURSOR_OVERLAP_MS,
} from "@/lib/fp-analytics/rollup";
import {
  csvCell,
  pctChange,
  resolveReportRange,
  toCsv,
  topEntries,
} from "@/lib/fp-analytics/reportRange";

const NOW = new Date("2026-12-03T10:00:00.000Z"); // 15:30 IST, 2026-12-03

describe("fp-analytics report range helper", () => {
  it("defaults to 7 days ending today (IST) with an equal previous period", () => {
    const r = resolveReportRange({}, NOW);
    assert.equal(r.preset, "7d");
    assert.equal(r.range.from, "2026-11-27");
    assert.equal(r.range.to, "2026-12-03");
    assert.equal(r.range.days, 7);
    assert.equal(r.previous.from, "2026-11-20");
    assert.equal(r.previous.to, "2026-11-26");
    assert.equal(r.previous.days, 7);
  });

  it("supports today / 28d / 30d presets", () => {
    const today = resolveReportRange({ preset: "today" }, NOW);
    assert.equal(today.range.from, "2026-12-03");
    assert.equal(today.range.to, "2026-12-03");
    assert.equal(today.previous.from, "2026-12-02");
    assert.equal(resolveReportRange({ preset: "28d" }, NOW).range.days, 28);
    assert.equal(resolveReportRange({ preset: "30d" }, NOW).range.from, "2026-11-04");
  });

  it("uses IST day for 'today' around the UTC boundary", () => {
    const lateUtc = new Date("2026-12-03T19:00:00.000Z"); // 00:30 IST on 12-04
    assert.equal(resolveReportRange({ preset: "today" }, lateUtc).range.to, "2026-12-04");
  });

  it("explicit from/to win over preset; reversed bounds are swapped; junk falls back", () => {
    const custom = resolveReportRange(
      { from: "2026-12-02", to: "2026-11-30", preset: "30d" },
      NOW,
    );
    assert.equal(custom.preset, "custom");
    assert.equal(custom.range.from, "2026-11-30");
    assert.equal(custom.range.to, "2026-12-02");
    assert.equal(custom.previous.to, "2026-11-29");
    assert.equal(resolveReportRange({ preset: "bogus" }, NOW).preset, "7d");
    assert.equal(resolveReportRange({ from: "nope" }, NOW).range.days, 7);
  });

  it("computes UTC bounds from IST days", () => {
    const r = resolveReportRange({ preset: "today" }, NOW);
    assert.equal(r.range.start.toISOString(), "2026-12-02T18:30:00.000Z");
    assert.equal(r.range.end.toISOString(), "2026-12-03T18:30:00.000Z");
  });
});

describe("fp-analytics report math & csv", () => {
  it("pctChange handles empty baselines", () => {
    assert.equal(pctChange(150, 100), 50);
    assert.equal(pctChange(50, 100), -50);
    assert.equal(pctChange(0, 0), 0);
    assert.equal(pctChange(5, 0), null);
  });

  it("escapes csv cells and neutralises formulas", () => {
    assert.equal(csvCell('a,"b"'), '"a,""b"""');
    assert.equal(csvCell("=SUM(A1)"), "'=SUM(A1)");
    assert.equal(csvCell(-5), "-5");
    assert.equal(toCsv(["a", "b"], [[1, "x"]]), "a,b\r\n1,x\r\n");
  });

  it("topEntries sorts and computes shares", () => {
    const top = topEntries({ direct: 6, social: 3, other: 1 }, 2);
    assert.deepEqual(
      top.map((t) => t.key),
      ["direct", "social"],
    );
    assert.equal(top[0].share, 0.6);
  });
});

describe("fp-analytics aggregation helpers", () => {
  it("resolves the scan window", () => {
    const fresh = resolveAggregationWindow({ now: NOW });
    assert.equal(fresh.sinceDay, "2026-12-01");
    assert.equal(fresh.maxDays, 3);
    assert.equal(fresh.forced, false);

    const cursorAt = new Date("2026-12-02T20:00:00.000Z");
    const resumed = resolveAggregationWindow({ cursorAt, now: NOW });
    assert.equal(resumed.since.getTime(), cursorAt.getTime() - CURSOR_OVERLAP_MS);
    assert.equal(resumed.maxDays, CURSOR_MAX_DAYS);

    const forced = resolveAggregationWindow({ cursorAt, limitDays: 10, now: NOW });
    assert.equal(forced.forced, true);
    assert.equal(forced.maxDays, 10);
    assert.equal(forced.sinceDay, "2026-11-24");
    assert.equal(resolveAggregationWindow({ limitDays: 9999, now: NOW }).maxDays, 90);
  });

  it("caps days keeping the most recent", () => {
    assert.deepEqual(capDays(["a", "b", "c"], 2), { kept: ["b", "c"], dropped: ["a"] });
    assert.deepEqual(capDays(["a"], 2), { kept: ["a"], dropped: [] });
  });

  it("maps event type counts onto daily counters", () => {
    const d = applyTypeCounts(emptyDailyRollup(), {
      page_view: 10,
      product_view: 4,
      product_impression: 40,
      product_contact_click: 2,
      product_whatsapp_click: 3,
      product_message_click: 1,
      registration_completed: 2,
      product_listing_created: 5,
      request_created: 1,
    });
    assert.equal(d.pageViews, 10);
    assert.equal(d.contacts, 6);
    assert.equal(d.listings, 5);
    assert.equal(d.requests, 1);
    assert.equal(d.registrations, 2);
  });

  it("builds search rollups without double counting zero results", () => {
    const out = buildSearchRollup([
      { q: "Screen ", type: "search_performed", visitorId: "v1", zero: true, n: 2 },
      { q: "screen", type: "search_no_results", visitorId: "v1", n: 2 },
      { q: "SCREEN", type: "search_performed", visitorId: "v2", zero: false, n: 3 },
      { q: "battery", type: "search_performed", visitorId: "v1", zero: false, n: 1 },
      { q: "call 9876543210", type: "search_performed", visitorId: "v3", n: 1 },
      { q: "9876543210", type: "search_performed", visitorId: "v3", n: 1 },
      { type: "page_view", n: 99 },
    ]);
    const screen = out.queries.find((q) => q.queryKey === "screen");
    assert.deepEqual(screen, {
      queryKey: "screen",
      searches: 5,
      zeroResults: 2,
      uniqueSearchers: 2,
    });
    assert.equal(out.queries[0].queryKey, "screen");
    // blank (fully redacted) queries count toward totals but get no query doc
    assert.ok(out.queries.every((q) => q.queryKey !== ""));
    // screen 5 + battery 1 + "call" 1 + fully-redacted 1
    assert.equal(out.searches, 8);
    assert.equal(out.zeroResults, 2);
  });

  it("makes mongo-safe map keys", () => {
    assert.equal(safeMapKey("organic.search"), "organic_search");
    assert.equal(safeMapKey("$bad key"), "_bad_key");
    assert.equal(safeMapKey(undefined), "unknown");
  });
});
