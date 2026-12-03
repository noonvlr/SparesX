"use client";

import { useState } from "react";
import { AdminPage } from "@/components/layout";
import { AdminPageHeader } from "@/components/admin/AdminPageChrome";
import { Button } from "@/components/ui/Button";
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
  { id: "overview", label: "Overview" },
  { id: "audience", label: "Audience" },
  { id: "acquisition", label: "Acquisition" },
  { id: "products", label: "Products" },
  { id: "search", label: "Search" },
  { id: "realtime", label: "Real-time" },
  { id: "quality", label: "Data Quality" },
] as const;
type TabId = (typeof TABS)[number]["id"];

/** Tabs whose data does not depend on the date range. */
const RANGE_FREE: ReadonlySet<TabId> = new Set(["realtime", "quality"]);

export default function AdminAnalyticsPage() {
  const [tab, setTab] = useState<TabId>("overview");
  const [preset, setPreset] = useState<PresetId>("7d");

  return (
    <AdminPage>
      <AdminPageHeader
        title="Analytics"
        description="First-party marketplace traffic and engagement. Days are IST; visitors are browsers, not people."
      />

      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <nav aria-label="Analytics sections" className="-mx-1 overflow-x-auto scrollbar-hide">
          <div
            role="tablist"
            className="flex min-w-max gap-1 border-b border-[var(--border)] px-1 pb-px"
          >
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                onClick={() => setTab(t.id)}
                className={cn(
                  "-mb-px shrink-0 border-b-2 px-3 py-2.5 text-sm font-medium transition-colors",
                  tab === t.id
                    ? "border-[var(--brand)] text-[var(--brand)]"
                    : "border-transparent text-[var(--muted)] hover:text-[var(--ink)]",
                )}
              >
                {t.label}
              </button>
            ))}
          </div>
        </nav>

        {RANGE_FREE.has(tab) ? null : (
          <div className="flex shrink-0 flex-wrap gap-1.5" role="group" aria-label="Date range">
            {PRESETS.map((p) => (
              <Button
                key={p.id}
                size="sm"
                variant={preset === p.id ? "primary" : "outline"}
                aria-pressed={preset === p.id}
                onClick={() => setPreset(p.id)}
              >
                {p.label}
              </Button>
            ))}
          </div>
        )}
      </div>

      {tab === "overview" ? <OverviewPanel preset={preset} /> : null}
      {tab === "audience" ? <AudiencePanel preset={preset} /> : null}
      {tab === "acquisition" ? <AcquisitionPanel preset={preset} /> : null}
      {tab === "products" ? <ProductsPanel preset={preset} /> : null}
      {tab === "search" ? <SearchPanel preset={preset} /> : null}
      {tab === "realtime" ? <RealtimePanel active /> : null}
      {tab === "quality" ? <HealthPanel active /> : null}
    </AdminPage>
  );
}
