"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Alert } from "@/components/ui/Alert";
import { Badge, EmptyState } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { AdminSkeleton } from "@/components/admin/AdminPageChrome";
import { authFetch } from "@/lib/auth/clientAuth";
import { cn } from "@/lib/ui/cn";

export const PRESETS = [
  { id: "today", label: "Today", short: "Today" },
  { id: "7d", label: "7 days", short: "7d" },
  { id: "28d", label: "28 days", short: "28d" },
  { id: "30d", label: "30 days", short: "30d" },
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

export function fmtRangeLabel(from: string, to: string): string {
  if (from === to) return from;
  return `${from} → ${to}`;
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
  children: ReactNode;
}) {
  if (loading && !data) {
    return (
      <div className="space-y-4" aria-busy="true" aria-live="polite">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="h-[5.5rem] animate-pulse rounded-[var(--admin-radius)] border border-[var(--admin-border)] bg-[var(--skeleton)]"
            />
          ))}
        </div>
        <div className="h-52 animate-pulse rounded-[var(--admin-radius)] border border-[var(--admin-border)] bg-[var(--skeleton)]" />
        <AdminSkeleton rows={3} />
      </div>
    );
  }
  if (error) {
    return (
      <Alert tone="danger" title="Couldn’t load analytics">
        <div className="mt-2 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm">{error}</p>
          {onRetry ? (
            <Button size="sm" variant="outline" onClick={onRetry} className="shrink-0 self-start">
              Retry
            </Button>
          ) : null}
        </div>
      </Alert>
    );
  }
  if (!data) {
    return (
      <EmptyState
        title="No analytics yet"
        description="Browse the marketplace to generate events, then run the aggregation cron."
      />
    );
  }
  return <>{children}</>;
}

export function ChangeBadge({ change }: { change: number | null }) {
  if (change === null) {
    return (
      <span className="inline-flex items-center rounded-md bg-[var(--surface-3)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--muted)]">
        New
      </span>
    );
  }
  if (change === 0) {
    return (
      <span className="inline-flex items-center rounded-md bg-[var(--surface-3)] px-1.5 py-0.5 text-[11px] font-medium tabular-nums text-[var(--muted)]">
        0%
      </span>
    );
  }
  const up = change > 0;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[11px] font-semibold tabular-nums",
        up
          ? "bg-[var(--success-soft)] text-[var(--success)]"
          : "bg-[var(--danger-soft)] text-[var(--danger)]",
      )}
    >
      <span aria-hidden>{up ? "↑" : "↓"}</span>
      {Math.abs(change)}%
    </span>
  );
}

export function StatCard({
  label,
  value,
  change,
  hint,
  emphasize,
}: {
  label: string;
  value: string;
  change?: number | null;
  hint?: string;
  emphasize?: boolean;
}) {
  return (
    <div
      className={cn(
        "rounded-[var(--admin-radius)] border border-[var(--admin-border)] bg-[var(--admin-card)] p-3.5 sm:p-4",
        emphasize && "border-[var(--brand-muted)] bg-[var(--brand-soft)]/40",
      )}
    >
      <p className="text-[11px] font-medium uppercase tracking-wider text-[var(--muted)]">
        {label}
      </p>
      <p className="mt-1.5 text-[1.5rem] font-semibold tabular-nums tracking-tight text-[var(--ink)] leading-none sm:text-[1.75rem]">
        {value}
      </p>
      {(change !== undefined || hint) && (
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-xs text-[var(--muted)]">
          {change !== undefined ? <ChangeBadge change={change} /> : null}
          {hint ? <span className="leading-snug">{hint}</span> : null}
        </div>
      )}
    </div>
  );
}

export function CoverageNote({ coverage }: { coverage: Coverage }) {
  const parts: string[] = [];
  if (coverage.liveDays.length) {
    parts.push(
      `${coverage.liveDays.length} day${coverage.liveDays.length === 1 ? "" : "s"} live from raw events`,
    );
  }
  if (coverage.missingDays.length) {
    parts.push(
      `${coverage.missingDays.length} day${coverage.missingDays.length === 1 ? "" : "s"} unavailable`,
    );
  }
  if (!parts.length) return null;
  return (
    <div className="mb-4 rounded-[var(--admin-radius-sm)] border border-[var(--admin-border)] bg-[var(--surface-2)] px-3 py-2 text-xs leading-relaxed text-[var(--muted)]">
      {parts.join(" · ")}. Reporting days use Asia/Kolkata (IST).
    </div>
  );
}

export function PanelToolbar({
  range,
  actions,
  children,
}: {
  range?: RangeInfo;
  actions?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="mb-4 flex flex-col gap-2 sm:mb-5 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        {range ? (
          <p className="text-xs text-[var(--muted)]">
            <span className="font-medium text-[var(--ink-secondary)]">
              {fmtRangeLabel(range.from, range.to)}
            </span>
            <span className="mx-1.5 text-[var(--divider)]">·</span>
            vs {fmtRangeLabel(range.previous.from, range.previous.to)}
            <span className="ml-1 text-[var(--muted)]">(IST)</span>
          </p>
        ) : null}
        {children}
      </div>
      {actions ? (
        <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>
      ) : null}
    </div>
  );
}

export function SectionCard({
  title,
  description,
  children,
  className,
  actions,
}: {
  title: string;
  description?: string;
  children: ReactNode;
  className?: string;
  actions?: ReactNode;
}) {
  return (
    <section
      className={cn(
        "rounded-[var(--admin-radius)] border border-[var(--admin-border)] bg-[var(--admin-card)] p-4 sm:p-5",
        className,
      )}
    >
      <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-[var(--ink)]">{title}</h2>
          {description ? (
            <p className="mt-0.5 text-xs text-[var(--muted)]">{description}</p>
          ) : null}
        </div>
        {actions}
      </div>
      {children}
    </section>
  );
}

export function Unavailable({ children }: { children?: ReactNode }) {
  return (
    <p className="rounded-[var(--admin-radius-sm)] bg-[var(--surface-2)] px-3 py-6 text-center text-sm text-[var(--muted)]">
      {children ?? "Unavailable — outside raw data retention."}
    </p>
  );
}

/** Horizontal chip group for metric / sort toggles. */
export function ChipGroup({
  ariaLabel,
  children,
  className,
}: {
  ariaLabel: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={cn(
        "-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 scrollbar-hide",
        className,
      )}
    >
      {children}
    </div>
  );
}

export function Chip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "shrink-0 rounded-full px-3 py-1.5 text-xs font-medium transition-colors",
        active
          ? "bg-[var(--brand)] text-[var(--primary-foreground)]"
          : "bg-[var(--surface-3)] text-[var(--ink-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--ink)]",
      )}
    >
      {children}
    </button>
  );
}

/** Mobile-friendly metric rows that replace wide tables on small screens. */
export function MobileMetricList({
  rows,
  empty,
}: {
  rows: Array<{
    id: string;
    title: ReactNode;
    subtitle?: string;
    metrics: Array<{ label: string; value: string }>;
  }>;
  empty?: string;
}) {
  if (!rows.length) {
    return <p className="py-6 text-center text-sm text-[var(--muted)]">{empty ?? "No data."}</p>;
  }
  return (
    <ul className="divide-y divide-[var(--divider)] rounded-[var(--admin-radius)] border border-[var(--admin-border)] bg-[var(--admin-card)] md:hidden">
      {rows.map((row) => (
        <li key={row.id} className="p-3.5">
          <div className="min-w-0">
            <div className="truncate text-sm font-medium text-[var(--ink)]">{row.title}</div>
            {row.subtitle ? (
              <p className="mt-0.5 text-xs text-[var(--muted)]">{row.subtitle}</p>
            ) : null}
          </div>
          <dl className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
            {row.metrics.map((m) => (
              <div
                key={m.label}
                className="rounded-[var(--admin-radius-sm)] bg-[var(--surface-2)] px-2.5 py-2"
              >
                <dt className="text-[10px] font-medium uppercase tracking-wide text-[var(--muted)]">
                  {m.label}
                </dt>
                <dd className="mt-0.5 text-sm font-semibold tabular-nums text-[var(--ink)]">
                  {m.value}
                </dd>
              </div>
            ))}
          </dl>
        </li>
      ))}
    </ul>
  );
}

export function DesktopOnlyTable({ children }: { children: ReactNode }) {
  return <div className="hidden md:block">{children}</div>;
}
