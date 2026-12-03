"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AdminPage } from "@/components/layout";
import { AdminPageHeader } from "@/components/admin/AdminPageChrome";
import { Alert } from "@/components/ui/Alert";
import { Spinner } from "@/components/ui/Spinner";
import { buttonVariants } from "@/components/ui/button-variants";
import { cn } from "@/lib/ui/cn";
import { authFetch } from "@/lib/auth/clientAuth";
import { formatCtrDisplay } from "@/lib/ads/ctr";
import AdsSubnav from "./_components/AdsSubnav";

type OverviewData = {
  campaigns: {
    total: number;
    live: number;
    scheduled: number;
    paused: number;
    expired: number;
    draft: number;
    archived: number;
  };
  placements: { total: number; enabled: number };
  analytics: {
    impressions: number;
    clicks: number;
    ctr: number | null;
  };
};

export default function AdminAdsOverviewPage() {
  const [data, setData] = useState<OverviewData | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await authFetch("/api/admin/ads/overview");
        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(json.message || "Failed to load overview");
        }
        if (!cancelled) setData(json as OverviewData);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const c = data?.campaigns;
  const a = data?.analytics;
  const needsAction = (c?.draft ?? 0) + (c?.paused ?? 0) + (c?.expired ?? 0);

  return (
    <AdminPage>
      <AdminPageHeader
        title="Ads"
        description="Campaign status and shortcuts. Detailed CTR lives under Promo performance."
      />
      <AdsSubnav />

      {error ? (
        <Alert tone="danger" className="mb-4">
          {error}
        </Alert>
      ) : null}

      {loading ? (
        <div className="flex justify-center py-16">
          <Spinner />
        </div>
      ) : data ? (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Link
              href="/admin/ads/campaigns"
              className="rounded-[var(--admin-radius)] border border-[var(--admin-border)] bg-[var(--admin-card)] p-4 transition-colors hover:border-[var(--brand-muted)]"
            >
              <p className="text-[11px] font-medium uppercase tracking-wider text-[var(--muted)]">
                Live
              </p>
              <p className="mt-1.5 text-2xl font-semibold tabular-nums text-[var(--ink)]">
                {c!.live}
              </p>
              <p className="mt-1 text-xs text-[var(--muted)]">
                of {c!.total} campaigns
              </p>
            </Link>
            <Link
              href="/admin/ads/campaigns"
              className={cn(
                "rounded-[var(--admin-radius)] border bg-[var(--admin-card)] p-4 transition-colors hover:border-[var(--brand-muted)]",
                needsAction > 0
                  ? "border-[var(--warning)]/35 bg-[var(--warning-soft)]"
                  : "border-[var(--admin-border)]",
              )}
            >
              <p className="text-[11px] font-medium uppercase tracking-wider text-[var(--muted)]">
                Needs attention
              </p>
              <p className="mt-1.5 text-2xl font-semibold tabular-nums text-[var(--ink)]">
                {needsAction}
              </p>
              <p className="mt-1 text-xs text-[var(--muted)]">
                draft / paused / expired
              </p>
            </Link>
            <Link
              href="/admin/ads/placements"
              className="rounded-[var(--admin-radius)] border border-[var(--admin-border)] bg-[var(--admin-card)] p-4 transition-colors hover:border-[var(--brand-muted)]"
            >
              <p className="text-[11px] font-medium uppercase tracking-wider text-[var(--muted)]">
                Placements on
              </p>
              <p className="mt-1.5 text-2xl font-semibold tabular-nums text-[var(--ink)]">
                {data.placements.enabled}/{data.placements.total}
              </p>
            </Link>
            <Link
              href="/admin/ads/analytics"
              className="rounded-[var(--admin-radius)] border border-[var(--admin-border)] bg-[var(--admin-card)] p-4 transition-colors hover:border-[var(--brand-muted)]"
            >
              <p className="text-[11px] font-medium uppercase tracking-wider text-[var(--muted)]">
                Promo CTR
              </p>
              <p className="mt-1.5 text-2xl font-semibold tabular-nums text-[var(--ink)]">
                {formatCtrDisplay(a!.impressions, a!.clicks)}
              </p>
              <p className="mt-1 text-xs text-[var(--muted)]">
                {a!.impressions.toLocaleString("en-IN")} imp ·{" "}
                {a!.clicks.toLocaleString("en-IN")} clicks
              </p>
            </Link>
          </div>

          <div className="flex flex-wrap gap-2.5">
            <Link href="/admin/ads/campaigns" className={cn(buttonVariants())}>
              View campaigns
            </Link>
            <Link
              href="/admin/ads/campaigns/new"
              className={cn(buttonVariants({ variant: "secondary" }))}
            >
              New campaign
            </Link>
            <Link
              href="/admin/ads/placements"
              className={cn(buttonVariants({ variant: "outline" }))}
            >
              Manage placements
            </Link>
            <Link
              href="/admin/ads/analytics"
              className={cn(buttonVariants({ variant: "outline" }))}
            >
              Promo performance
            </Link>
          </div>
        </div>
      ) : null}
    </AdminPage>
  );
}
