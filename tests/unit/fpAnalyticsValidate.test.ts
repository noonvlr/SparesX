import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { validateIncomingEvent } from "@/lib/fp-analytics/validate";
import { CLIENT_EVENTS, SERVER_EVENTS, SERVER_ONLY_EVENTS } from "@/lib/fp-analytics/registry";

const NOW = Date.parse("2026-12-03T12:00:00.000Z");
const base = { eventId: "evt-12345678", ts: NOW };

describe("fp-analytics validateIncomingEvent", () => {
  it("accepts a page_view and normalizes the path", () => {
    const res = validateIncomingEvent(
      { ...base, type: "page_view", path: "/products/?search=x#top", meta: { hasSearch: true, junk: "x" } },
      { now: NOW },
    );
    assert.equal(res.ok, true);
    if (!res.ok) return;
    assert.equal(res.event.path, "/products");
    assert.deepEqual(res.event.meta, { hasSearch: true });
    assert.equal(res.event.schemaVersion, 1);
  });

  it("rejects unknown and server-only types from the client", () => {
    assert.equal(validateIncomingEvent({ ...base, type: "nope" }, { now: NOW }).ok, false);
    assert.ok(SERVER_ONLY_EVENTS.has("registration_completed"));
    assert.equal(CLIENT_EVENTS.has("registration_completed"), false);
    const res = validateIncomingEvent(
      { ...base, type: "registration_completed" },
      { origin: "client", now: NOW },
    );
    assert.deepEqual(res, { ok: false, reason: "unknown_type" });
    assert.equal(SERVER_EVENTS.has("registration_completed"), true);
    assert.equal(
      validateIncomingEvent({ ...base, type: "registration_completed" }, { origin: "server", now: NOW }).ok,
      true,
    );
  });

  it("rejects bad ids, excluded paths and missing entity ids", () => {
    assert.equal(validateIncomingEvent({ type: "page_view", eventId: "x" }, { now: NOW }).ok, false);
    assert.deepEqual(
      validateIncomingEvent({ ...base, type: "page_view", path: "/admin/users" }, { now: NOW }),
      { ok: false, reason: "excluded_path" },
    );
    assert.deepEqual(
      validateIncomingEvent({ ...base, type: "product_view" }, { now: NOW }),
      { ok: false, reason: "missing_entity_id" },
    );
    assert.equal(
      validateIncomingEvent({ ...base, type: "product_view", entityId: "abc123" }, { now: NOW }).ok,
      true,
    );
  });

  it("clamps ts to ±24h of server time", () => {
    const future = validateIncomingEvent(
      { ...base, type: "page_view", ts: NOW + 10 * 24 * 3600 * 1000 },
      { now: NOW },
    );
    const past = validateIncomingEvent({ ...base, type: "page_view", ts: 0 }, { now: NOW });
    assert.ok(future.ok && past.ok);
    if (!future.ok || !past.ok) return;
    assert.equal(future.event.ts.getTime(), NOW + 24 * 3600 * 1000);
    assert.equal(past.event.ts.getTime(), NOW - 24 * 3600 * 1000);
  });

  it("redacts search meta and derives channel from attribution", () => {
    const res = validateIncomingEvent(
      {
        ...base,
        type: "search_performed",
        meta: { q: "iphone 11 screen a@b.com 98765 43210", resultCount: 4 },
        referrerHost: "www.google.com",
        utmSource: "Google",
        userId: "attacker",
      },
      { now: NOW },
    );
    assert.ok(res.ok);
    if (!res.ok) return;
    assert.deepEqual(res.event.meta, { q: "iphone 11 screen", resultCount: 4 });
    assert.equal(res.event.channel, "organic_search");
    assert.equal(res.event.utmSource, "google");
    assert.equal("userId" in res.event, false);
  });
});
