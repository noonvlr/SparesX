"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Alert } from "@/components/ui/Alert";
import { Badge, EmptyState } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/Table";
import { authFetch } from "@/lib/auth/clientAuth";
import { cn } from "@/lib/ui/cn";
import { MiniBars, TrendBars } from "./charts";
import {
  ChangeBadge,
  Chip,
  ChipGroup,
  CoverageNote,
  DataState,
  DesktopOnlyTable,
  MobileMetricList,
  PanelToolbar,
  SectionCard,
  StatCard,
  Unavailable,
  fmtDateTime,
  fmtNum,
  fmtRatio,
  useAnalytics,
  type Coverage,
  type PresetId,
  type RangeInfo,
} from "./shared";

type Kv = { key: string; value: number };
type Props = { preset: PresetId };

/* ---------------------------------------------------------------- overview */

type OverviewData = {
  range: RangeInfo;
  kpis: Array<{
    key: string;
    label: string;
    value: number;
    previous: number;
    change: number | null;
    unit: "count" | "ratio";
    exact?: boolean;
  }>;
  series: Array<{
    day: string;
    source: "rollup" | "raw" | "none";
    uniqueVisitors: number;
    sessions: number;
    pageViews: number;
    productViews: number;
    impressions: number;
    contacts: number;
  }>;
  topChannels: Array<{ key: string; value: number; share: number | null }>;
  topProducts: Array<{
    productId: string;
    name: string | null;
    slug: string | null;
    views: number;
    impressions: number;
    contacts: number;
  }>;
  coverage: Coverage;
};

const TREND_METRICS = [
  { id: "uniqueVisitors", label: "Visitors" },
  { id: "sessions", label: "Sessions" },
  { id: "pageViews", label: "Page views" },
  { id: "productViews", label: "Product views" },
  { id: "contacts", label: "Contacts" },
] as const;

function ProductName({
  name,
  id,
  slug,
}: {
  name: string | null;
  id: string;
  slug?: string | null;
}) {
  if (!name) {
    return (
      <span className="text-[var(--muted)]" title={id}>
        Removed listing
      </span>
    );
  }
  return (
    <Link
      href={`/product/${slug || id}`}
      className="font-medium text-[var(--brand)] hover:underline"
      target="_blank"
    >
      {name}
    </Link>
  );
}

export function OverviewPanel({ preset }: Props) {
  const { data, loading, error, reload } = useAnalytics<OverviewData>(
    "/api/admin/analytics/overview",
    { preset },
  );
  const [metric, setMetric] = useState<(typeof TREND_METRICS)[number]["id"]>(
    "sessions",
  );
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState("");

  async function exportCsv() {
    if (!data) return;
    setExporting(true);
    setExportError("");
    try {
      const res = await authFetch(`/api/admin/analytics/export?preset=${preset}`);
      if (!res.ok) throw new Error("Export failed");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `sparesx-analytics-${data.range.from}_${data.range.to}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (e) {
      setExportError(e instanceof Error ? e.message : "Export failed");
    } finally {
      setExporting(false);
    }
  }

  return (
    <DataState loading={loading} error={error} data={data} onRetry={reload}>
      {data ? (
        <div className="space-y-5">
          <PanelToolbar
            range={data.range}
            actions={
              <Button
                size="sm"
                variant="outline"
                onClick={exportCsv}
                loading={exporting}
              >
                Export CSV
              </Button>
            }
          />
          {exportError ? (
            <Alert tone="danger">{exportError}</Alert>
          ) : null}
          <CoverageNote coverage={data.coverage} />

          <div className="grid grid-cols-2 gap-2.5 sm:gap-3 md:grid-cols-3 xl:grid-cols-4">
            {data.kpis.map((k, i) => (
              <StatCard
                key={k.key}
                label={k.label}
                value={k.unit === "ratio" ? fmtRatio(k.value) : fmtNum(k.value)}
                change={k.change}
                emphasize={i === 0}
                hint={
                  k.key === "uniqueVisitors" && k.exact === false
                    ? "Sum of daily uniques"
                    : `Prev ${k.unit === "ratio" ? fmtRatio(k.previous) : fmtNum(k.previous)}`
                }
              />
            ))}
          </div>

          <SectionCard
            title="Daily trend"
            description="Switch metrics without reloading the page."
            actions={
              <ChipGroup ariaLabel="Trend metric" className="max-w-full sm:max-w-md">
                {TREND_METRICS.map((m) => (
                  <Chip
                    key={m.id}
                    active={metric === m.id}
                    onClick={() => setMetric(m.id)}
                  >
                    {m.label}
                  </Chip>
                ))}
              </ChipGroup>
            }
          >
            <TrendBars
              ariaLabel={`Daily ${metric}`}
              points={data.series.map((d) => ({
                label: d.day,
                value: d[metric],
                unavailable: d.source === "none",
                live: d.source === "raw",
              }))}
            />
          </SectionCard>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <SectionCard title="Top channels" description="By sessions in this range">
              <MiniBars
                rows={data.topChannels.map((c) => ({
                  key: c.key.replace(/_/g, " "),
                  value: c.value,
                  hint: fmtRatio(c.share) ?? undefined,
                }))}
              />
            </SectionCard>
            <SectionCard title="Top products" description="By product views">
              {data.topProducts.length === 0 ? (
                <p className="py-6 text-center text-sm text-[var(--muted)]">
                  No product views yet.
                </p>
              ) : (
                <ul className="divide-y divide-[var(--divider)]">
                  {data.topProducts.map((p, idx) => (
                    <li
                      key={p.productId}
                      className="flex items-center gap-3 py-2.5 text-sm"
                    >
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--surface-3)] text-[11px] font-semibold tabular-nums text-[var(--muted)]">
                        {idx + 1}
                      </span>
                      <div className="min-w-0 flex-1 truncate">
                        <ProductName name={p.name} id={p.productId} slug={p.slug} />
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="tabular-nums font-medium text-[var(--ink)]">
                          {fmtNum(p.views)}
                        </p>
                        <p className="text-[11px] text-[var(--muted)]">
                          {fmtNum(p.contacts)} contacts
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </SectionCard>
          </div>
        </div>
      ) : null}
    </DataState>
  );
}

/* ---------------------------------------------------------------- audience */

type AudienceData = {
  range: RangeInfo;
  devices: Array<{ key: string; value: number; share: number | null }>;
  visitorType: {
    newSessions: number;
    returningSessions: number;
    sessions: number;
    newShare: number | null;
    available: boolean;
  };
  countries: Kv[] | null;
  browsers: Kv[] | null;
  operatingSystems: Kv[] | null;
  coverage: Coverage;
};

export function AudiencePanel({ preset }: Props) {
  const { data, loading, error, reload } = useAnalytics<AudienceData>(
    "/api/admin/analytics/audience",
    { preset },
  );
  return (
    <DataState loading={loading} error={error} data={data} onRetry={reload}>
      {data ? (
        <div className="space-y-5">
          <PanelToolbar range={data.range} />
          <CoverageNote coverage={data.coverage} />
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3 sm:gap-3">
            <StatCard
              label="New-visitor sessions"
              value={
                data.visitorType.available
                  ? fmtNum(data.visitorType.newSessions)
                  : "—"
              }
              emphasize
              hint={
                data.visitorType.available
                  ? `${fmtRatio(data.visitorType.newShare)} of sessions`
                  : undefined
              }
            />
            <StatCard
              label="Returning sessions"
              value={
                data.visitorType.available
                  ? fmtNum(data.visitorType.returningSessions)
                  : "—"
              }
            />
            <StatCard
              label="Total sessions"
              value={
                data.visitorType.available
                  ? fmtNum(data.visitorType.sessions)
                  : "—"
              }
            />
          </div>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <SectionCard title="Devices">
              <MiniBars
                rows={data.devices.map((d) => ({
                  key: d.key,
                  value: d.value,
                  hint: fmtRatio(d.share) ?? undefined,
                }))}
              />
            </SectionCard>
            <SectionCard title="Countries">
              {data.countries ? (
                <MiniBars rows={data.countries} />
              ) : (
                <Unavailable />
              )}
            </SectionCard>
            <SectionCard title="Browsers">
              {data.browsers ? <MiniBars rows={data.browsers} /> : <Unavailable />}
            </SectionCard>
            <SectionCard title="Operating systems">
              {data.operatingSystems ? (
                <MiniBars rows={data.operatingSystems} />
              ) : (
                <Unavailable />
              )}
            </SectionCard>
          </div>
        </div>
      ) : null}
    </DataState>
  );
}

/* ------------------------------------------------------------- acquisition */

type AcquisitionData = {
  range: RangeInfo;
  totalSessions: number;
  channels: Array<{
    key: string;
    sessions: number;
    share: number | null;
    previous: number;
    change: number | null;
  }>;
  referrers: Kv[] | null;
  utmSources: Kv[] | null;
  utmCampaigns: Kv[] | null;
  coverage: Coverage;
};

export function AcquisitionPanel({ preset }: Props) {
  const { data, loading, error, reload } = useAnalytics<AcquisitionData>(
    "/api/admin/analytics/acquisition",
    { preset },
  );
  return (
    <DataState loading={loading} error={error} data={data} onRetry={reload}>
      {data ? (
        <div className="space-y-5">
          <PanelToolbar range={data.range} />
          <CoverageNote coverage={data.coverage} />
          {data.channels.length === 0 ? (
            <EmptyState
              title="No acquisition data"
              description="No sessions with a channel were recorded in this range."
            />
          ) : (
            <>
              <MobileMetricList
                empty="No channels."
                rows={data.channels.map((c) => ({
                  id: c.key,
                  title: c.key.replace(/_/g, " "),
                  metrics: [
                    { label: "Sessions", value: fmtNum(c.sessions) },
                    { label: "Share", value: fmtRatio(c.share) },
                    { label: "Previous", value: fmtNum(c.previous) },
                    {
                      label: "Change",
                      value:
                        c.change === null
                          ? "New"
                          : `${c.change > 0 ? "+" : ""}${c.change}%`,
                    },
                  ],
                }))}
              />
              <DesktopOnlyTable>
                <div className="overflow-x-auto rounded-[var(--admin-radius)] border border-[var(--admin-border)]">
                  <Table>
                    <THead>
                      <TR>
                        <TH>Channel</TH>
                        <TH>Sessions</TH>
                        <TH>Share</TH>
                        <TH>Previous</TH>
                        <TH>Change</TH>
                      </TR>
                    </THead>
                    <TBody>
                      {data.channels.map((c) => (
                        <TR key={c.key}>
                          <TD className="font-medium capitalize">
                            {c.key.replace(/_/g, " ")}
                          </TD>
                          <TD className="tabular-nums">{fmtNum(c.sessions)}</TD>
                          <TD className="tabular-nums">{fmtRatio(c.share)}</TD>
                          <TD className="tabular-nums">{fmtNum(c.previous)}</TD>
                          <TD>
                            <ChangeBadge change={c.change} />
                          </TD>
                        </TR>
                      ))}
                    </TBody>
                  </Table>
                </div>
              </DesktopOnlyTable>
            </>
          )}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <SectionCard title="Top referrers">
              {data.referrers ? (
                <MiniBars rows={data.referrers} empty="No referrers." />
              ) : (
                <Unavailable />
              )}
            </SectionCard>
            <SectionCard title="UTM sources">
              {data.utmSources ? (
                <MiniBars rows={data.utmSources} empty="No UTM sources." />
              ) : (
                <Unavailable />
              )}
            </SectionCard>
            <SectionCard title="UTM campaigns">
              {data.utmCampaigns ? (
                <MiniBars rows={data.utmCampaigns} empty="No UTM campaigns." />
              ) : (
                <Unavailable />
              )}
            </SectionCard>
          </div>
        </div>
      ) : null}
    </DataState>
  );
}

/* ---------------------------------------------------------------- products */

type ProductsData = {
  range: RangeInfo;
  sort: string;
  order: "asc" | "desc";
  page: number;
  pages: number;
  total: number;
  items: Array<{
    productId: string;
    name: string | null;
    slug: string | null;
    impressions: number;
    views: number;
    uniqueViewers: number;
    contacts: number;
    favourites: number;
    ctr: number | null;
    contactRate: number | null;
  }>;
  coverage: Coverage;
};

const PRODUCT_COLS: Array<{ key: string; label: string }> = [
  { key: "impressions", label: "Impressions" },
  { key: "views", label: "Views" },
  { key: "uniqueViewers", label: "Viewers" },
  { key: "contacts", label: "Contacts" },
  { key: "favourites", label: "Favs" },
  { key: "ctr", label: "View rate" },
  { key: "contactRate", label: "Contact rate" },
];

export function ProductsPanel({ preset }: Props) {
  const [sort, setSort] = useState("views");
  const [order, setOrder] = useState<"asc" | "desc">("desc");
  const [page, setPage] = useState(1);
  useEffect(() => {
    setPage(1);
  }, [preset]);
  const { data, loading, error, reload } = useAnalytics<ProductsData>(
    "/api/admin/analytics/products",
    { preset, sort, order, page, limit: 20 },
  );

  function toggleSort(key: string) {
    setPage(1);
    if (sort === key) setOrder((o) => (o === "desc" ? "asc" : "desc"));
    else {
      setSort(key);
      setOrder("desc");
    }
  }

  return (
    <DataState loading={loading} error={error} data={data} onRetry={reload}>
      {data ? (
        <div className="space-y-5">
          <PanelToolbar range={data.range} />
          <CoverageNote coverage={data.coverage} />

          <div className="md:hidden">
            <p className="mb-2 text-xs text-[var(--muted)]">Sort by</p>
            <ChipGroup ariaLabel="Sort products">
              {PRODUCT_COLS.slice(0, 5).map((c) => (
                <Chip
                  key={c.key}
                  active={sort === c.key}
                  onClick={() => toggleSort(c.key)}
                >
                  {c.label}
                  {sort === c.key ? (order === "desc" ? " ↓" : " ↑") : ""}
                </Chip>
              ))}
            </ChipGroup>
          </div>

          {data.items.length === 0 ? (
            <EmptyState
              title="No product activity"
              description="No product impressions or views in this range."
            />
          ) : (
            <>
              <MobileMetricList
                rows={data.items.map((p) => ({
                  id: p.productId,
                  title: (
                    <ProductName name={p.name} id={p.productId} slug={p.slug} />
                  ),
                  metrics: [
                    { label: "Views", value: fmtNum(p.views) },
                    { label: "Impressions", value: fmtNum(p.impressions) },
                    { label: "Contacts", value: fmtNum(p.contacts) },
                    { label: "View rate", value: fmtRatio(p.ctr) },
                    { label: "Contact rate", value: fmtRatio(p.contactRate) },
                    { label: "Favourites", value: fmtNum(p.favourites) },
                  ],
                }))}
              />

              <DesktopOnlyTable>
                <div className="overflow-x-auto rounded-[var(--admin-radius)] border border-[var(--admin-border)]">
                  <Table>
                    <THead>
                      <TR>
                        <TH>Product</TH>
                        {PRODUCT_COLS.map((c) => (
                          <TH
                            key={c.key}
                            aria-sort={
                              sort === c.key
                                ? order === "desc"
                                  ? "descending"
                                  : "ascending"
                                : "none"
                            }
                          >
                            <button
                              type="button"
                              className={cn(
                                "inline-flex items-center gap-1 uppercase tracking-wide",
                                sort === c.key
                                  ? "text-[var(--brand)]"
                                  : "hover:text-[var(--ink)]",
                              )}
                              onClick={() => toggleSort(c.key)}
                            >
                              {c.label}
                              {sort === c.key
                                ? order === "desc"
                                  ? "↓"
                                  : "↑"
                                : null}
                            </button>
                          </TH>
                        ))}
                      </TR>
                    </THead>
                    <TBody>
                      {data.items.map((p) => (
                        <TR key={p.productId}>
                          <TD className="max-w-[16rem] truncate">
                            <ProductName
                              name={p.name}
                              id={p.productId}
                              slug={p.slug}
                            />
                          </TD>
                          <TD className="tabular-nums">{fmtNum(p.impressions)}</TD>
                          <TD className="tabular-nums">{fmtNum(p.views)}</TD>
                          <TD className="tabular-nums">
                            {fmtNum(p.uniqueViewers)}
                          </TD>
                          <TD className="tabular-nums">{fmtNum(p.contacts)}</TD>
                          <TD className="tabular-nums">{fmtNum(p.favourites)}</TD>
                          <TD className="tabular-nums">{fmtRatio(p.ctr)}</TD>
                          <TD className="tabular-nums">
                            {fmtRatio(p.contactRate)}
                          </TD>
                        </TR>
                      ))}
                    </TBody>
                  </Table>
                </div>
              </DesktopOnlyTable>

              <div className="flex flex-col gap-3 rounded-[var(--admin-radius)] border border-[var(--admin-border)] bg-[var(--admin-card)] px-3.5 py-3 sm:flex-row sm:items-center sm:justify-between">
                <span className="text-sm text-[var(--muted)]">
                  {fmtNum(data.total)} products · page {data.page} of{" "}
                  {data.pages}
                </span>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    className="flex-1 sm:flex-none"
                    disabled={data.page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    Previous
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="flex-1 sm:flex-none"
                    disabled={data.page >= data.pages}
                    onClick={() => setPage((p) => p + 1)}
                  >
                    Next
                  </Button>
                </div>
              </div>
              <p className="text-xs text-[var(--muted)]">
                Viewers are summed per day (not de-duplicated across days).
              </p>
            </>
          )}
        </div>
      ) : null}
    </DataState>
  );
}

/* ------------------------------------------------------------------ search */

type SearchData = {
  range: RangeInfo;
  totals: {
    searches: number;
    zeroResultSearches: number;
    zeroRate: number | null;
    searchesChange: number | null;
    previousSearches: number;
  };
  topQueries: Array<{
    query: string;
    searches: number;
    uniqueSearchers: number;
    zeroResults: number;
    zeroRate: number | null;
  }>;
  zeroResultQueries: Array<{
    query: string;
    searches: number;
    zeroResults: number;
    zeroRate: number | null;
  }>;
  coverage: Coverage;
};

export function SearchPanel({ preset }: Props) {
  const { data, loading, error, reload } = useAnalytics<SearchData>(
    "/api/admin/analytics/search",
    { preset },
  );
  return (
    <DataState loading={loading} error={error} data={data} onRetry={reload}>
      {data ? (
        <div className="space-y-5">
          <PanelToolbar range={data.range} />
          <CoverageNote coverage={data.coverage} />
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3 sm:gap-3">
            <StatCard
              label="Searches"
              value={fmtNum(data.totals.searches)}
              change={data.totals.searchesChange}
              emphasize
              hint={`Prev ${fmtNum(data.totals.previousSearches)}`}
            />
            <StatCard
              label="Zero-result searches"
              value={fmtNum(data.totals.zeroResultSearches)}
            />
            <StatCard
              label="Zero-result rate"
              value={fmtRatio(data.totals.zeroRate)}
            />
          </div>
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <SectionCard
              title="Top queries"
              description="Committed searches only — not keystrokes."
            >
              {data.topQueries.length === 0 ? (
                <EmptyState
                  title="No searches"
                  description="No committed searches in this range."
                />
              ) : (
                <>
                  <MobileMetricList
                    rows={data.topQueries.map((q) => ({
                      id: q.query,
                      title: q.query,
                      metrics: [
                        { label: "Searches", value: fmtNum(q.searches) },
                        {
                          label: "Searchers",
                          value: fmtNum(q.uniqueSearchers),
                        },
                        { label: "Zero rate", value: fmtRatio(q.zeroRate) },
                      ],
                    }))}
                  />
                  <DesktopOnlyTable>
                    <div className="overflow-x-auto">
                      <Table>
                        <THead>
                          <TR>
                            <TH>Query</TH>
                            <TH>Searches</TH>
                            <TH>Searchers</TH>
                            <TH>Zero rate</TH>
                          </TR>
                        </THead>
                        <TBody>
                          {data.topQueries.map((q) => (
                            <TR key={q.query}>
                              <TD
                                className="max-w-[14rem] truncate font-medium"
                                title={q.query}
                              >
                                {q.query}
                              </TD>
                              <TD className="tabular-nums">
                                {fmtNum(q.searches)}
                              </TD>
                              <TD className="tabular-nums">
                                {fmtNum(q.uniqueSearchers)}
                              </TD>
                              <TD className="tabular-nums">
                                {fmtRatio(q.zeroRate)}
                              </TD>
                            </TR>
                          ))}
                        </TBody>
                      </Table>
                    </div>
                  </DesktopOnlyTable>
                </>
              )}
            </SectionCard>
            <SectionCard
              title="Zero-result queries"
              description="Supply gaps — demand with no listings."
            >
              {data.zeroResultQueries.length === 0 ? (
                <EmptyState
                  title="No zero-result searches"
                  description="Every search returned results."
                />
              ) : (
                <>
                  <MobileMetricList
                    rows={data.zeroResultQueries.map((q) => ({
                      id: q.query,
                      title: q.query,
                      metrics: [
                        {
                          label: "Zero results",
                          value: fmtNum(q.zeroResults),
                        },
                        { label: "Searches", value: fmtNum(q.searches) },
                      ],
                    }))}
                  />
                  <DesktopOnlyTable>
                    <div className="overflow-x-auto">
                      <Table>
                        <THead>
                          <TR>
                            <TH>Query</TH>
                            <TH>Zero results</TH>
                            <TH>Searches</TH>
                          </TR>
                        </THead>
                        <TBody>
                          {data.zeroResultQueries.map((q) => (
                            <TR key={q.query}>
                              <TD
                                className="max-w-[14rem] truncate font-medium"
                                title={q.query}
                              >
                                {q.query}
                              </TD>
                              <TD className="tabular-nums">
                                {fmtNum(q.zeroResults)}
                              </TD>
                              <TD className="tabular-nums">
                                {fmtNum(q.searches)}
                              </TD>
                            </TR>
                          ))}
                        </TBody>
                      </Table>
                    </div>
                  </DesktopOnlyTable>
                </>
              )}
            </SectionCard>
          </div>
        </div>
      ) : null}
    </DataState>
  );
}

/* ---------------------------------------------------------------- realtime */

type RealtimeData = {
  windowMinutes: number;
  generatedAt: string;
  truncated: boolean;
  events: number;
  activeVisitors: number;
  visitors30m: number;
  perMinute: Array<{ minute: string; events: number }>;
  topPages: Array<{ path: string; views: number }>;
  topProducts: Array<{ productId: string; name: string | null; views: number }>;
  devices: Kv[];
  channels: Kv[];
};

export function RealtimePanel({ active }: { active: boolean }) {
  const { data, loading, error, reload } = useAnalytics<RealtimeData>(
    "/api/admin/analytics/realtime",
    {},
    { enabled: active, refreshMs: 30_000 },
  );
  return (
    <DataState loading={loading} error={error} data={data} onRetry={reload}>
      {data ? (
        <div className="space-y-5">
          <PanelToolbar
            actions={
              <Button size="sm" variant="outline" onClick={reload}>
                Refresh
              </Button>
            }
          >
            <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--muted)]">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--success-soft)] px-2 py-0.5 font-medium text-[var(--success)]">
                <span className="relative flex h-1.5 w-1.5">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[var(--success)] opacity-60" />
                  <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-[var(--success)]" />
                </span>
                Live
              </span>
              <span>
                Last {data.windowMinutes} min · updated{" "}
                {fmtDateTime(data.generatedAt)} · auto every 30s
              </span>
            </div>
          </PanelToolbar>
          {data.truncated ? (
            <Alert tone="warning">
              Event volume exceeded the real-time sampling cap; figures are
              approximate.
            </Alert>
          ) : null}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3 sm:gap-3">
            <StatCard
              label="Active now (5 min)"
              value={fmtNum(data.activeVisitors)}
              emphasize
            />
            <StatCard
              label="Visitors (30 min)"
              value={fmtNum(data.visitors30m)}
            />
            <StatCard label="Events (30 min)" value={fmtNum(data.events)} />
          </div>
          <SectionCard title="Events per minute">
            <TrendBars
              ariaLabel="Events per minute"
              height={148}
              legend={false}
              points={data.perMinute.map((m) => {
                const t = new Date(m.minute).toLocaleTimeString("en-IN", {
                  timeZone: "Asia/Kolkata",
                  hour: "2-digit",
                  minute: "2-digit",
                });
                return { label: t, tick: t, value: m.events };
              })}
            />
          </SectionCard>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <SectionCard title="Top pages">
              <MiniBars
                rows={data.topPages.map((p) => ({
                  key: p.path,
                  value: p.views,
                }))}
                empty="No page views."
              />
            </SectionCard>
            <SectionCard title="Top products">
              <MiniBars
                rows={data.topProducts.map((p) => ({
                  key: p.name ?? "Removed listing",
                  value: p.views,
                }))}
                empty="No product views."
              />
            </SectionCard>
            <SectionCard title="Devices">
              <MiniBars rows={data.devices} />
            </SectionCard>
            <SectionCard title="New sessions by channel">
              <MiniBars
                rows={data.channels.map((c) => ({
                  ...c,
                  key: c.key.replace(/_/g, " "),
                }))}
              />
            </SectionCard>
          </div>
        </div>
      ) : null}
    </DataState>
  );
}

/* ------------------------------------------------------------ data quality */

type HealthData = {
  status: "ok" | "warning";
  warnings: string[];
  ingestion: {
    enabled: boolean;
    accepted24h: number;
    byType24h: Array<{ type: string; count: number }>;
    newestEventAt: string | null;
    oldestEventAt: string | null;
    note: string;
  };
  aggregation: {
    exists: boolean;
    lastRunAt: string | null;
    lastSuccessAt: string | null;
    lastError: string | null;
    cursorAt: string | null;
    runningUntil: string | null;
    stats: Record<string, number>;
    stale: boolean;
    dailyDocs: number;
    latestDay: string | null;
  };
  retention: {
    rawTtlDays: number;
    schemaVersion: number;
    batchSize: number;
    maxBatchEvents: number;
    dailyRollups: string;
  };
};

function KeyValues({ rows }: { rows: Array<[string, React.ReactNode]> }) {
  return (
    <dl className="space-y-2.5 text-sm">
      {rows.map(([k, v]) => (
        <div
          key={k}
          className="flex items-baseline justify-between gap-4 border-b border-[var(--divider)] pb-2 last:border-0 last:pb-0"
        >
          <dt className="text-[var(--muted)]">{k}</dt>
          <dd className="text-right font-medium tabular-nums text-[var(--ink)]">
            {v}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function HealthPanel({ active }: { active: boolean }) {
  const { data, loading, error, reload } = useAnalytics<HealthData>(
    "/api/admin/analytics/health",
    {},
    { enabled: active },
  );
  return (
    <DataState loading={loading} error={error} data={data} onRetry={reload}>
      {data ? (
        <div className="space-y-5">
          <PanelToolbar
            actions={
              <Button size="sm" variant="outline" onClick={reload}>
                Refresh
              </Button>
            }
          />
          {data.status === "ok" ? (
            <Alert tone="success">Analytics pipeline looks healthy.</Alert>
          ) : (
            <Alert tone="warning" title="Needs attention">
              <ul className="mt-1 list-disc space-y-0.5 pl-4 text-sm">
                {data.warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </Alert>
          )}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <SectionCard title="Ingestion">
              <KeyValues
                rows={[
                  [
                    "Status",
                    <Badge
                      key="s"
                      tone={data.ingestion.enabled ? "success" : "danger"}
                    >
                      {data.ingestion.enabled ? "Enabled" : "Disabled"}
                    </Badge>,
                  ],
                  ["Accepted (24h)", fmtNum(data.ingestion.accepted24h)],
                  ["Newest event", fmtDateTime(data.ingestion.newestEventAt)],
                  ["Oldest raw event", fmtDateTime(data.ingestion.oldestEventAt)],
                ]}
              />
              <p className="mt-3 text-xs leading-relaxed text-[var(--muted)]">
                {data.ingestion.note}
              </p>
            </SectionCard>
            <SectionCard title="Aggregation">
              <KeyValues
                rows={[
                  ["Last success", fmtDateTime(data.aggregation.lastSuccessAt)],
                  ["Last run", fmtDateTime(data.aggregation.lastRunAt)],
                  ["Cursor", fmtDateTime(data.aggregation.cursorAt)],
                  ["Latest rollup day", data.aggregation.latestDay ?? "—"],
                  ["Rollup days stored", fmtNum(data.aggregation.dailyDocs)],
                  ["Runs", fmtNum(data.aggregation.stats.runs ?? 0)],
                  ["Failed runs", fmtNum(data.aggregation.stats.failedRuns ?? 0)],
                ]}
              />
            </SectionCard>
            <SectionCard title="Retention & config">
              <KeyValues
                rows={[
                  ["Raw events kept", `${data.retention.rawTtlDays} days`],
                  ["Daily rollups", data.retention.dailyRollups],
                  ["Schema version", data.retention.schemaVersion],
                  ["Client batch size", data.retention.batchSize],
                  ["Max batch (server)", data.retention.maxBatchEvents],
                ]}
              />
            </SectionCard>
          </div>
          <SectionCard title="Events accepted by type (24h)">
            <MiniBars
              rows={data.ingestion.byType24h.map((t) => ({
                key: t.type,
                value: t.count,
              }))}
              empty="No events in the last 24 hours."
            />
          </SectionCard>
        </div>
      ) : null}
    </DataState>
  );
}
