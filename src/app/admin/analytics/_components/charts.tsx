"use client";

import { cn } from "@/lib/ui/cn";
import { fmtNum } from "./shared";

export type BarPoint = {
  label: string;
  /** Axis tick text; defaults to `label` without the year (MM-DD). */
  tick?: string;
  value: number;
  /** Dim bars: data not available for this point. */
  unavailable?: boolean;
  /** Mark live (raw-computed) points. */
  live?: boolean;
};

/** SVG-only daily bar trend (no chart libraries). */
export function TrendBars({
  points,
  ariaLabel,
  height = 200,
  legend = true,
}: {
  points: BarPoint[];
  ariaLabel: string;
  height?: number;
  legend?: boolean;
}) {
  if (!points.length) {
    return (
      <div className="flex h-40 items-center justify-center rounded-[var(--admin-radius-sm)] bg-[var(--surface-2)] text-sm text-[var(--muted)]">
        No daily data in this range.
      </div>
    );
  }
  const width = 640;
  const padX = 10;
  const padTop = 12;
  const padBottom = 28;
  const innerH = height - padTop - padBottom;
  const innerW = width - padX * 2;
  const max = Math.max(1, ...points.map((p) => p.value));
  const slot = innerW / points.length;
  const barW = Math.max(3, Math.min(26, slot * 0.65));
  const labelEvery = Math.max(1, Math.ceil(points.length / 7));

  return (
    <div className="w-full">
      <div className="overflow-x-auto [-webkit-overflow-scrolling:touch]">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-auto w-full min-w-[280px] sm:min-w-0"
          role="img"
          aria-label={ariaLabel}
        >
          {[0.25, 0.5, 0.75, 1].map((t) => {
            const y = padTop + innerH * (1 - t);
            return (
              <line
                key={t}
                x1={padX}
                y1={y}
                x2={width - padX}
                y2={y}
                stroke="var(--divider)"
                strokeDasharray={t === 1 ? undefined : "3 4"}
              />
            );
          })}
          {points.map((p, i) => {
            const h = p.unavailable
              ? 0
              : Math.max(p.value > 0 ? 3 : 0, (p.value / max) * innerH);
            const x = padX + i * slot + (slot - barW) / 2;
            return (
              <g key={`${p.label}-${i}`}>
                <title>
                  {p.unavailable
                    ? `${p.label}: unavailable`
                    : `${p.label}: ${fmtNum(p.value)}${p.live ? " (live)" : ""}`}
                </title>
                {p.unavailable ? (
                  <rect
                    x={x}
                    y={padTop + innerH - 4}
                    width={barW}
                    height={4}
                    rx={1.5}
                    fill="none"
                    stroke="var(--border-strong)"
                    strokeDasharray="2 2"
                  />
                ) : (
                  <rect
                    x={x}
                    y={padTop + innerH - h}
                    width={barW}
                    height={h}
                    rx={3}
                    fill={p.live ? "var(--info)" : "var(--brand)"}
                    opacity={p.live ? 0.8 : 1}
                  />
                )}
                {i % labelEvery === 0 ? (
                  <text
                    x={x + barW / 2}
                    y={height - 8}
                    textAnchor="middle"
                    className="fill-[var(--muted)]"
                    style={{ fontSize: 10 }}
                  >
                    {p.tick ?? p.label.slice(5)}
                  </text>
                ) : null}
              </g>
            );
          })}
        </svg>
      </div>
      {legend ? (
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-[var(--muted)]">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-3 rounded-sm bg-[var(--brand)]" />
            Daily rollup
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-3 rounded-sm bg-[var(--info)] opacity-80" />
            Live from raw events
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-0.5 w-3 border-t border-dashed border-[var(--border-strong)]" />
            Unavailable
          </span>
        </div>
      ) : null}
    </div>
  );
}

/** CSS-only horizontal bars for ranked breakdowns. */
export function MiniBars({
  rows,
  format = fmtNum,
  empty = "No data for this range.",
  className,
}: {
  rows: Array<{ key: string; value: number; hint?: string }>;
  format?: (n: number) => string;
  empty?: string;
  className?: string;
}) {
  if (!rows.length) {
    return (
      <p className="rounded-[var(--admin-radius-sm)] bg-[var(--surface-2)] px-3 py-6 text-center text-sm text-[var(--muted)]">
        {empty}
      </p>
    );
  }
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className={cn("space-y-3", className)}>
      {rows.map((r) => (
        <li key={r.key}>
          <div className="mb-1.5 flex items-baseline justify-between gap-3 text-sm">
            <span
              className="min-w-0 truncate font-medium capitalize text-[var(--ink)]"
              title={r.key}
            >
              {r.key}
            </span>
            <span className="shrink-0 tabular-nums text-[var(--ink-secondary)]">
              {format(r.value)}
              {r.hint ? (
                <span className="ml-1.5 text-xs text-[var(--muted)]">{r.hint}</span>
              ) : null}
            </span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-[var(--surface-3)]">
            <div
              className="h-full rounded-full bg-[var(--brand)] transition-[width] duration-300"
              style={{ width: `${Math.max(3, (r.value / max) * 100)}%` }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}
