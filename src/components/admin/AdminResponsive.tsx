"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/ui/cn";

/** Hide on small screens; show table layouts from md up. */
export function AdminDesktopOnly({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return <div className={cn("hidden md:block", className)}>{children}</div>;
}

/** Show card/list layouts only below md. */
export function AdminMobileOnly({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return <div className={cn("md:hidden", className)}>{children}</div>;
}

/** Standard mobile ops card list. */
export function AdminMobileCardList({
  children,
  className,
  empty,
}: {
  children: ReactNode;
  className?: string;
  empty?: string;
}) {
  if (!children || (Array.isArray(children) && children.length === 0)) {
    return (
      <p className="rounded-[var(--admin-radius)] border border-[var(--admin-border)] bg-[var(--admin-card)] px-4 py-8 text-center text-sm text-[var(--muted)]">
        {empty ?? "No items."}
      </p>
    );
  }
  return (
    <ul
      className={cn(
        "divide-y divide-[var(--divider)] overflow-visible rounded-[var(--admin-radius)] border border-[var(--admin-border)] bg-[var(--admin-card)]",
        className,
      )}
    >
      {children}
    </ul>
  );
}

export function AdminMobileCard({
  title,
  meta,
  badges,
  actions,
  children,
}: {
  title: ReactNode;
  meta?: ReactNode;
  badges?: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <li className="p-3.5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold text-[var(--ink)]">
            {title}
          </div>
          {meta ? (
            <div className="mt-0.5 text-xs text-[var(--muted)]">{meta}</div>
          ) : null}
          {badges ? <div className="mt-2 flex flex-wrap gap-1.5">{badges}</div> : null}
        </div>
      </div>
      {children ? <div className="mt-3">{children}</div> : null}
      {actions ? (
        <div className="mt-3 flex flex-wrap gap-2">{actions}</div>
      ) : null}
    </li>
  );
}
