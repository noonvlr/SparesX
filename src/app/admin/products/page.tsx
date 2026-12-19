"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AdminPage } from "@/components/layout";
import { Badge } from "@/components/ui/Card";
import { AdminPageHeader } from "@/components/admin/AdminPageChrome";
import { Button } from "@/components/ui/Button";
import { Input, Textarea } from "@/components/ui/Input";
import { Field } from "@/components/ui/Field";
import { Select } from "@/components/ui/Select";
import { Checkbox } from "@/components/ui/Checkbox";
import { Alert } from "@/components/ui/Alert";
import { Spinner } from "@/components/ui/Spinner";
import { Modal } from "@/components/ui/Modal";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/Table";
import { authFetch, isLoggedInClient } from "@/lib/auth/clientAuth";
import {
  AdminFilterRow,
  AdminStatusChip,
  AdminToolbar,
} from "@/components/admin/AdminToolbar";
import {
  AdminDesktopOnly,
  AdminMobileCard,
  AdminMobileCardList,
  AdminMobileOnly,
} from "@/components/admin/AdminResponsive";

const STATUS_TONE: Record<string, "warning" | "success" | "danger" | "neutral"> = {
  pending: "warning",
  approved: "success",
  rejected: "danger",
  sold: "neutral",
};

const STATUS_FILTERS = ["all", "pending", "approved", "rejected", "sold"] as const;

type Product = {
  _id: string;
  name: string;
  description: string;
  price: number;
  deviceCategory?: string;
  brand?: string;
  deviceModel?: string;
  partType?: string;
  condition: string;
  priceNegotiable?: boolean;
  images?: string[];
  status: string;
  featured?: boolean;
  tags?: string[];
  technician?: { name?: string; email?: string; mobile?: string };
  createdAt: string;
};

const emptyEdit = {
  name: "",
  description: "",
  price: "",
  deviceCategory: "",
  brand: "",
  deviceModel: "",
  partType: "",
  condition: "used",
  priceNegotiable: false,
  status: "approved",
  featured: false,
};

export default function AdminProductsPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState("all");
  const [filtersReady, setFiltersReady] = useState(false);
  const [tagFilter, setTagFilter] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [statusCounts, setStatusCounts] = useState({
    all: 0,
    pending: 0,
    approved: 0,
    rejected: 0,
    sold: 0,
  });
  const [duplicateCount, setDuplicateCount] = useState(0);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState(emptyEdit);
  const [saving, setSaving] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkBusy, setBulkBusy] = useState(false);

  const load = useCallback(async (
    nextStatus = status,
    nextQ = q,
    nextTag = tagFilter,
    nextPage = page,
  ) => {
    if (!isLoggedInClient()) {
      setError("Not authenticated");
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const params = new URLSearchParams({
        status: nextStatus,
        page: String(nextPage),
        limit: "40",
      });
      if (nextQ.trim()) params.set("q", nextQ.trim());
      if (nextTag) params.set("tag", nextTag);
      const res = await authFetch(`/api/admin/products?${params}`);
      const data = await res.json();
      if (!res.ok) {
        setError(data.message || "Failed to load");
        return;
      }
      setProducts(data.products || []);
      setStatusCounts(data.statusCounts || statusCounts);
      setDuplicateCount(Number(data.duplicateCount) || 0);
      setPage(data.page || nextPage);
      setPages(data.pages || 1);
      setTotal(data.total || 0);
      setSelectedIds([]);
      setError("");
    } catch {
      setError("Failed to load products");
    } finally {
      setLoading(false);
    }
  }, [status, q, tagFilter, page]);

  useEffect(() => {
    const next = new URLSearchParams(window.location.search).get("status") || "all";
    if (STATUS_FILTERS.includes(next as (typeof STATUS_FILTERS)[number])) {
      setStatus(next);
    }
    setFiltersReady(true);
  }, []);

  useEffect(() => {
    if (!filtersReady) return;
    setPage(1);
    void load(status, q, tagFilter, 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, tagFilter, filtersReady]);

  async function patchProduct(id: string, body: Record<string, unknown>) {
    if (!isLoggedInClient()) return false;
    setBusyId(id);
    try {
      const res = await authFetch(`/api/admin/products/${id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      });
      if (res.ok) {
        await load(status, q, tagFilter, page);
        return true;
      }
      const data = await res.json();
      alert(data.message || "Update failed");
      return false;
    } catch {
      alert("Update failed");
      return false;
    } finally {
      setBusyId(null);
    }
  }

  function approveProduct(p: Product) {
    if (
      p.status === "sold" &&
      !confirm(`Relist sold listing "${p.name}" as approved?`)
    ) {
      return;
    }
    void patchProduct(p._id, { status: "approved" });
  }

  async function deleteProduct(id: string, name: string) {
    if (!confirm(`Delete "${name}" permanently?`)) return;
    if (!isLoggedInClient()) return;
    setBusyId(id);
    try {
      const res = await authFetch(`/api/admin/products/${id}`, {
        method: "DELETE",
      });
      if (res.ok) {
        if (editId === id) setEditId(null);
        await load(status, q, tagFilter, page);
      } else {
        const data = await res.json();
        alert(data.message || "Delete failed");
      }
    } finally {
      setBusyId(null);
    }
  }

  function openEdit(p: Product) {
    setEditId(p._id);
    setEditForm({
      name: p.name || "",
      description: p.description || "",
      price: String(p.price ?? ""),
      deviceCategory: p.deviceCategory || "",
      brand: p.brand || "",
      deviceModel: p.deviceModel || "",
      partType: p.partType || "",
      condition: p.condition || "used",
      priceNegotiable: !!p.priceNegotiable,
      status: p.status || "approved",
      featured: !!p.featured,
    });
  }

  async function saveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editId) return;
    setSaving(true);
    try {
      const ok = await patchProduct(editId, {
        ...editForm,
        price: Number(editForm.price),
      });
      if (ok) setEditId(null);
    } finally {
      setSaving(false);
    }
  }

  function toggleSelect(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  }

  function toggleSelectAll() {
    if (selectedIds.length === products.length) {
      setSelectedIds([]);
      return;
    }
    setSelectedIds(products.map((p) => p._id));
  }

  async function bulkAction(
    action: "approve" | "reject" | "clear_duplicate",
  ) {
    if (!isLoggedInClient() || selectedIds.length === 0) return;
    if (
      selectedIds.length > 50 &&
      !confirm(
        `Bulk actions process 50 listings at a time. Continue with the first 50 of ${selectedIds.length}?`,
      )
    ) {
      return;
    }
    const label =
      action === "approve"
        ? "Approve"
        : action === "reject"
          ? "Reject"
          : "Clear duplicate flag on";
    if (
      !confirm(
        `${label} ${selectedIds.length} listing${selectedIds.length === 1 ? "" : "s"}?`,
      )
    ) {
      return;
    }
    setBulkBusy(true);
    setError("");
    try {
      const res = await authFetch("/api/admin/products/bulk", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ ids: selectedIds, action }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.message || "Bulk update failed");
        return;
      }
      setSelectedIds([]);
      await load(status, q, tagFilter, page);
    } catch {
      setError("Bulk update failed");
    } finally {
      setBulkBusy(false);
    }
  }

  return (
    <AdminPage>
      <AdminPageHeader
        title="Listings"
        description="Approve, edit, feature, or remove products"
        actions={
          <Link
            href="/products"
            className="text-sm font-medium text-[var(--brand)] hover:underline"
          >
            View public catalog →
          </Link>
        }
      />

      <AdminToolbar>
        <AdminFilterRow>
          {(
            [
              ["all", "All"],
              ["pending", "Pending"],
              ["approved", "Approved"],
              ["rejected", "Rejected"],
              ["sold", "Sold"],
            ] as const
          ).map(([value, label]) => (
            <AdminStatusChip
              key={value}
              active={status === value && !tagFilter}
              onClick={() => {
                setTagFilter("");
                setStatus(value);
              }}
            >
              {label} ({statusCounts[value] ?? 0})
            </AdminStatusChip>
          ))}
          <AdminStatusChip
            active={tagFilter === "possible_duplicate"}
            onClick={() => {
              setTagFilter("possible_duplicate");
              setStatus("all");
            }}
          >
            Duplicates ({duplicateCount})
          </AdminStatusChip>
        </AdminFilterRow>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            setPage(1);
            load(status, q, tagFilter, 1);
          }}
        >
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search name, brand, model, part…"
            className="min-w-0 flex-1"
            size="sm"
          />
          <Button type="submit" size="sm" className="shrink-0">
            Search
          </Button>
        </form>
      </AdminToolbar>

      {error && (
        <Alert tone="danger" className="mb-4">
          {error}
        </Alert>
      )}

      {selectedIds.length > 0 && (
        <div className="mb-4 flex flex-wrap items-center gap-2 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2">
          <span className="text-sm text-[var(--ink-secondary)]">
            {selectedIds.length} selected
          </span>
          <Button
            type="button"
            size="sm"
            variant="success"
            loading={bulkBusy}
            onClick={() => void bulkAction("approve")}
          >
            Approve selected
          </Button>
          <Button
            type="button"
            size="sm"
            variant="soft"
            loading={bulkBusy}
            onClick={() => void bulkAction("reject")}
            className="bg-[var(--warning-soft)] text-[var(--warning)]"
          >
            Reject selected
          </Button>
          {tagFilter === "possible_duplicate" ? (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              loading={bulkBusy}
              onClick={() => void bulkAction("clear_duplicate")}
            >
              Clear duplicate flag
            </Button>
          ) : null}
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={bulkBusy}
            onClick={() => setSelectedIds([])}
          >
            Clear
          </Button>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center gap-2 py-16 text-[var(--muted)]">
          <Spinner /> Loading…
        </div>
      ) : (
        <>
          <AdminMobileOnly>
            {products.length === 0 ? (
              <p className="rounded-[var(--admin-radius)] border border-[var(--admin-border)] bg-[var(--admin-card)] px-4 py-8 text-center text-sm text-[var(--muted)]">
                No products found.
              </p>
            ) : (
              <AdminMobileCardList>
                {products.map((p) => (
                  <AdminMobileCard
                    key={p._id}
                    title={
                      <span className="flex items-center gap-2">
                        <Checkbox
                          checked={selectedIds.includes(p._id)}
                          onChange={() => toggleSelect(p._id)}
                          aria-label={`Select ${p.name}`}
                        />
                        <span className="truncate">{p.name}</span>
                      </span>
                    }
                    meta={
                      <>
                        ₹{Number(p.price).toLocaleString("en-IN")}
                        {p.brand ? ` · ${p.brand}` : ""}
                        {p.deviceModel ? ` ${p.deviceModel}` : ""}
                        {p.technician?.name
                          ? ` · ${p.technician.name}`
                          : ""}
                      </>
                    }
                    badges={
                      <>
                        <Badge
                          tone={STATUS_TONE[p.status] || "neutral"}
                          className="capitalize"
                        >
                          {p.status}
                        </Badge>
                        {p.featured ? (
                          <Badge tone="warning">Featured</Badge>
                        ) : null}
                        {p.tags?.includes("possible_duplicate") ? (
                          <Badge tone="warning">Duplicate?</Badge>
                        ) : null}
                      </>
                    }
                    actions={
                      <>
                        {p.status !== "approved" ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="success"
                            disabled={busyId === p._id}
                            onClick={() => approveProduct(p)}
                          >
                            Approve
                          </Button>
                        ) : null}
                        {p.status !== "rejected" ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="soft"
                            disabled={busyId === p._id}
                            onClick={() =>
                              patchProduct(p._id, { status: "rejected" })
                            }
                            className="bg-[var(--warning-soft)] text-[var(--warning)]"
                          >
                            Reject
                          </Button>
                        ) : null}
                        <Button
                          type="button"
                          size="sm"
                          variant="soft"
                          onClick={() => openEdit(p)}
                        >
                          Edit
                        </Button>
                        <details className="relative">
                          <summary className="list-none cursor-pointer rounded-[var(--radius)] border border-[var(--border-strong)] px-3 py-1.5 text-sm font-medium text-[var(--ink-secondary)] hover:bg-[var(--surface-3)] [&::-webkit-details-marker]:hidden">
                            More
                          </summary>
                          <div className="absolute right-0 z-10 mt-1 flex min-w-[9rem] flex-col gap-1 rounded-[var(--admin-radius)] border border-[var(--admin-border)] bg-[var(--admin-card)] p-1.5 shadow-[var(--shadow-md)]">
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              disabled={busyId === p._id}
                              onClick={() =>
                                patchProduct(p._id, { featured: !p.featured })
                              }
                              className="justify-start"
                            >
                              {p.featured ? "Unfeature" : "Feature"}
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              disabled={busyId === p._id}
                              onClick={() => deleteProduct(p._id, p.name)}
                              className="justify-start text-[var(--danger)]"
                            >
                              Delete
                            </Button>
                          </div>
                        </details>
                      </>
                    }
                  />
                ))}
              </AdminMobileCardList>
            )}
          </AdminMobileOnly>

          <AdminDesktopOnly>
            <div className="overflow-x-auto rounded-[var(--admin-radius)] border border-[var(--admin-border)]">
              <Table>
                <THead>
                  <TR>
                    <TH className="w-10">
                      <Checkbox
                        checked={
                          products.length > 0 &&
                          selectedIds.length === products.length
                        }
                        onChange={toggleSelectAll}
                        aria-label="Select all products"
                      />
                    </TH>
                    <TH>Product</TH>
                    <TH>Fitment</TH>
                    <TH>Price</TH>
                    <TH>Status</TH>
                    <TH>Seller</TH>
                    <TH>Actions</TH>
                  </TR>
                </THead>
                <TBody>
                  {products.length === 0 && (
                    <TR>
                      <TD
                        colSpan={7}
                        className="py-8 text-center text-[var(--muted)]"
                      >
                        No products found.
                      </TD>
                    </TR>
                  )}
                  {products.map((p) => (
                    <TR key={p._id} className="align-top">
                      <TD>
                        <Checkbox
                          checked={selectedIds.includes(p._id)}
                          onChange={() => toggleSelect(p._id)}
                          aria-label={`Select ${p.name}`}
                        />
                      </TD>
                      <TD>
                        <div className="flex gap-3">
                          {p.images?.[0] ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={p.images[0]}
                              alt=""
                              className="h-12 w-12 rounded-[var(--radius)] border border-[var(--border)] object-cover"
                            />
                          ) : (
                            <div className="h-12 w-12 rounded-[var(--radius)] bg-[var(--surface-3)]" />
                          )}
                          <div className="min-w-0">
                            <p className="line-clamp-1 font-semibold text-[var(--ink)]">
                              {p.name}
                              {p.featured ? (
                                <Badge tone="warning" className="ml-2">
                                  ★ Featured
                                </Badge>
                              ) : null}
                              {p.tags?.includes("possible_duplicate") ? (
                                <Badge tone="warning" className="ml-2">
                                  Duplicate?
                                </Badge>
                              ) : null}
                            </p>
                            <p className="line-clamp-2 text-xs text-[var(--muted)]">
                              {p.description}
                            </p>
                            <p className="mt-0.5 text-[11px] capitalize text-[var(--muted)]">
                              {p.condition}
                              {p.priceNegotiable ? " · Negotiable" : ""}
                            </p>
                          </div>
                        </div>
                      </TD>
                      <TD className="text-xs text-[var(--ink-secondary)]">
                        <p className="capitalize">{p.deviceCategory || "—"}</p>
                        <p>
                          {p.brand || "—"} {p.deviceModel || ""}
                        </p>
                        <p className="capitalize text-[var(--muted)]">
                          {p.partType || "—"}
                        </p>
                      </TD>
                      <TD className="whitespace-nowrap font-semibold">
                        ₹{Number(p.price).toLocaleString("en-IN")}
                      </TD>
                      <TD>
                        <Badge
                          tone={STATUS_TONE[p.status] || "neutral"}
                          className="capitalize"
                        >
                          {p.status}
                        </Badge>
                      </TD>
                      <TD className="text-xs text-[var(--ink-secondary)]">
                        <p className="font-medium">
                          {p.technician?.name || "N/A"}
                        </p>
                        <p className="text-[var(--muted)]">
                          {p.technician?.email}
                        </p>
                      </TD>
                      <TD>
                        <div className="flex max-w-[220px] flex-wrap gap-1.5">
                          {p.status !== "approved" ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="success"
                              disabled={busyId === p._id}
                              onClick={() => approveProduct(p)}
                              className="h-8 min-h-0 px-2 text-[11px]"
                            >
                              Approve
                            </Button>
                          ) : null}
                          {p.status !== "rejected" ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="soft"
                              disabled={busyId === p._id}
                              onClick={() =>
                                patchProduct(p._id, { status: "rejected" })
                              }
                              className="h-8 min-h-0 bg-[var(--warning-soft)] px-2 text-[11px] text-[var(--warning)] hover:opacity-90"
                            >
                              Reject
                            </Button>
                          ) : null}
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={busyId === p._id}
                            onClick={() =>
                              patchProduct(p._id, { featured: !p.featured })
                            }
                            className="h-8 min-h-0 px-2 text-[11px]"
                          >
                            {p.featured ? "Unfeature" : "Feature"}
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="soft"
                            onClick={() => openEdit(p)}
                            className="h-8 min-h-0 px-2 text-[11px]"
                          >
                            Edit
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="danger"
                            disabled={busyId === p._id}
                            onClick={() => deleteProduct(p._id, p.name)}
                            className="h-8 min-h-0 px-2 text-[11px]"
                          >
                            Delete
                          </Button>
                        </div>
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            </div>
          </AdminDesktopOnly>
          {pages > 1 ? (
            <div className="mt-4 flex items-center justify-between gap-3">
              <p className="text-sm text-[var(--muted)]">
                Page {page} of {pages} · {total} listings
              </p>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={page <= 1 || loading}
                  onClick={() => void load(status, q, tagFilter, page - 1)}
                >
                  Previous
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={page >= pages || loading}
                  onClick={() => void load(status, q, tagFilter, page + 1)}
                >
                  Next
                </Button>
              </div>
            </div>
          ) : null}
        </>
      )}

      <Modal
        open={!!editId}
        onClose={() => setEditId(null)}
        title="Edit product"
        sheet={false}
        className="sm:max-w-lg"
        footer={
          <>
            <Button
              type="button"
              variant="secondary"
              onClick={() => setEditId(null)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form="admin-product-edit"
              loading={saving}
            >
              Save changes
            </Button>
          </>
        }
      >
        <form id="admin-product-edit" onSubmit={saveEdit} className="space-y-3">
          {(
            [
              ["name", "Name"],
              ["description", "Description"],
              ["price", "Price"],
              ["deviceCategory", "Device category"],
              ["brand", "Brand"],
              ["deviceModel", "Model"],
              ["partType", "Part type"],
            ] as const
          ).map(([key, label]) => (
            <Field key={key} label={label} htmlFor={`edit-${key}`} required>
              {key === "description" ? (
                <Textarea
                  id={`edit-${key}`}
                  value={editForm[key]}
                  onChange={(e) =>
                    setEditForm((f) => ({ ...f, [key]: e.target.value }))
                  }
                  required
                />
              ) : (
                <Input
                  id={`edit-${key}`}
                  type={key === "price" ? "number" : "text"}
                  value={editForm[key]}
                  onChange={(e) =>
                    setEditForm((f) => ({ ...f, [key]: e.target.value }))
                  }
                  required
                  size="sm"
                />
              )}
            </Field>
          ))}
          <div className="grid grid-cols-2 gap-3">
            <Field label="Condition" htmlFor="edit-condition">
              <Select
                id="edit-condition"
                value={editForm.condition}
                onChange={(e) =>
                  setEditForm((f) => ({ ...f, condition: e.target.value }))
                }
                size="sm"
              >
                <option value="new">New</option>
                <option value="used">Used</option>
                <option value="refurbished">Refurbished</option>
              </Select>
            </Field>
            <Field label="Status" htmlFor="edit-status">
              <Select
                id="edit-status"
                value={editForm.status}
                onChange={(e) =>
                  setEditForm((f) => ({ ...f, status: e.target.value }))
                }
                size="sm"
              >
                <option value="pending">Pending</option>
                <option value="approved">Approved</option>
                <option value="rejected">Rejected</option>
                <option value="sold">Sold</option>
              </Select>
            </Field>
          </div>
          <label className="flex items-center gap-2 text-sm text-[var(--ink)]">
            <Checkbox
              checked={editForm.priceNegotiable}
              onChange={(e) =>
                setEditForm((f) => ({
                  ...f,
                  priceNegotiable: e.target.checked,
                }))
              }
            />
            Price negotiable
          </label>
          <label className="flex items-center gap-2 text-sm text-[var(--ink)]">
            <Checkbox
              checked={editForm.featured}
              onChange={(e) =>
                setEditForm((f) => ({ ...f, featured: e.target.checked }))
              }
            />
            Featured on homepage
          </label>
        </form>
      </Modal>
    </AdminPage>
  );
}
