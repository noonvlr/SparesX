"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import RequestForm from "./RequestForm";
import RequestsTabs from "./RequestsTabs";
import MyRequestsPanel from "./MyRequestsPanel";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Card, Badge, EmptyState, Skeleton, Avatar } from "@/components/ui/Card";
import { Modal } from "@/components/ui/Modal";
import { authFetch, getCachedUserId, isLoggedInClient } from "@/lib/auth/clientAuth";
import { openChatUi } from "@/components/chat/openChat";
import { showToast } from "@/components/ToastHost";

interface PartRequest {
  _id: string;
  name: string;
  email?: string;
  phone?: string;
  category: string;
  deviceCategory?: string;
  brand?: string;
  deviceModel?: string;
  description: string;
  status: string;
  createdAt: string;
  expireAfterDays?: number;
  expiresAt?: string | null;
  hasContact?: boolean;
  /** Present for signed-in viewers — opens in-app chat with the requester. */
  requesterId?: string;
  canMessage?: boolean;
}

function expiresInLabel(expiresAt?: string | null): string | null {
  if (!expiresAt) return null;
  const ms = new Date(expiresAt).getTime() - Date.now();
  if (ms <= 0) return "Expiring soon";
  const days = Math.ceil(ms / 86_400_000);
  if (days <= 1) return "Expires today";
  return `Expires in ${days}d`;
}

type RequestsTab = "browse" | "submit" | "mine";

function tabFromSearchParams(searchParams: URLSearchParams): RequestsTab {
  const t = searchParams.get("tab");
  if (t === "submit") return "submit";
  if (t === "mine") return "mine";
  return "browse";
}

/** Card headline: brand + model + part type so the need is obvious at a glance. */
function requestHeadline(request: {
  category: string;
  brand?: string;
  deviceModel?: string;
}): string {
  const brand = String(request.brand || "").trim();
  const model = String(request.deviceModel || "").trim();
  const category = String(request.category || "").trim() || "Part";
  const device = [brand, model].filter(Boolean).join(" ");
  if (device) return `${device} — ${category}`;
  return category;
}

function highlightText(text: string, query: string) {
  if (!query.trim()) return text;
  const tokens = query
    .trim()
    .split(/[\s,]+/)
    .filter((t) => t.length >= 2);
  if (!tokens.length) return text;

  const pattern = new RegExp(
    `(${tokens.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`,
    "gi",
  );
  const parts = text.split(pattern);
  return parts.map((part, i) => {
    // Avoid RegExp.test with /g (lastIndex) — use a fresh match check
    const isMatch = tokens.some(
      (t) => t.toLowerCase() === part.toLowerCase(),
    );
    return isMatch ? (
      <mark
        key={i}
        className="bg-[var(--warning-soft)] text-[var(--warning)] rounded px-0.5"
      >
        {part}
      </mark>
    ) : (
      <span key={i}>{part}</span>
    );
  });
}

export default function RequestsBoard({
  initialRequests = [],
  initialTotal = 0,
  initialCategoryFacets = [],
}: {
  initialRequests?: PartRequest[];
  initialTotal?: number;
  initialCategoryFacets?: { name: string; count: number }[];
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialTab = tabFromSearchParams(searchParams);
  const initialQuery =
    searchParams.get("q") ||
    searchParams.get("search") ||
    searchParams.get("brand") ||
    "";
  const focusId = searchParams.get("focus") || "";
  const initialCategory = searchParams.get("category") || "";

  const [tab, setTab] = useState<RequestsTab>(initialTab);
  const [requests, setRequests] = useState<PartRequest[]>(initialRequests);
  const [total, setTotal] = useState(initialTotal);
  const [categoryFacets, setCategoryFacets] = useState(initialCategoryFacets);
  const [categoryFilter, setCategoryFilter] = useState(initialCategory);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [searchInput, setSearchInput] = useState(initialQuery);
  const [search, setSearch] = useState(initialQuery.trim());
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [authPromptId, setAuthPromptId] = useState<string | null>(null);
  const [contactRequest, setContactRequest] = useState<PartRequest | null>(
    null,
  );
  const [waLoading, setWaLoading] = useState(false);
  const [waUrl, setWaUrl] = useState<string | null>(null);
  const [waReason, setWaReason] = useState<string | null>(null);

  // Keep local tab + deep-link query in sync with the URL (Back/Forward).
  // Do not overwrite searchInput while the user is mid-typing a newer query.
  useEffect(() => {
    setTab(tabFromSearchParams(searchParams));
    const nextQuery =
      searchParams.get("q") ||
      searchParams.get("search") ||
      searchParams.get("brand") ||
      "";
    const trimmed = nextQuery.trim();
    setSearch((prev) => {
      if (prev === trimmed) return prev;
      setSearchInput(nextQuery);
      return trimmed;
    });
    const nextCategory = searchParams.get("category") || "";
    setCategoryFilter((prev) => (prev === nextCategory ? prev : nextCategory));
  }, [searchParams]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  // Keep browse search + category in the URL so Back restores them
  useEffect(() => {
    if (tab !== "browse") return;
    const params = new URLSearchParams(searchParams.toString());
    params.delete("search");
    params.delete("brand");
    if (search) params.set("q", search);
    else params.delete("q");
    if (categoryFilter) params.set("category", categoryFilter);
    else params.delete("category");
    // Preserve tab=browse only when explicitly set; default browse needs no tab
    if (params.get("tab") === "browse") params.delete("tab");

    const next = params.toString();
    const current = searchParams.toString();
    if (next !== current) {
      router.replace(next ? `/requests?${next}` : "/requests", {
        scroll: false,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search, categoryFilter, tab]);

  useEffect(() => {
    if (!focusId || loading || tab !== "browse") return;
    const el = document.getElementById(`request-${focusId}`);
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [focusId, loading, tab, requests]);

  const loadRequests = async (
    query = search,
    category = categoryFilter,
    silent = false,
  ) => {
    if (!silent) setLoading(true);
    setIsAuthenticated(isLoggedInClient());
    const params = new URLSearchParams({
      status: "open",
      limit: "50",
      page: String(page),
    });
    if (query) params.set("search", query);
    if (category) params.set("category", category);

    try {
      const res = await authFetch(`/api/requests?${params.toString()}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setLoadError(data.message || "Could not refresh requests");
        return;
      }
      let nextRequests: PartRequest[] = data.requests || [];
      if (
        focusId &&
        page === 1 &&
        !nextRequests.some((item) => item._id === focusId)
      ) {
        try {
          const focusRes = await authFetch(
            `/api/requests/${encodeURIComponent(focusId)}`,
          );
          if (focusRes.ok) {
            const focusData = await focusRes.json();
            const focused = focusData.request || focusData;
            if (focused?._id && focused.status === "open") {
              nextRequests = [focused, ...nextRequests];
            }
          }
        } catch {
          // keep the current page
        }
      }
      setRequests(nextRequests);
      setTotal(data.total || 0);
      setPages(Math.max(1, data.pages || 1));
      if (Array.isArray(data.categoryFacets)) {
        setCategoryFacets(data.categoryFacets);
      }
      setIsAuthenticated(!!data.isAuthenticated || isLoggedInClient());
      setLoadError("");
    } catch {
      setLoadError("Could not refresh requests");
    } finally {
      setLoading(false);
    }
  };

  // The server already rendered the anonymous board, so the first pass refreshes
  // silently (it only adds contact details for signed-in viewers).
  const isFirstLoad = useRef(true);
  useEffect(() => {
    if (tab !== "browse") return;
    const silent = isFirstLoad.current && !search && !categoryFilter && page === 1;
    isFirstLoad.current = false;
    loadRequests(search, categoryFilter, silent);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search, categoryFilter, tab, page]);

  const selectCategoryChip = (name: string) => {
    const next = categoryFilter.toLowerCase() === name.toLowerCase() ? "" : name;
    setCategoryFilter(next);
    setPage(1);
  };

  const openRequestContact = async (request: PartRequest) => {
    if (!isAuthenticated) {
      setAuthPromptId(request._id);
      return;
    }

    const peerId = request.requesterId?.trim();
    if (!peerId) {
      showToast(
        "This requester isn’t available for contact yet. Ask them to post while logged in.",
        "error",
      );
      return;
    }

    const me = getCachedUserId();
    if (me && String(me) === String(peerId)) {
      showToast("This is your own request.", "error");
      return;
    }

    setContactRequest(request);
    setWaUrl(null);
    setWaReason(null);
    setWaLoading(true);
    try {
      const res = await authFetch(
        `/api/whatsapp-connect?sellerId=${encodeURIComponent(peerId)}&requestId=${encodeURIComponent(request._id)}`,
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setWaReason(data.message || "Could not load WhatsApp");
        return;
      }
      if (data.unlocked && data.whatsappUrl) {
        setWaUrl(String(data.whatsappUrl));
        setWaReason(null);
      } else {
        setWaUrl(null);
        setWaReason(
          data.reason || "WhatsApp is not available for this requester",
        );
      }
    } catch {
      setWaReason("Could not load WhatsApp options");
    } finally {
      setWaLoading(false);
    }
  };

  const openRequestChat = () => {
    const peerId = contactRequest?.requesterId?.trim();
    if (!peerId) return;
    setContactRequest(null);
    openChatUi({ peerId });
  };

  const openRequestWhatsApp = () => {
    if (!waUrl) return;
    window.open(waUrl, "_blank", "noopener,noreferrer");
  };

  const emptyMessage = useMemo(() => {
    if (search || categoryFilter) {
      const bits = [categoryFilter, search].filter(Boolean).join(" · ");
      return `No open requests match “${bits}”. Try another filter.`;
    }
    return "No open requests right now. Be the first to submit one.";
  }, [search, categoryFilter]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 animate-in fade-in duration-300">
        <RequestsTabs active={tab} />
        {tab === "browse" && (
          <p className="text-sm text-[var(--muted)] animate-in fade-in">
            {loading ? "Searching…" : `${total} open request${total === 1 ? "" : "s"}`}
          </p>
        )}
      </div>

      {tab === "submit" ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 animate-in fade-in slide-in-from-right-2 duration-300">
          <div className="lg:col-span-2">
            <div className="mb-4 sm:mb-6">
              <h2 className="text-xl sm:text-2xl font-bold text-[var(--ink)] mb-1">
                Submit a part request
              </h2>
              <p className="text-sm text-[var(--muted)]">
                Same guided flow as listing a product — pick device, brand, model, then part.
              </p>
            </div>
            <RequestForm
              onSubmitted={() => {
                setTab("browse");
                router.replace("/requests");
                setCategoryFilter("");
                setSearchInput("");
                setSearch("");
                loadRequests("", "", false);
              }}
            />
          </div>
          <Card
            padding="lg"
            className="space-y-4 h-fit animate-in fade-in slide-in-from-bottom-2 duration-500"
          >
            <h2 className="text-lg font-semibold text-[var(--ink)]">What happens next?</h2>
            <ul className="space-y-3 text-sm text-[var(--muted)]">
              <li className="flex gap-2">
                <span className="text-[var(--brand)] font-bold">1.</span>
                Your request is shared with matching sellers.
              </li>
              <li className="flex gap-2">
                <span className="text-[var(--brand)] font-bold">2.</span>
                Sellers contact you with availability and pricing.
              </li>
              <li className="flex gap-2">
                <span className="text-[var(--brand)] font-bold">3.</span>
                Compare offers and proceed with the best match.
              </li>
            </ul>
            <div className="rounded-[var(--radius)] bg-[var(--brand-soft)] text-[var(--brand-hover)] px-4 py-3 text-sm">
              Tip: mention condition, urgency, and city in the description. Set
              “Expire after” so stale requests clear automatically.
            </div>
          </Card>
        </div>
      ) : tab === "mine" ? (
        <MyRequestsPanel />
      ) : (
        <div className="space-y-6 animate-in fade-in slide-in-from-left-2 duration-300">
          {/* Marketplace-style search hero */}
          <div className="relative overflow-hidden rounded-[var(--radius-xl)] bg-gradient-to-br from-[var(--ink)] via-[var(--brand-hover)] to-[var(--brand)] text-[var(--ink-inverse)] p-5 sm:p-8 shadow-[var(--shadow-lg)]">
            <div className="absolute -right-10 -top-10 w-40 h-40 rounded-full bg-[var(--ink-inverse)]/10 blur-2xl" />
            <div className="absolute -left-8 bottom-0 w-32 h-32 rounded-full bg-[var(--info)]/20 blur-2xl" />
            <div className="relative">
              <h2 className="text-2xl sm:text-3xl font-bold mb-2">
                Open requests
              </h2>
              <p className="text-[var(--ink-inverse)]/90 text-sm sm:text-base mb-5 max-w-2xl">
                Each card is a part someone asked for. Search or filter by part
                type, then contact them if you can supply it.
              </p>
              <div className="flex flex-col sm:flex-row gap-3">
                <div className="relative flex-1">
                  <svg
                    className="w-5 h-5 absolute left-4 top-1/2 -translate-y-1/2 text-[var(--muted)] z-10"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
                    />
                  </svg>
                  <Input
                    type="search"
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    placeholder="Try “Samsung screen”, “battery”, “iPhone 13”…"
                    className="pl-12 rounded-[var(--radius-lg)] border-0 shadow-[var(--shadow-md)] h-auto py-3.5"
                  />
                </div>
                {searchInput && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setSearchInput("");
                      setSearch("");
                    }}
                    className="rounded-[var(--radius-lg)] border-[var(--ink-inverse)]/20 bg-[var(--ink-inverse)]/10 text-[var(--ink-inverse)] hover:bg-[var(--ink-inverse)]/20"
                  >
                    Clear search
                  </Button>
                )}
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setCategoryFilter("")}
                  className={`px-3 py-1.5 rounded-full text-xs font-medium border transition ${
                    !categoryFilter
                      ? "bg-[var(--ink-inverse)] text-[var(--ink)] border-[var(--ink-inverse)]"
                      : "bg-[var(--ink-inverse)]/10 hover:bg-[var(--ink-inverse)]/20 border-[var(--ink-inverse)]/15"
                  }`}
                >
                  All parts
                </button>
                {(categoryFacets.length > 0
                  ? categoryFacets
                  : [
                      { name: "Display", count: 0 },
                      { name: "Battery", count: 0 },
                      { name: "Camera", count: 0 },
                      { name: "Charging Port", count: 0 },
                    ]
                ).map((chip) => {
                  const active =
                    categoryFilter.toLowerCase() === chip.name.toLowerCase();
                  return (
                    <button
                      key={chip.name}
                      type="button"
                      onClick={() => selectCategoryChip(chip.name)}
                      className={`px-3 py-1.5 rounded-full text-xs font-medium border transition ${
                        active
                          ? "bg-[var(--ink-inverse)] text-[var(--ink)] border-[var(--ink-inverse)]"
                          : "bg-[var(--ink-inverse)]/10 hover:bg-[var(--ink-inverse)]/20 border-[var(--ink-inverse)]/15"
                      }`}
                    >
                      {chip.name}
                      {chip.count > 0 ? (
                        <span className="ml-1 opacity-70">({chip.count})</span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
              {categoryFilter ? (
                <p className="mt-3 text-xs text-[var(--ink-inverse)]/80">
                  Filtering by part:{" "}
                  <span className="font-semibold">{categoryFilter}</span>
                  {" · "}
                  <button
                    type="button"
                    className="underline underline-offset-2"
                    onClick={() => setCategoryFilter("")}
                  >
                    Clear filter
                  </button>
                </p>
              ) : null}
            </div>
          </div>

          <div className="flex items-center justify-between gap-3">
            <p className="text-sm text-[var(--muted)]">
              {loading
                ? "Refreshing feed…"
                : `${total} open request${total === 1 ? "" : "s"}`}
            </p>
            <Button
              type="button"
              variant="link"
              onClick={() => router.replace("/requests?tab=submit")}
              className="text-sm font-semibold"
            >
              + Post a request
            </Button>
          </div>

          {loadError ? (
            <Card className="mb-3 border-[var(--danger)]/30">
              <p className="text-sm text-[var(--danger)]">{loadError}</p>
              <Button
                type="button"
                size="sm"
                className="mt-3"
                onClick={() => void loadRequests(search, categoryFilter)}
              >
                Retry
              </Button>
            </Card>
          ) : null}

          {loading ? (
            <div className="space-y-3">
              {[1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-36 rounded-[var(--radius-lg)]" />
              ))}
            </div>
          ) : requests.length === 0 ? (
            <Card className="border-dashed rounded-[var(--radius-xl)]">
              <EmptyState
                title={emptyMessage}
                action={
                  <Button
                    type="button"
                    onClick={() => router.replace("/requests?tab=submit")}
                  >
                    Submit a request
                  </Button>
                }
              />
            </Card>
          ) : (
            <div className="space-y-3">
              {requests.map((request, index) => {
                const ageMs = Date.now() - new Date(request.createdAt).getTime();
                const hours = Math.max(1, Math.round(ageMs / 36e5));
                const ageLabel =
                  hours < 24 ? `${hours}h ago` : `${Math.round(hours / 24)}d ago`;
                const expireLabel = expiresInLabel(request.expiresAt);
                const isFocused = Boolean(focusId && request._id === focusId);

                return (
                  <Card
                    id={`request-${request._id}`}
                    key={request._id}
                    hover
                    className={
                      isFocused
                        ? "group relative rounded-[var(--radius-lg)] overflow-hidden ring-2 ring-[var(--brand)] border-[var(--brand)]"
                        : "group relative rounded-[var(--radius-lg)] overflow-hidden"
                    }
                    style={{ animationDelay: `${Math.min(index, 8) * 40}ms` }}
                  >
                    <div className="absolute left-0 top-0 bottom-0 w-1 bg-gradient-to-b from-[var(--brand)] to-[var(--brand-hover)] opacity-0 group-hover:opacity-100 transition" />
                    <div className="p-4 sm:p-5 flex flex-col sm:flex-row gap-4">
                      <div className="flex gap-3 flex-1 min-w-0">
                        <Avatar name={request.name} size="md" className="flex-shrink-0" />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2 mb-1">
                            <h3 className="font-bold text-[var(--ink)] text-base sm:text-lg">
                              {highlightText(requestHeadline(request), search)}
                            </h3>
                            <Badge tone="success">Open</Badge>
                          </div>
                          <div className="flex flex-wrap gap-1.5 mb-2">
                            {request.deviceCategory && (
                              <Badge tone="neutral" className="capitalize rounded-md">
                                {request.deviceCategory}
                              </Badge>
                            )}
                            {!request.brand && request.deviceModel ? (
                              <Badge tone="info" className="rounded-md">
                                {highlightText(request.deviceModel, search)}
                              </Badge>
                            ) : null}
                            <Badge tone="warning" className="rounded-md">
                              {ageLabel}
                            </Badge>
                            {expireLabel ? (
                              <Badge tone="neutral" className="rounded-md">
                                {expireLabel}
                              </Badge>
                            ) : null}
                          </div>
                          <p className="text-sm text-[var(--muted)] leading-relaxed line-clamp-2 sm:line-clamp-3">
                            {highlightText(request.description, search)}
                          </p>
                          <p className="mt-2 text-xs text-[var(--muted)]">
                            Requested by{" "}
                            <span className="font-medium text-[var(--ink-secondary)]">
                              {request.name}
                            </span>
                          </p>
                        </div>
                      </div>

                      <div className="flex sm:flex-col items-stretch justify-end gap-2 sm:w-44 flex-shrink-0">
                        <Button
                          type="button"
                          onClick={() => void openRequestContact(request)}
                        >
                          I have this part
                        </Button>
                      </div>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
          {pages > 1 ? (
            <div className="mt-4 flex items-center justify-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={page <= 1 || loading}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Previous
              </Button>
              <span className="text-sm text-[var(--muted)]">
                Page {page} of {pages}
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={page >= pages || loading}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </Button>
            </div>
          ) : null}
        </div>
      )}

      <Modal
        open={!!contactRequest}
        onClose={() => setContactRequest(null)}
        title="Contact requester"
      >
        {contactRequest ? (
          <div className="space-y-3">
            <p className="text-sm text-[var(--muted)] line-clamp-2 -mt-1">
              {requestHeadline(contactRequest)}
            </p>
            <Button
              type="button"
              disabled={waLoading || !waUrl}
              onClick={openRequestWhatsApp}
              className="w-full !bg-[#25D366] hover:!bg-[#1ebe57]"
            >
              {waLoading ? "…" : "Connect on WhatsApp"}
            </Button>
            {waUrl ? (
              <p className="text-xs text-[var(--muted)]">
                Opens WhatsApp with a message about this request.
              </p>
            ) : waReason ? (
              <p className="text-xs text-[var(--warning)]">{waReason}</p>
            ) : null}
            <Button
              type="button"
              variant="primary"
              className="w-full"
              onClick={openRequestChat}
            >
              In-app chat
            </Button>
          </div>
        ) : null}
      </Modal>

      <Modal
        open={!!authPromptId}
        onClose={() => setAuthPromptId(null)}
        title="Login required"
        footer={
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 w-full">
            <Button
              type="button"
              onClick={() =>
                router.push(
                  `/login?next=${encodeURIComponent(`/requests?${searchParams.toString()}`)}`,
                )
              }
            >
              Login
            </Button>
            <Button
              type="button"
              variant="secondary"
              onClick={() =>
                router.push(
                  `/register?next=${encodeURIComponent(`/requests?${searchParams.toString()}`)}`,
                )
              }
            >
              Sign up
            </Button>
          </div>
        }
      >
        <p className="text-sm text-[var(--muted)]">
          Login or sign up to respond to part requests and contact the
          requester.
        </p>
      </Modal>
    </div>
  );
}
