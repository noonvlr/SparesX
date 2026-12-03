/** Browser-only first-party analytics queue (batched, non-blocking). */

import {
  classifyAttribution,
  parseUtm,
  referrerHostFromUrl,
  type Attribution,
} from "@/lib/fp-analytics/attribution";
import {
  ANALYTICS_ENDPOINT,
  BATCH_SIZE,
  ENGAGED_MS,
  FLUSH_MS,
  MAX_PAYLOAD,
  MAX_QUEUE,
  SESSION_IDLE_MS,
} from "@/lib/fp-analytics/config";
import type { ClientEventType } from "@/lib/fp-analytics/registry";
import { isExcludedPath } from "@/lib/fp-analytics/sanitize";

const STORAGE_KEY = "sparesx_fp_sess";
const ACTIVE_WINDOW_MS = 30_000;
const ACTIVITY_REPORT_MS = 60_000;
const MAX_TRIES = 2;

type Session = {
  id: string;
  startedAt: number;
  lastActivity: number;
  attribution: Attribution;
  engagedMs: number;
  engagedSent: boolean;
  reportedMs: number;
};

type WireEvent = {
  eventId: string;
  type: ClientEventType;
  ts: number;
  path?: string;
  entityId?: string;
  channel?: string;
  referrerHost?: string;
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  utmContent?: string;
  utmTerm?: string;
  meta?: Record<string, unknown>;
};

type Queued = { event: WireEvent; tries: number };

export type TrackOptions = {
  entityId?: string;
  path?: string;
  meta?: Record<string, unknown>;
  /** Drop repeats of the same key within the current session. */
  dedupe?: string;
};

let queue: Queued[] = [];
let session: Session | null = null;
let seenKeys = new Set<string>();
let flushTimer: number | undefined;
let clock: number | undefined;
let lastInputAt = 0;
let disabled = false;
let cleanup: (() => void) | null = null;

function uuid(): string {
  if (typeof crypto !== "undefined" && crypto.randomUUID) return crypto.randomUUID();
  return `e-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

function readAttribution(): Attribution {
  const attribution = classifyAttribution(
    referrerHostFromUrl(document.referrer),
    parseUtm(window.location.search),
    [window.location.hostname],
  );
  if (attribution.channel === "internal") return { ...attribution, channel: "direct" };
  return attribution;
}

function persist(): void {
  if (!session) return;
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(session));
  } catch {
    // storage can be blocked; session stays in memory
  }
}

function loadSession(): Session | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as Session;
    if (
      typeof s?.id !== "string" ||
      typeof s.lastActivity !== "number" ||
      typeof s.attribution?.channel !== "string"
    ) {
      return null;
    }
    return Date.now() - s.lastActivity > SESSION_IDLE_MS ? null : s;
  } catch {
    return null;
  }
}

function startSession(fromLoad: boolean): void {
  const now = Date.now();
  session = {
    id: uuid(),
    startedAt: now,
    lastActivity: now,
    attribution: fromLoad ? readAttribution() : { channel: "direct" },
    engagedMs: 0,
    engagedSent: false,
    reportedMs: 0,
  };
  seenKeys = new Set();
  persist();
  enqueue("session_start", {
    path: window.location.pathname,
    meta: { landingPath: window.location.pathname, isNewVisitor: false },
  });
}

function touch(): void {
  const now = Date.now();
  if (session && now - session.lastActivity > SESSION_IDLE_MS) startSession(false);
  if (session) session.lastActivity = now;
}

function enqueue(type: ClientEventType, opts: TrackOptions): void {
  if (!session) return;
  const a = session.attribution;
  const event: WireEvent = {
    eventId: uuid(),
    type,
    ts: Date.now(),
    path: opts.path,
    entityId: opts.entityId,
    channel: a.channel,
    referrerHost: a.referrerHost,
    utmSource: a.utmSource,
    utmMedium: a.utmMedium,
    utmCampaign: a.utmCampaign,
    utmContent: a.utmContent,
    utmTerm: a.utmTerm,
    meta: opts.meta,
  };
  queue.push({ event, tries: 0 });
  if (queue.length > MAX_QUEUE) queue.splice(0, queue.length - MAX_QUEUE);

  if (queue.length >= BATCH_SIZE) flushFpEvents();
  else scheduleFlush();
}

function scheduleFlush(): void {
  if (flushTimer !== undefined || typeof window === "undefined") return;
  flushTimer = window.setTimeout(() => {
    flushTimer = undefined;
    flushFpEvents();
  }, FLUSH_MS);
}

function takeBatch(): Queued[] {
  let n = Math.min(queue.length, BATCH_SIZE);
  while (n > 1 && JSON.stringify({ events: queue.slice(0, n).map((q) => q.event) }).length > MAX_PAYLOAD) {
    n -= 1;
  }
  const batch = queue.splice(0, n);
  if (JSON.stringify({ events: batch.map((q) => q.event) }).length > MAX_PAYLOAD) return [];
  return batch;
}

function requeue(batch: Queued[]): void {
  const retry = batch
    .map((q) => ({ ...q, tries: q.tries + 1 }))
    .filter((q) => q.tries < MAX_TRIES);
  if (!retry.length) return;
  queue = [...retry, ...queue].slice(-MAX_QUEUE);
  scheduleFlush();
}

function send(batch: Queued[], beacon: boolean): void {
  const body = JSON.stringify({ events: batch.map((q) => q.event) });

  if (beacon) {
    try {
      if (navigator.sendBeacon?.(ANALYTICS_ENDPOINT, new Blob([body], { type: "application/json" }))) {
        return;
      }
    } catch {
      // fall through to fetch
    }
  }

  void fetch(ANALYTICS_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
    keepalive: true,
    credentials: "same-origin",
  })
    .then(async (res) => {
      if (res.ok) {
        const json = (await res.json().catch(() => null)) as { disabled?: boolean } | null;
        if (json?.disabled) {
          disabled = true;
          queue = [];
        }
      } else if (res.status >= 500) {
        requeue(batch);
      }
    })
    .catch(() => requeue(batch));
}

/** Send queued events now. Use `beacon: true` when the page is going away. */
export function flushFpEvents(opts: { beacon?: boolean } = {}): void {
  if (typeof window === "undefined" || disabled) return;
  if (flushTimer !== undefined) {
    window.clearTimeout(flushTimer);
    flushTimer = undefined;
  }
  const rounds = opts.beacon ? 3 : 1;
  for (let i = 0; i < rounds && queue.length; i++) {
    const batch = takeBatch();
    if (batch.length) send(batch, !!opts.beacon);
  }
  if (queue.length) scheduleFlush();
}

export function trackFpEvent(type: ClientEventType, opts: TrackOptions = {}): void {
  if (typeof window === "undefined" || disabled) return;
  const path = opts.path ?? window.location.pathname;
  if (isExcludedPath(path)) return;
  // Child effects run before the provider's; start lazily so nothing is lost.
  if (!session) initFpTracker();
  if (!session) return;

  touch();
  if (opts.dedupe) {
    const key = `${type}:${opts.dedupe}`;
    if (seenKeys.has(key)) return;
    seenKeys.add(key);
  }
  enqueue(type, { ...opts, path });
}

export function isFpTrackerDisabled(): boolean {
  return disabled;
}

function reportActivity(force: boolean): void {
  if (!session?.engagedSent) return;
  const delta = session.engagedMs - session.reportedMs;
  if (delta < (force ? 5000 : ACTIVITY_REPORT_MS)) return;
  session.reportedMs = session.engagedMs;
  trackFpEvent("session_activity", { meta: { engagedMsDelta: delta } });
}

function onTick(): void {
  if (!session || Date.now() - lastInputAt > ACTIVE_WINDOW_MS) return;
  session.engagedMs += 1000;
  if (!session.engagedSent && session.engagedMs >= ENGAGED_MS) {
    session.engagedSent = true;
    session.reportedMs = session.engagedMs;
    trackFpEvent("engaged_session", { meta: { engagedMs: session.engagedMs } });
    return;
  }
  reportActivity(false);
}

function startClock(): void {
  if (clock !== undefined || document.visibilityState !== "visible") return;
  clock = window.setInterval(onTick, 1000);
}

function stopClock(): void {
  if (clock === undefined) return;
  window.clearInterval(clock);
  clock = undefined;
}

/** Start session, listeners, and engagement clock. Idempotent; returns cleanup. */
export function initFpTracker(): () => void {
  if (typeof window === "undefined") return () => {};
  if (cleanup) return cleanup;

  lastInputAt = Date.now();
  if (!session) {
    session = loadSession();
    if (session) session.lastActivity = Date.now();
    else startSession(true);
  }

  const onInput = () => {
    const now = Date.now();
    lastInputAt = now;
    if (session && now - session.lastActivity <= SESSION_IDLE_MS) session.lastActivity = now;
  };
  const onVisibility = () => {
    if (document.visibilityState === "hidden") {
      stopClock();
      reportActivity(true);
      persist();
      flushFpEvents({ beacon: true });
    } else {
      lastInputAt = Date.now();
      startClock();
    }
  };
  const onPageHide = () => {
    stopClock();
    reportActivity(true);
    persist();
    flushFpEvents({ beacon: true });
  };

  const inputEvents = ["pointerdown", "keydown", "scroll", "touchstart"] as const;
  for (const name of inputEvents) {
    window.addEventListener(name, onInput, { passive: true, capture: true });
  }
  document.addEventListener("visibilitychange", onVisibility);
  window.addEventListener("pagehide", onPageHide);
  startClock();

  cleanup = () => {
    for (const name of inputEvents) window.removeEventListener(name, onInput, true);
    document.removeEventListener("visibilitychange", onVisibility);
    window.removeEventListener("pagehide", onPageHide);
    stopClock();
    persist();
    flushFpEvents({ beacon: true });
    cleanup = null;
  };
  return cleanup;
}
