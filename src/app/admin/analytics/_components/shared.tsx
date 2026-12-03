"use client";

import { useCallback, useEffect, useState } from "react";
import { Alert } from "@/components/ui/Alert";
import { Badge, Card, EmptyState } from "@/components/ui/Card";
import { Spinner } from "@/components/ui/Spinner";
import { authFetch } from "@/lib/auth/clientAuth";

export const PRESETS = [
  { id: "today", label: "Today" },
  { id: "7d", label: "7 days" },
  { id: "28d", label: "28 days" },
  { id: "30d", label: "30 days" },
] as const;
export type PresetId = (typeof PRESETS)[number]["id"];

export type RangeInfo = {
  preset: string;
  from: string;
  to: string;
  days: number;
  previous: { from: string; to: string };
};

export type Coverage = {
  liveDays: string[];
  missingDays: string[];
  rollupDays: number;
};

const nf = new Intl.NumberFormat("en-IN");
export const fmtNum = (n: number | null | undefined) =>
  typeof n === "number" && Number.isFinite(n) ? nf.format(n) : "—";

export const fmtRatio = (r: number | null | undefined) =>
  typeof r === "number" && Number.isFinite(r) ? `${(r * 100).toFixed(1)}%` : "—";

export function fmtDateTime(value: string | null | undefined): string {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** Fetch an admin analytics endpoint with loading/error state and cancellation. */
export function useAnalytics<T>(
  path: string,
  params: Record<string, string | number | undefined>,
  opts: { enabled?: boolean; refreshMs?: number } = {},
) {
  const { enabled = true, refreshMs } = opts;
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState("");
  const [nonce, setNonce] = useState(0);
  const key = JSON.stringify(params);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    const run = async (silent: boolean) => {
      if (!silent) {
        setLoading(true);
        setError("");
      }
      try {
        const qs = new URLSearchParams();
        for (const [k, v] of Object.entries(JSON.parse(key) as typeof params)) {
          if (v !== undefined && v !== "") qs.set(k, String(v));
        }
        const res = await authFetch(`${path}?${qs}`);
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.message || "Failed to load");
        if (!cancelled) {
          setData(json as T);
          setError("");
        }
      } catch (err) {
        if (!cancelled && !silent) {
          setError(err instanceof Error ? err.message : "Failed to load");
        }
      } finally {
        if (!cancelled && !silent) setLoading(false);
      }
    };
    void run(false);
    const timer = refreshMs ? setInterval(() => void run(true), refreshMs) : null;
    return () => {
      cancelled = true;
      if (timer) clearInterval(timer);
    };
  }, [path, key, enabled, refreshMs, nonce]);

  const reload = useCallback(() => setNonce((n) => n + 1), []);
  return { data, loading, error, reload };
}

/** Wraps a tab body with loading / error / empty states. */
export function DataState({
  loading,
  error,
  data,
  onRetry,
  children,
}: {
  loading: boolean;
  error: string;
  data: unknown;
  onRetry?: () => void;
  children: React.ReactNode;
}) {
  if (loading && !data) {
    return (
      <div className="flex justify-center py-16" aria-busy>
        <Spinner />
      </div>
    );
  }
  if (error) {
    return (
      <Alert tone="danger" className="flex items-center justify-between gap-3">
        <span>{error}</span>
        {onRetry ? (
          <button type="button" className="font-semibold underline" onClick={onRetry}>
            Retry
          </button>
        ) : null}
      </Alert>
    );
  }
  if (!data) {
    return <EmptyState title="No analytics" description="Could not load data." />;
  }
  return <>{children}</>;
}

export function ChangeBadge({ change }: { change: number | null }) {
  if (change === null) return <Badge tone="neutral">new</Badge>;
  if (change === 0) return <Badge tone="neutral">0%</Badge>;
  return (
    <Badge tone={change > 0 ? "success" : "danger"}>
      {change > 0 ? "▲" : "▼"} {Math.abs(change)}%
    </Badge>
  );
}

export function StatCard({
  label,
  value,
  change,
  hint,
}: {
  label: string;
  value: string;
  change?: number | null;
  hint?: string;
}) {
  return (
    <Card padding="md">
      <p className="text-xs uppercase tracking-wide text-[var(--muted)]">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums tracking-tight">{value}</p>
      <div className="mt-2 flex items-center gap-2 text-xs text-[var(--muted)]">
        {change !== undefined ? <ChangeBadge change={change} /> : null}
        {hint ? <span>{hint}</span> : null}
      </div>
    </Card>
  );
}

export function CoverageNote({ coverage }: { coverage: Coverage }) {
  const parts: string[] = [];
  if (coverage.liveDays.length) {
    parts.push(
      `${coverage.liveDays.length} recent day${coverage.liveDays.length === 1 ? "" : "s"} computed live from raw events`,
    );
  }
  if (coverage.missingDays.length) {
    parts.push(
      `${coverage.missingDays.length} day${coverage.missingDays.length === 1 ? "" : "s"} unavailable (not aggregated or outside raw retention)`,
    );
  }
  if (!parts.length) return null;
  return (
    <p className="mb-4 text-xs text-[var(--muted)]">
      {parts.join(" · ")}. Days are IST.
    </p>
  );
}

export function SectionCard({
  title,
  children,
  className,
}: {
  title: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <Card padding="md" className={className}>
      <h2 className="mb-3 text-sm font-semibold">{title}</h2>
      {children}
    </Card>
  );
}

export function Unavailable({ children }: { children?: React.ReactNode }) {
  return (
    <p className="py-4 text-sm text-[var(--muted)]">
      {children ?? "Unavailable — outside raw data retention."}
    </p>
  );
}
