"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import SimilarProducts from "@/components/SimilarProducts";
import PromoSlot from "@/components/promo/PromoSlot";
import { openChatUi } from "@/components/chat/openChat";
import TrustBadges from "@/components/TrustBadges";
import { showToast } from "@/components/ToastHost";
import StarRatingDisplay from "@/components/StarRatingDisplay";
import RateSellerModal from "@/components/RateSellerModal";
import MarkSoldModal from "@/components/MarkSoldModal";
import { AuthPromptSheet } from "@/components/ContactSheet";
import { ShareListingButton } from "@/components/ShareListing";
import { Card, Badge } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { buttonVariants } from "@/components/ui/button-variants";
import UploadedImage from "@/components/ui/UploadedImage";
import ProductImageLightbox from "@/components/ProductImageLightbox";
import { cn } from "@/lib/ui/cn";
import { resolveUploadUrl } from "@/lib/ui/imageUrl";
import {
  formatListingAlt,
  formatPartTypeLabel,
} from "@/lib/products/listingTitle";
import {
  formatConditionLabel,
  formatDeviceLabel,
  formatProductHeading,
} from "@/lib/seo/productMeta";
import { partsPath, productPath } from "@/lib/seo/site";
import { authFetch, getCachedUserId, isLoggedInClient, resolveSessionUserId } from "@/lib/auth/clientAuth";
import { trackFpEvent } from "@/components/analytics/fpTracker";

interface Seller {
  _id?: string;
  name?: string;
  city?: string;
  state?: string;
  whatsappNumber?: string;
  countryCode?: string;
  mobile?: string;
  profilePicture?: string;
  phoneVerified?: boolean;
  emailVerified?: boolean;
  kycVerified?: boolean;
  businessVerified?: boolean;
  addressVerified?: boolean;
  isTrusted?: boolean;
  trustScore?: number;
  trustLabel?: string;
  averageRating?: number;
  ratingCount?: number;
  responseRate?: number;
  responseSampleSize?: number;
  badges?: import("@/lib/badges/catalog").PublicBadge[];
  activeBadgeKeys?: string[];
}

interface Product {
  _id: string;
  name: string;
  category?: string;
  deviceCategory?: string;
  brand?: string;
  deviceModel?: string;
  modelNumber?: string;
  partType?: string;
  price: number;
  description: string;
  condition: string;
  priceNegotiable?: boolean;
  images: string[];
  createdAt: string;
  status?: string;
  soldVia?: string | null;
  soldAt?: string | null;
  technician?: Seller | string;
}

interface SimilarProduct {
  _id: string;
  slug?: string;
  name: string;
  price: number;
  images?: string[];
  brand?: string;
  partType?: string;
  deviceModel?: string;
  category?: string;
  deviceCategory?: string;
  condition?: string;
  priceNegotiable?: boolean;
}

type Breadcrumb = { name: string; href: string };

type WaConnectStatus = {
  status: string;
  unlocked: boolean;
  canRequest: boolean;
  reason?: string;
  whatsappUrl?: string | null;
  maskedNumber?: string | null;
};

export default function ProductDetail({
  product: initialProduct,
  similarProducts: initialSimilar = [],
  breadcrumbs = [],
}: {
  product: Product;
  similarProducts?: SimilarProduct[];
  breadcrumbs?: Breadcrumb[];
}) {
  const router = useRouter();
  const [product, setProduct] = useState(initialProduct);
  const [similarProducts, setSimilarProducts] = useState(initialSimilar);
  const [selectedImage, setSelectedImage] = useState(
    resolveUploadUrl(initialProduct.images?.[0] || ""),
  );
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [isOwner, setIsOwner] = useState(false);
  const [showAuthPrompt, setShowAuthPrompt] = useState(false);
  const [isSaved, setIsSaved] = useState(false);
  const [saveLoading, setSaveLoading] = useState(false);
  const [authPromptReason, setAuthPromptReason] = useState<"contact" | "save">(
    "contact",
  );
  const [showRateModal, setShowRateModal] = useState(false);
  const [waConnect, setWaConnect] = useState<WaConnectStatus | null>(null);
  const [waLoading, setWaLoading] = useState(false);
  const [waActionLoading, setWaActionLoading] = useState(false);
  const [soldOpen, setSoldOpen] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState(0);
  const [descExpanded, setDescExpanded] = useState(false);
  const [sellerRating, setSellerRating] = useState({
    averageRating: initialProduct.technician &&
    typeof initialProduct.technician === "object"
      ? Number(initialProduct.technician.averageRating || 0)
      : 0,
    ratingCount:
      initialProduct.technician && typeof initialProduct.technician === "object"
        ? Number(initialProduct.technician.ratingCount || 0)
        : 0,
  });

  useEffect(() => {
    const id = String(initialProduct._id || "");
    if (!id) return;
    trackFpEvent("product_view", {
      entityId: id,
      meta: {
        brand: initialProduct.brand,
        partType: initialProduct.partType || initialProduct.category,
      },
      dedupe: `pv:${id}`,
    });
  }, [initialProduct._id, initialProduct.brand, initialProduct.partType, initialProduct.category]);

  useEffect(() => {
    let cancelled = false;
    const loggedInHint = isLoggedInClient();
    setIsLoggedIn(loggedInHint);

    void (async () => {
      const userId = loggedInHint
        ? getCachedUserId() || (await resolveSessionUserId())
        : null;
      if (cancelled) return;
      setIsLoggedIn(Boolean(userId) || loggedInHint);

      try {
        const res = await authFetch(`/api/products/${initialProduct._id}`);
        const data = await res.json();
        if (cancelled) return;
        if (data.product) {
          setProduct(data.product);
          if (data.product.images?.[0]) {
            setSelectedImage(resolveUploadUrl(data.product.images[0]));
          }
          const tech = data.product.technician;
          if (tech && typeof tech === "object") {
            setSellerRating({
              averageRating: Number(tech.averageRating || 0),
              ratingCount: Number(tech.ratingCount || 0),
            });
          }
        }
        if (data.similarProducts) setSimilarProducts(data.similarProducts);

        const technicianId =
          typeof data.product?.technician === "object"
            ? data.product.technician?._id
            : data.product?.technician;
        setIsOwner(!!userId && String(technicianId) === String(userId));
      } catch {
        if (cancelled) return;
        const technicianId =
          typeof initialProduct.technician === "object"
            ? initialProduct.technician?._id
            : initialProduct.technician;
        setIsOwner(!!userId && String(technicianId) === String(userId));
      }

      if (userId || loggedInHint) {
        try {
          const res = await authFetch(`/api/saved/${initialProduct._id}`);
          const data = res.ok ? await res.json() : null;
          if (!cancelled && data) setIsSaved(!!data.saved);
          if (!cancelled && !res.ok) {
            showToast("Could not load saved status", "error");
          }
        } catch {
          if (!cancelled) showToast("Could not load saved status", "error");
        }
      } else if (!cancelled) {
        setIsSaved(false);
        setWaConnect(null);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [initialProduct._id]);

  const seller: Seller | null = useMemo(() => {
    if (!product.technician || typeof product.technician !== "object") {
      return null;
    }
    return product.technician;
  }, [product.technician]);

  const loadWaConnect = async (sellerId: string, productId: string) => {
    if (!isLoggedInClient()) {
      setWaConnect(null);
      return;
    }
    setWaLoading(true);
    try {
      const res = await authFetch(
        `/api/whatsapp-connect?sellerId=${encodeURIComponent(sellerId)}&productId=${encodeURIComponent(productId)}`,
      );
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setWaConnect({
          status: data.status || "none",
          unlocked: !!data.unlocked,
          canRequest: !!data.canRequest,
          reason: data.reason,
          whatsappUrl: data.whatsappUrl || null,
          maskedNumber: data.maskedNumber || null,
        });
      } else {
        setWaConnect({
          status: "none",
          unlocked: false,
          canRequest: false,
          reason: data.message || "Could not load WhatsApp status",
          whatsappUrl: null,
          maskedNumber: null,
        });
      }
    } catch {
      setWaConnect({
        status: "none",
        unlocked: false,
        canRequest: false,
        reason: "Could not load WhatsApp status",
        whatsappUrl: null,
        maskedNumber: null,
      });
    } finally {
      setWaLoading(false);
    }
  };

  useEffect(() => {
    if (!isLoggedIn || isOwner || !seller?._id) {
      setWaConnect(null);
      return;
    }
    void loadWaConnect(String(seller._id), product._id);
  }, [isLoggedIn, isOwner, seller?._id, product._id]);

  const requireAuth = (reason: "contact" | "save" = "contact") => {
    if (isLoggedIn) return true;
    setAuthPromptReason(reason);
    setShowAuthPrompt(true);
    return false;
  };

  const handleToggleSave = async () => {
    if (!requireAuth("save")) return;
    if (!isLoggedInClient()) return;

    setSaveLoading(true);
    try {
      if (isSaved) {
        const res = await authFetch(`/api/saved/${product._id}`, {
          method: "DELETE",
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          showToast(data.message || "Could not remove saved item", "error");
          return;
        }
        setIsSaved(false);
        showToast("Removed from saved items");
      } else {
        const res = await authFetch("/api/saved", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ productId: product._id }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          showToast(data.message || "Could not save item", "error");
          return;
        }
        setIsSaved(true);
        showToast("Saved for later");
      }
      window.dispatchEvent(new Event("sparesx-saved-changed"));
    } catch {
      showToast("Something went wrong. Try again.", "error");
    } finally {
      setSaveLoading(false);
    }
  };

  const handleRateClick = () => {
    if (!requireAuth("contact")) return;
    setShowRateModal(true);
  };

  const handleReportClick = () => {
    if (!requireAuth("contact")) return;
    router.push(`/support/report?type=product&id=${encodeURIComponent(product._id)}`);
  };

  const handleChatClick = () => {
    if (!requireAuth("contact")) return;
    const sellerId = seller?._id;
    if (!sellerId) {
      alert("Seller is not available for chat.");
      return;
    }
    trackFpEvent("product_message_click", {
      entityId: product._id,
      meta: { surface: "pdp" },
    });
    trackFpEvent("product_contact_click", {
      entityId: product._id,
      meta: { surface: "pdp", channel: "message" },
    });
    openChatUi({
      peerId: sellerId,
      productId: product._id,
    });
  };

  const handleWhatsAppClick = async () => {
    if (!requireAuth("contact")) return;
    const sellerId = seller?._id;
    if (!sellerId) {
      showToast("Seller is not available", "error");
      return;
    }

    trackFpEvent("product_whatsapp_click", {
      entityId: product._id,
      meta: { surface: "pdp" },
    });
    trackFpEvent("product_contact_click", {
      entityId: product._id,
      meta: { surface: "pdp", channel: "whatsapp" },
    });

    if (waConnect?.unlocked && waConnect.whatsappUrl) {
      window.open(waConnect.whatsappUrl, "_blank", "noopener,noreferrer");
      return;
    }

    if (!isLoggedInClient()) return;

    setWaActionLoading(true);
    try {
      const res = await authFetch(
        `/api/whatsapp-connect?sellerId=${encodeURIComponent(String(sellerId))}&productId=${encodeURIComponent(product._id)}`,
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(data.message || "Could not open WhatsApp", "error");
        return;
      }
      const next = {
        status: data.status || "approved",
        unlocked: !!data.unlocked,
        canRequest: false,
        reason: data.reason as string | undefined,
        whatsappUrl: (data.whatsappUrl as string | null) || null,
        maskedNumber: (data.maskedNumber as string | null) || null,
      };
      setWaConnect(next);
      if (next.unlocked && next.whatsappUrl) {
        window.open(next.whatsappUrl, "_blank", "noopener,noreferrer");
        return;
      }
      showToast(
        next.reason || "WhatsApp is not available for this seller",
        "error",
      );
    } catch {
      showToast("Something went wrong. Try again.", "error");
    } finally {
      setWaActionLoading(false);
    }
  };

  const waButtonLabel =
    waLoading || waActionLoading ? "…" : "Connect on WhatsApp";

  const images = (product.images || []).map(resolveUploadUrl).filter(Boolean);
  const imageAlt = formatListingAlt(product);
  const heading = formatProductHeading(product);
  const partLabel = formatPartTypeLabel(product.partType);
  const conditionLabel = formatConditionLabel(product.condition);
  const deviceLabel = formatDeviceLabel(product);
  const hubHref = partsPath({
    partType: product.partType,
    brand: product.brand,
    deviceModel: product.deviceModel,
  });

  const specRows: Array<{ label: string; value: ReactNode }> = [
    product.brand
      ? {
          label: "Brand",
          value: (
            <Link
              href={
                hubHref ||
                `/products?brand=${encodeURIComponent(product.brand)}`
              }
              className="font-medium text-[var(--brand)] hover:text-[var(--brand-hover)]"
            >
              {product.brand}
            </Link>
          ),
        }
      : null,
    product.deviceModel
      ? {
          label: "Compatible model",
          value: (
            <Link
              href={
                hubHref ||
                (product.brand
                  ? `/products?brand=${encodeURIComponent(product.brand)}&deviceModel=${encodeURIComponent(product.deviceModel)}`
                  : `/products?deviceModel=${encodeURIComponent(product.deviceModel)}`)
              }
              className="font-medium text-[var(--brand)] hover:text-[var(--brand-hover)]"
            >
              {deviceLabel}
            </Link>
          ),
        }
      : null,
    product.modelNumber
      ? { label: "Model number", value: product.modelNumber }
      : null,
    partLabel
      ? {
          label: "Part type",
          value: product.partType ? (
            <Link
              href={
                hubHref ||
                `/products?partType=${encodeURIComponent(product.partType)}`
              }
              className="font-medium text-[var(--brand)] hover:text-[var(--brand-hover)]"
            >
              {partLabel}
            </Link>
          ) : (
            partLabel
          ),
        }
      : null,
    product.deviceCategory || product.category
      ? {
          label: "Device category",
          value: String(product.deviceCategory || product.category),
        }
      : null,
    conditionLabel ? { label: "Condition", value: conditionLabel } : null,
  ].filter(Boolean) as Array<{ label: string; value: ReactNode }>;

  const description = (product.description || "").trim();
  const descLong = description.length > 220;
  const descVisible =
    descExpanded || !descLong ? description : `${description.slice(0, 220).trim()}…`;

  const sellerLocation = seller
    ? [seller.city, seller.state].filter(Boolean).join(", ")
    : "";

  const contactDisabled =
    waLoading ||
    waActionLoading ||
    (waConnect !== null && !waConnect.unlocked);

  return (
    <main className="min-h-screen bg-[var(--surface-2)] pb-[calc(var(--bottom-nav-h)+4.25rem+env(safe-area-inset-bottom,0px))] lg:pb-10">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-8">
        {breadcrumbs.length > 0 ? (
          <nav aria-label="Breadcrumb" className="mb-3 text-sm text-[var(--muted)]">
            <ol className="flex flex-wrap items-center gap-1.5">
              {breadcrumbs.map((crumb, index) => {
                const isLast = index === breadcrumbs.length - 1;
                return (
                  <li key={`${crumb.href}-${crumb.name}`} className="flex items-center gap-1.5">
                    {index > 0 ? <span aria-hidden>/</span> : null}
                    {isLast ? (
                      <span className="text-[var(--ink-secondary)] line-clamp-1">
                        {crumb.name}
                      </span>
                    ) : (
                      <Link
                        href={crumb.href}
                        className="hover:text-[var(--brand)] transition-colors"
                      >
                        {crumb.name}
                      </Link>
                    )}
                  </li>
                );
              })}
            </ol>
          </nav>
        ) : null}

        <div className="mb-4 sm:mb-5 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <Link
              href="/products"
              className="inline-flex items-center text-sm font-semibold text-[var(--brand)] hover:text-[var(--brand-hover)] transition-colors"
            >
              ← Back to products
            </Link>
            <div className="hidden sm:flex flex-wrap items-center justify-end gap-2">
              <ShareListingButton
                product={product}
                intent={isOwner ? "listed" : "found"}
                variant="button"
                label="Share"
              />
              {isOwner && (
                <>
                  <Link
                    href={`/technician/products/edit/${product._id}`}
                    className={cn(buttonVariants({ size: "sm", variant: "secondary" }))}
                  >
                    Edit listing
                  </Link>
                  {product.status !== "sold" ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="success"
                      onClick={() => setSoldOpen(true)}
                    >
                      Mark as sold
                    </Button>
                  ) : (
                    <Badge tone="success">Sold</Badge>
                  )}
                </>
              )}
            </div>
            {!isOwner ? (
              <div className="sm:hidden">
                <ShareListingButton
                  product={product}
                  intent="found"
                  variant="button"
                  label="Share"
                />
              </div>
            ) : null}
          </div>

          {isOwner ? (
            <div className="grid grid-cols-3 gap-2 sm:hidden">
              <ShareListingButton
                product={product}
                intent="listed"
                variant="button"
                label="Share"
                className="w-full px-2 text-xs"
              />
              <Link
                href={`/technician/products/edit/${product._id}`}
                className={cn(
                  buttonVariants({ size: "sm", variant: "secondary" }),
                  "w-full px-2 text-xs",
                )}
              >
                Edit
              </Link>
              {product.status !== "sold" ? (
                <Button
                  type="button"
                  size="sm"
                  variant="success"
                  className="w-full px-2 text-xs font-semibold"
                  onClick={() => setSoldOpen(true)}
                >
                  Mark sold
                </Button>
              ) : (
                <Badge tone="success" className="justify-center">
                  Sold
                </Badge>
              )}
            </div>
          ) : null}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 lg:gap-10">
          {/* Gallery */}
          <Card className="p-4 sm:p-6">
            <button
              type="button"
              disabled={!selectedImage}
              aria-label="Open image fullscreen to zoom"
              onClick={() => {
                const idx = Math.max(
                  0,
                  images.findIndex((img) => img === selectedImage),
                );
                setLightboxIndex(idx);
                setLightboxOpen(true);
              }}
              className="relative aspect-square w-full rounded-[var(--radius)] bg-[var(--surface-3)] border border-[var(--border)] overflow-hidden flex items-center justify-center group cursor-zoom-in disabled:cursor-default focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
            >
              {product.priceNegotiable && (
                <Badge
                  tone="success"
                  className="absolute top-3 right-3 z-10 shadow-[var(--shadow-sm)]"
                >
                  Negotiable
                </Badge>
              )}
              {selectedImage ? (
                <>
                  <UploadedImage
                    src={selectedImage}
                    alt={imageAlt}
                    fill
                    sizes="(max-width: 1024px) 100vw, 560px"
                    priority
                    className="object-contain p-4"
                  />
                  <span className="absolute bottom-3 right-3 z-10 inline-flex items-center gap-1.5 rounded-full bg-[var(--ink)]/70 px-2.5 py-1 text-[11px] font-medium text-[var(--ink-inverse)] opacity-90 group-hover:opacity-100 transition-opacity pointer-events-none">
                    <svg
                      className="w-3.5 h-3.5"
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                      aria-hidden
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607zM10.5 7.5v6m3-3h-6"
                      />
                    </svg>
                    Tap to zoom
                  </span>
                </>
              ) : (
                <p className="text-[var(--muted)]">No image available</p>
              )}
            </button>
            {images.length > 1 && (
              <div className="mt-4 grid grid-cols-4 sm:grid-cols-5 gap-2">
                {images.map((img, idx) => (
                  <button
                    key={`${img}-${idx}`}
                    type="button"
                    aria-label={`View image ${idx + 1}`}
                    onClick={() => setSelectedImage(img)}
                    onDoubleClick={() => {
                      setSelectedImage(img);
                      setLightboxIndex(idx);
                      setLightboxOpen(true);
                    }}
                    className={cn(
                      "aspect-square rounded-[var(--radius-sm)] border-2 overflow-hidden bg-[var(--surface)] transition-colors",
                      selectedImage === img
                        ? "border-[var(--brand)] ring-2 ring-[var(--brand-muted)]"
                        : "border-[var(--border)]",
                    )}
                  >
                    <UploadedImage
                      src={img}
                      alt={`${imageAlt} — view ${idx + 1}`}
                      width={96}
                      height={96}
                      sizes="96px"
                      className="w-full h-full object-contain p-1"
                    />
                  </button>
                ))}
              </div>
            )}
          </Card>

          {/* Details — primary → secondary → tertiary */}
          <section className="space-y-4 sm:space-y-5">
            <Card className="p-5 sm:p-7">
              {/* Primary: identity + price + contact */}
              <div className="flex flex-wrap items-start justify-between gap-2 mb-3">
                <h1 className="text-2xl sm:text-3xl font-bold text-[var(--ink)] leading-tight tracking-tight text-balance">
                  {heading}
                </h1>
                {conditionLabel ? (
                  <Badge
                    tone={product.condition === "new" ? "success" : "warning"}
                    className="shrink-0 mt-1"
                  >
                    {conditionLabel}
                  </Badge>
                ) : null}
              </div>

              <div className="rounded-[var(--radius)] bg-gradient-to-br from-[var(--brand)] to-[var(--brand-hover)] text-[var(--ink-inverse)] p-4 sm:p-5 mb-4">
                <div className="flex items-baseline gap-3 flex-wrap">
                  <p className="text-price text-3xl sm:text-4xl text-[var(--ink-inverse)]">
                    ₹{product.price?.toLocaleString("en-IN")}
                  </p>
                  {product.priceNegotiable ? (
                    <span className="text-sm text-[var(--ink-inverse)]/85">
                      Negotiable
                    </span>
                  ) : null}
                  {product.status === "sold" ? (
                    <Badge
                      tone="success"
                      className="bg-[var(--ink-inverse)]/20 text-[var(--ink-inverse)] border-0"
                    >
                      Sold
                    </Badge>
                  ) : null}
                </div>
              </div>

              {!isOwner && product.status !== "sold" ? (
                <div className="hidden lg:flex flex-wrap items-center gap-2 mb-4">
                  <Button
                    type="button"
                    onClick={handleWhatsAppClick}
                    disabled={contactDisabled}
                    className="bg-[#25D366] text-[var(--ink-inverse)] hover:bg-[#1ebe57] shadow-none"
                  >
                    {waButtonLabel}
                  </Button>
                  <Button type="button" onClick={handleChatClick}>
                    In-app chat
                  </Button>
                  <Button
                    type="button"
                    onClick={handleToggleSave}
                    disabled={saveLoading}
                    variant={isSaved ? "soft" : "secondary"}
                    className={cn(
                      isSaved &&
                        "bg-[var(--warning-soft)] text-[var(--warning)] border border-[var(--warning)]/30 hover:bg-[var(--warning-soft)]",
                    )}
                  >
                    {saveLoading
                      ? "…"
                      : isSaved
                        ? "Saved"
                        : "Save"}
                  </Button>
                </div>
              ) : null}

              {!isOwner && product.status === "sold" ? (
                <p className="mb-4 text-sm font-semibold text-[var(--success)]">
                  This listing has been marked as sold.
                </p>
              ) : null}

              {!isLoggedIn && !isOwner && product.status !== "sold" ? (
                <p className="mb-4 text-sm text-[var(--ink-secondary)] bg-[var(--warning-soft)] border border-[var(--warning)]/20 rounded-[var(--radius)] px-3 py-2">
                  Login to contact the seller on WhatsApp or chat.
                </p>
              ) : null}

              {/* Seller one-liner (trust before contact detail) */}
              {seller ? (
                <div className="mb-5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm border-b border-[var(--border)] pb-4">
                  <span className="text-[var(--muted)]">Seller</span>
                  {seller._id ? (
                    <Link
                      href={`/u/${seller._id}`}
                      className="font-semibold text-[var(--ink)] hover:text-[var(--brand-hover)]"
                    >
                      {seller.name}
                    </Link>
                  ) : (
                    <span className="font-semibold text-[var(--ink)]">
                      {seller.name}
                    </span>
                  )}
                  <StarRatingDisplay
                    value={sellerRating.averageRating}
                    count={sellerRating.ratingCount}
                  />
                  {sellerLocation ? (
                    <span className="text-[var(--muted)]">{sellerLocation}</span>
                  ) : null}
                </div>
              ) : null}

              {/* Secondary: description + specs */}
              {description ? (
                <div className="mb-5">
                  <h2 className="text-base font-semibold text-[var(--ink)] mb-2">
                    Description
                  </h2>
                  <p className="text-[var(--ink-secondary)] leading-relaxed whitespace-pre-wrap text-[15px]">
                    {descVisible}
                  </p>
                  {descLong ? (
                    <button
                      type="button"
                      onClick={() => setDescExpanded((v) => !v)}
                      className="mt-1.5 text-sm font-semibold text-[var(--brand)] hover:text-[var(--brand-hover)]"
                    >
                      {descExpanded ? "Show less" : "Show more"}
                    </button>
                  ) : null}
                </div>
              ) : null}

              {specRows.length > 0 ? (
                <div className="mb-4">
                  <h2 className="text-base font-semibold text-[var(--ink)] mb-3">
                    Specs
                  </h2>
                  <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3 text-sm">
                    {specRows.map((row) => (
                      <div
                        key={row.label}
                        className="flex flex-col gap-0.5 border-b border-[var(--border)] pb-2"
                      >
                        <dt className="text-[var(--muted)] font-medium">
                          {row.label}
                        </dt>
                        <dd className="text-[var(--ink)]">{row.value}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              ) : null}

              {hubHref ? (
                <p className="mb-3 text-sm text-[var(--ink-secondary)]">
                  <Link
                    href={hubHref}
                    className="font-semibold text-[var(--brand)] hover:text-[var(--brand-hover)]"
                  >
                    Browse more{" "}
                    {[product.brand, product.deviceModel, partLabel]
                      .filter(Boolean)
                      .join(" ")}{" "}
                    parts
                  </Link>
                </p>
              ) : null}

              <p className="text-xs text-[var(--muted)] leading-relaxed">
                Sold directly by an independent technician. Confirm fitment and
                payment with the seller — SparesX does not hold stock or process
                payments. Listed{" "}
                {new Date(product.createdAt).toLocaleDateString("en-IN", {
                  year: "numeric",
                  month: "short",
                  day: "numeric",
                })}
                .
              </p>
            </Card>

            {/* Tertiary: seller trust + safety */}
            <Card className="p-5 sm:p-6">
              <div className="flex items-center justify-between gap-3 mb-3">
                <h2 className="text-base font-semibold text-[var(--ink)]">
                  About the seller
                </h2>
                {!isOwner && seller ? (
                  <button
                    type="button"
                    onClick={handleReportClick}
                    className="text-xs font-semibold text-[var(--danger)] hover:bg-[var(--danger-soft)] px-2 py-1 rounded-[var(--radius)] transition-colors"
                  >
                    Report listing
                  </button>
                ) : null}
              </div>

              {seller ? (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    {seller._id ? (
                      <Link
                        href={`/u/${seller._id}`}
                        className="font-semibold text-[var(--ink)] hover:text-[var(--brand-hover)]"
                      >
                        {seller.name}
                      </Link>
                    ) : (
                      <p className="font-semibold text-[var(--ink)]">
                        {seller.name}
                      </p>
                    )}
                    <StarRatingDisplay
                      value={sellerRating.averageRating}
                      count={sellerRating.ratingCount}
                    />
                  </div>
                  <TrustBadges
                    density="compact"
                    phoneVerified={seller.phoneVerified}
                    emailVerified={seller.emailVerified}
                    kycVerified={seller.kycVerified}
                    businessVerified={seller.businessVerified}
                    addressVerified={seller.addressVerified}
                    isTrusted={seller.isTrusted}
                    trustScore={seller.trustScore}
                    trustLabel={seller.trustLabel}
                    badges={seller.badges}
                    activeBadgeKeys={seller.activeBadgeKeys}
                    showScore
                  />
                  {typeof seller.responseRate === "number" &&
                  (seller.responseSampleSize || 0) >= 3 ? (
                    <p className="text-xs text-[var(--muted)]">
                      Usually replies within 24h ({seller.responseRate}%)
                    </p>
                  ) : null}
                  {sellerLocation ? (
                    <p className="text-sm text-[var(--muted)]">{sellerLocation}</p>
                  ) : null}
                  {!isOwner ? (
                    <Button
                      type="button"
                      variant="soft"
                      size="sm"
                      onClick={handleRateClick}
                      className="mt-1"
                    >
                      Rate seller
                    </Button>
                  ) : null}
                </div>
              ) : (
                <p className="text-sm text-[var(--muted)]">
                  Seller details unavailable.
                </p>
              )}
            </Card>
          </section>
        </div>

        <PromoSlot placement="product_details" className="my-8" />

        <SimilarProducts
          products={similarProducts}
          seed={{
            brand: product.brand,
            partType: product.partType,
            deviceModel: product.deviceModel,
          }}
          hubHref={hubHref}
        />
      </div>

      {/* Mobile sticky — contact first; Rate lives in About the seller */}
      {!isOwner && product.status !== "sold" && (
        <div
          className="lg:hidden fixed inset-x-0 z-[45] border-t border-[var(--border)] bg-[var(--surface-elevated)]"
          style={{
            bottom:
              "calc(var(--bottom-nav-h) + env(safe-area-inset-bottom, 0px))",
          }}
        >
          <div className="max-w-7xl mx-auto grid grid-cols-3 px-1">
            <button
              type="button"
              onClick={handleWhatsAppClick}
              disabled={contactDisabled}
              className="flex flex-col items-center justify-center gap-0.5 min-h-12 py-1.5 text-[10px] font-semibold tracking-tight text-[#128C7E] disabled:opacity-60"
            >
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#25D366]/15 text-[#128C7E]">
                <svg className="h-4 w-4" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347z" />
                  <path d="M12.04 2C6.5 2 2 6.39 2 11.78c0 1.73.46 3.41 1.33 4.9L2 22l5.46-1.43A10.2 10.2 0 0012.04 21.6C17.58 21.6 22 17.21 22 11.82 22 6.39 17.58 2 12.04 2zm0 17.85c-1.57 0-3.1-.42-4.44-1.21l-.32-.19-3.24.85.87-3.16-.2-.33A7.7 7.7 0 014.3 11.8c0-4.18 3.47-7.58 7.74-7.58 4.27 0 7.74 3.4 7.74 7.58 0 4.18-3.47 7.85-7.74 7.85z" />
                </svg>
              </span>
              WhatsApp
            </button>
            <button
              type="button"
              onClick={handleChatClick}
              className="flex flex-col items-center justify-center gap-0.5 min-h-12 py-1.5 text-[10px] font-semibold tracking-tight text-[var(--brand)]"
            >
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[var(--brand-soft)] text-[var(--brand)]">
                <svg
                  className="h-4 w-4"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M8 10h.01M12 10h.01M16 10h.01M21 12c0 4.418-4.03 8-9 8a9.86 9.86 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z"
                  />
                </svg>
              </span>
              Chat
            </button>
            <button
              type="button"
              onClick={handleToggleSave}
              disabled={saveLoading}
              className={cn(
                "flex flex-col items-center justify-center gap-0.5 min-h-12 py-1.5 text-[10px] font-semibold tracking-tight",
                isSaved
                  ? "text-[var(--brand)]"
                  : "text-[var(--ink-secondary)]",
              )}
            >
              <span
                className={cn(
                  "inline-flex h-8 w-8 items-center justify-center rounded-full",
                  isSaved
                    ? "bg-[var(--brand-soft)] text-[var(--brand)]"
                    : "bg-[var(--surface-3)] text-[var(--ink-secondary)]",
                )}
              >
                <svg
                  className="h-4 w-4"
                  viewBox="0 0 24 24"
                  fill={isSaved ? "currentColor" : "none"}
                  stroke="currentColor"
                  strokeWidth={2}
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M5 5a2 2 0 012-2h10a2 2 0 012 2v16l-7-3.5L5 21V5z"
                  />
                </svg>
              </span>
              {isSaved ? "Saved" : "Save"}
            </button>
          </div>
        </div>
      )}

      {seller?._id && (
        <RateSellerModal
          open={showRateModal}
          onClose={() => setShowRateModal(false)}
          sellerId={String(seller._id)}
          sellerName={seller.name}
          productId={product._id}
          onSubmitted={(stats) => setSellerRating(stats)}
        />
      )}

      {isOwner ? (
        <MarkSoldModal
          open={soldOpen}
          onClose={() => setSoldOpen(false)}
          productId={product._id}
          productName={heading}
          onSold={(soldVia) => {
            setProduct((prev) => ({
              ...prev,
              status: "sold",
              soldVia,
              soldAt: new Date().toISOString(),
            }));
            showToast("Listing marked as sold");
            router.refresh();
          }}
        />
      ) : null}

      <AuthPromptSheet
        open={showAuthPrompt}
        onClose={() => setShowAuthPrompt(false)}
        nextPath={productPath(product)}
        description={
          authPromptReason === "save"
            ? "Please login or create an account to save this listing for later."
            : "Please login or create an account to contact the seller via WhatsApp or in-app chat."
        }
      />

      <ProductImageLightbox
        open={lightboxOpen}
        images={images}
        alt={imageAlt}
        index={lightboxIndex}
        onIndexChange={(i) => {
          setLightboxIndex(i);
          if (images[i]) setSelectedImage(images[i]);
        }}
        onClose={() => setLightboxOpen(false)}
      />
    </main>
  );
}
