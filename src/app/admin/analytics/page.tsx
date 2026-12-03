"use client";

import { useEffect, useRef, useState } from "react";
import { AdminPage } from "@/components/layout";
import { AdminPageHeader } from "@/components/admin/AdminPageChrome";
import { cn } from "@/lib/ui/cn";
import {
  AcquisitionPanel,
  AudiencePanel,
  HealthPanel,
  OverviewPanel,
  ProductsPanel,
  RealtimePanel,
  SearchPanel,
} from "./_components/panels";
import { PRESETS, type PresetId } from "./_components/shared";

const TABS = [
  { id: "overview", label: "Overview", hint: "KPIs & trends" },
  { id: "audience", label: "Audience", hint: "Devices & geo" },
  { id: "acquisition", label: "Acquisition", hint: "Traffic sources" },
  { id: "products", label: "Products", hint: "Listing performance" },
  { id: "search", label: "Search", hint: "Demand signals" },
  { id: "realtime", label: "Real-time", hint: "Last 30 minutes" },
  { id: "quality", label: "Data quality", hint: "Pipeline health" },
] as const;
type TabId = (typeof TABS)[number]["id"];

const RANGE_FREE: ReadonlySet<TabId> = new Set(["realtime", "quality"]);

export default function AdminAnalyticsPage() {
  const [tab, setTab] = useState<TabId>("overview");
  const [preset, setPreset] = useState<PresetId>("7d");
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  useEffect(() => {
    tabRefs.current[tab]?.scrollIntoView({
      behavior: "smooth",
      inline: "center",
      block: "nearest",
    });
  }, [tab]);

  return (
    <AdminPage>
      <AdminPageHeader
        title="Analytics"
        description="Marketplace traffic and engagement from first-party events. Unique visitors are browsers, not people. Days use Asia/Kolkata (IST)."
      />

      {/* Sticky controls — date + sections stay reachable while scrolling */}
      <div className="sticky top-0 z-20 -mx-1 mb-5 space-y-3 border-b border-[var(--admin-border)] bg-[var(--admin-bg)]/95 px-1 pb-3 backdrop-blur-md supports-[backdrop-filter]:bg-[var(--admin-bg)]/80 sm:-mx-0 sm:px-0">
        {!RANGE_FREE.has(tab) ? (
          <div
            role="group"
            aria-label="Date range"
            className="inline-flex w-full max-w-full overflow-hidden rounded-full border border-[var(--admin-border)] bg-[var(--admin-card)] p-1 sm:w-auto"
          >
            {PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                aria-pressed={preset === p.id}
                onClick={() => setPreset(p.id)}
                className={cn(
                  "min-h-9 flex-1 rounded-full px-3 text-xs font-semibold transition-colors sm:flex-none sm:px-4 sm:text-[13px]",
                  preset === p.id
                    ? "bg-[var(--brand)] text-[var(--primary-foreground)] shadow-sm"
                    : "text-[var(--ink-secondary)] hover:text-[var(--ink)]",
                )}
              >
                <span className="sm:hidden">{p.short}</span>
                <span className="hidden sm:inline">{p.label}</span>
              </button>
            ))}
          </div>
        ) : (
          <p className="text-xs text-[var(--muted)]">
            {tab === "realtime"
              ? "Showing recently observed activity — not an exact live headcount."
              : "Pipeline status is independent of the date range."}
          </p>
        )}

        <nav aria-label="Analytics sections" className="relative">
          <div
            className="pointer-events-none absolute inset-y-0 left-0 z-10 w-6 bg-gradient-to-r from-[var(--admin-bg)] to-transparent sm:hidden"
            aria-hidden
          />
          <div
            className="pointer-events-none absolute inset-y-0 right-0 z-10 w-6 bg-gradient-to-l from-[var(--admin-bg)] to-transparent sm:hidden"
            aria-hidden
          />
          <div
            role="tablist"
            className="flex gap-1 overflow-x-auto pb-0.5 scrollbar-hide"
          >
            {TABS.map((t) => {
              const active = tab === t.id;
              return (
                <button
                  key={t.id}
                  ref={(el) => {
                    tabRefs.current[t.id] = el;
                  }}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  title={t.hint}
                  onClick={() => setTab(t.id)}
                  className={cn(
                    "shrink-0 rounded-[var(--admin-radius-sm)] px-3 py-2 text-sm font-medium transition-colors",
                    active
                      ? "bg-[var(--brand-soft)] text-[var(--brand-hover)]"
                      : "text-[var(--muted)] hover:bg-[var(--surface-3)] hover:text-[var(--ink)]",
                  )}
                >
                  {t.label}
                </button>
              );
            })}
          </div>
        </nav>
      </div>

      <div role="tabpanel" className="min-h-[20rem]">
        {tab === "overview" ? <OverviewPanel preset={preset} /> : null}
        {tab === "audience" ? <AudiencePanel preset={preset} /> : null}
        {tab === "acquisition" ? <AcquisitionPanel preset={preset} /> : null}
        {tab === "products" ? <ProductsPanel preset={preset} /> : null}
        {tab === "search" ? <SearchPanel preset={preset} /> : null}
        {tab === "realtime" ? <RealtimePanel active /> : null}
        {tab === "quality" ? <HealthPanel active /> : null}
      </div>
    </AdminPage>
  );
}
