"use client";
import { Suspense, useState, useEffect, useRef, useCallback } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useImageUpload } from "@/hooks/useImageUpload";
import ModelSelector from "@/components/ModelSelector";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card, PageHeader, Badge } from "@/components/ui/Card";
import { Checkbox } from "@/components/ui/Checkbox";
import { Field } from "@/components/ui/Field";
import { IconButton } from "@/components/ui/IconButton";
import { Input, Textarea } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { LoadingState } from "@/components/feedback";
import { authFetch, isLoggedInClient } from "@/lib/auth/clientAuth";
import { ShareListingPanel } from "@/components/ShareListing";
import PriceSuggestHint from "@/components/PriceSuggestHint";
import { productPath } from "@/lib/seo/site";
import type { ShareableListing } from "@/lib/share/listingShare";
import ConditionDescriptionBuilder from "@/components/products/ConditionDescriptionBuilder";
import type { ConditionAttributes } from "@/lib/products/condition-desc";

interface Brand {
  _id: string;
  name: string;
  slug: string;
}

interface Model {
  name: string;
  modelNumber?: string;
}

interface PartType {
  value: string;
  label: string;
  icon: string;
}

interface DeviceCategoryOption {
  value: string;
  label: string;
  icon: string;
}

interface Condition {
  value: string;
  label: string;
}

// Constants
const IMAGE_UPLOAD_ACCEPT =
  "image/jpeg,image/jpg,image/png,image/webp,.jpg,.jpeg,.png,.webp";
const IMAGE_UPLOAD_FORMATS = ["image/jpeg", "image/jpg", "image/png", "image/webp"];
const MAX_IMAGE_SIZE = 5 * 1024 * 1024; // 5MB
const MAX_IMAGES = 10;

function isAllowedImageFile(file: File): boolean {
  const mime = (file.type || "").toLowerCase();
  if (mime && IMAGE_UPLOAD_FORMATS.includes(mime)) return true;
  // Some mobile browsers omit MIME — fall back to extension
  return /\.(jpe?g|png|webp)$/i.test(file.name);
}

export default function AddProductPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-[50vh] flex items-center justify-center">
          <div className="w-10 h-10 border-4 border-[var(--brand-muted)] border-t-[var(--brand)] rounded-full animate-spin" />
        </div>
      }
    >
      <AddProductForm />
    </Suspense>
  );
}

function AddProductForm() {
  const [form, setForm] = useState({
    name: "",
    description: "",
    price: "",
    deviceCategory: "",
    brand: "",
    brandSlug: "",
    deviceModel: "",
    modelNumber: "",
    partType: "",
    condition: "new",
    priceNegotiable: false,
  });
  const [conditionAttributes, setConditionAttributes] =
    useState<ConditionAttributes | null>(null);

  const [brands, setBrands] = useState<Brand[]>([]);
  const [models, setModels] = useState<Model[]>([]);
  const [partTypes, setPartTypes] = useState<PartType[]>([]);
  const [deviceCategories, setDeviceCategories] = useState<
    DeviceCategoryOption[]
  >([]);
  const [conditions, setConditions] = useState<Condition[]>([]);

  const [brandSearch, setBrandSearch] = useState("");
  const [modelSearch, setModelSearch] = useState("");
  const [partTypeSearch, setPartTypeSearch] = useState("");

  const [showBrandDropdown, setShowBrandDropdown] = useState(false);
  const [showPartTypeDropdown, setShowPartTypeDropdown] = useState(false);

  const [images, setImages] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [listedProduct, setListedProduct] = useState<ShareableListing | null>(
    null,
  );
  const [listedPending, setListedPending] = useState(false);
  const [loading, setLoading] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [dataLoading, setDataLoading] = useState(true);
  const [phoneGate, setPhoneGate] = useState<"checking" | "ok" | "blocked">(
    "checking",
  );
  const fileInputRef = useRef<HTMLInputElement>(null);
  const prefillSeeded = useRef(false);
  const pendingModel = useRef<string | null>(null);
  const router = useRouter();
  const searchParams = useSearchParams();
  const {
    uploadImages,
    uploading: uploadingImages,
    uploadError,
    setUploadError,
  } = useImageUpload();

  // Demand-panel deep links: ?brand=&deviceModel=&partType=&deviceCategory=
  useEffect(() => {
    if (dataLoading || prefillSeeded.current || deviceCategories.length === 0) {
      return;
    }
    const dc = searchParams.get("deviceCategory")?.trim() || "";
    const brand = searchParams.get("brand")?.trim() || "";
    const model = searchParams.get("deviceModel")?.trim() || "";
    const part = searchParams.get("partType")?.trim() || "";
    prefillSeeded.current = true;
    if (!dc && !brand && !model && !part) return;

    const matchedDevice = deviceCategories.find(
      (c) =>
        c.value.toLowerCase() === dc.toLowerCase() ||
        c.label.toLowerCase() === dc.toLowerCase(),
    );
    if (matchedDevice) {
      setForm((f) => ({ ...f, deviceCategory: matchedDevice.value }));
    }
    if (brand) {
      setBrandSearch(brand);
      setForm((f) => ({ ...f, brand }));
    }
    if (part) {
      setPartTypeSearch(part);
      setForm((f) => ({ ...f, partType: part }));
    }
    if (model) pendingModel.current = model;
  }, [dataLoading, deviceCategories, searchParams]);

  // Resolve brand slug once brand list loads for the device category
  useEffect(() => {
    if (!brandSearch || brands.length === 0 || form.brandSlug) return;
    const match = brands.find(
      (b) => b.name.toLowerCase() === brandSearch.toLowerCase(),
    );
    if (match) {
      setForm((f) => ({
        ...f,
        brand: match.name,
        brandSlug: match.slug,
      }));
    }
  }, [brands, brandSearch, form.brandSlug]);

  // Apply pending model after models load for the selected brand
  useEffect(() => {
    if (!form.brandSlug || !pendingModel.current || models.length === 0) return;
    const wanted = pendingModel.current;
    const match = models.find(
      (m) => m.name.toLowerCase() === wanted.toLowerCase(),
    );
    if (match) {
      setForm((f) => ({
        ...f,
        deviceModel: match.name,
        modelNumber: match.modelNumber || "",
      }));
      setModelSearch(match.name);
    } else {
      setForm((f) => ({ ...f, deviceModel: wanted }));
      setModelSearch(wanted);
    }
    pendingModel.current = null;
  }, [models, form.brandSlug]);

  // Resolve part-type slug/label once part types load
  useEffect(() => {
    if (!form.partType || partTypes.length === 0) return;
    const match = partTypes.find(
      (p) =>
        p.value.toLowerCase() === form.partType.toLowerCase() ||
        p.label.toLowerCase() === form.partType.toLowerCase(),
    );
    if (match && form.partType !== match.value) {
      setForm((f) => ({ ...f, partType: match.value }));
      setPartTypeSearch(match.label);
    } else if (match) {
      setPartTypeSearch(match.label);
    }
  }, [partTypes, form.partType]);

  // Fetch all static data on mount
  useEffect(() => {
    const checkPhone = async () => {
      const next = `/technician/products/new${
        searchParams.toString() ? `?${searchParams.toString()}` : ""
      }`;
      if (!isLoggedInClient()) {
        router.replace(`/login?next=${encodeURIComponent(next)}`);
        return;
      }
      try {
        const res = await authFetch("/api/auth/verify/status");
        const data = await res.json().catch(() => ({}));
        if (res.status === 401) {
          router.replace(`/login?next=${encodeURIComponent(next)}`);
          return;
        }
        if (!res.ok) {
          setPhoneGate("blocked");
          return;
        }
        if (!data.phoneVerified) {
          setPhoneGate("blocked");
          return;
        }
        setPhoneGate("ok");
      } catch {
        setPhoneGate("blocked");
      }
    };
    void checkPhone();
  }, [router, searchParams]);

  // Fetch device types + conditions on mount; part types load per device
  useEffect(() => {
    const fetchStaticData = async () => {
      setDataLoading(true);
      try {
        const [categoriesRes, conditionsRes] = await Promise.all([
          fetch("/api/device-categories"),
          fetch("/api/conditions"),
        ]);

        if (categoriesRes.ok) {
          const data = await categoriesRes.json();
          setDeviceCategories(data.categories || []);
        }

        if (conditionsRes.ok) {
          const data = await conditionsRes.json();
          setConditions(data.conditions || []);
          if (data.conditions?.length > 0) {
            setForm((f) => ({ ...f, condition: data.conditions[0].value }));
          }
        }
      } catch (err) {
        setError("Failed to load form options");
      } finally {
        setDataLoading(false);
      }
    };

    fetchStaticData();
  }, []);

  // Part categories for selected device (device-scoped + global fallbacks)
  useEffect(() => {
    if (!form.deviceCategory) {
      setPartTypes([]);
      return;
    }

    let cancelled = false;
    fetch(
      `/api/categories?device=${encodeURIComponent(form.deviceCategory)}`,
    )
      .then((res) => res.json())
      .then((data) => {
        if (cancelled) return;
        const mappedPartTypes =
          data.categories?.map((cat: any) => ({
            value: cat.slug,
            label: cat.name,
            icon: cat.icon,
          })) || [];
        setPartTypes(mappedPartTypes);
        setForm((f) => {
          if (
            f.partType &&
            !mappedPartTypes.some((pt: PartType) => pt.value === f.partType)
          ) {
            setPartTypeSearch("");
            return { ...f, partType: "" };
          }
          return f;
        });
      })
      .catch(() => {
        if (!cancelled) setPartTypes([]);
      });

    return () => {
      cancelled = true;
    };
  }, [form.deviceCategory]);

  // Fetch brands when category is selected
  useEffect(() => {
    if (form.deviceCategory) {
      fetch(`/api/categories/${form.deviceCategory}/brands?includeModels=false`)
        .then((res) => res.json())
        .then((data) => setBrands(data.brands || []))
        .catch(() => setError("Failed to load brands"));
    }
  }, [form.deviceCategory]);

  // Fetch models when brand is selected
  useEffect(() => {
    if (form.brandSlug && form.deviceCategory) {
      fetch(
        `/api/categories/${form.deviceCategory}/brands/${form.brandSlug}/models`,
      )
        .then((res) => res.json())
        .then((data) => setModels(data.models || []))
        .catch(() => setError("Failed to load models"));
    } else {
      setModels([]);
      setForm((f) => ({ ...f, deviceModel: "", modelNumber: "" }));
    }
  }, [form.brandSlug, form.deviceCategory]);

  const handleBrandSelect = useCallback((brand: Brand) => {
    setForm((f) => ({ ...f, brand: brand.name, brandSlug: brand.slug }));
    setBrandSearch(brand.name);
    setShowBrandDropdown(false);
    setModelSearch("");
    setForm((f) => ({ ...f, deviceModel: "", modelNumber: "" }));
  }, []);

  const handleModelSelect = useCallback((model: Model) => {
    setForm((f) => ({
      ...f,
      deviceModel: model.name,
      modelNumber: model.modelNumber || "",
      name: model.name,
    }));
    setModelSearch(model.name);
  }, []);

  const handlePartTypeSelect = useCallback((partType: PartType) => {
    setForm((f) => ({ ...f, partType: partType.value }));
    setPartTypeSearch(partType.label);
    setShowPartTypeDropdown(false);
  }, []);

  const filteredBrands = useCallback(
    () =>
      brands.filter((b) =>
        b.name.toLowerCase().includes(brandSearch.toLowerCase()),
      ),
    [brands, brandSearch],
  )();

  const filteredPartTypes = useCallback(
    () =>
      partTypes.filter((pt) =>
        pt.label.toLowerCase().includes(partTypeSearch.toLowerCase()),
      ),
    [partTypes, partTypeSearch],
  )();

  const validateImage = (file: File): string | null => {
    if (!isAllowedImageFile(file)) {
      return "Only PNG, JPG, and WebP images are allowed";
    }
    if (file.size > MAX_IMAGE_SIZE) {
      return "Each image must be less than 5MB";
    }
    return null;
  };

  const handleImageChange = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const fileList = e.target.files;
      if (!fileList?.length) return;

      const picked = Array.from(fileList);
      try {
        e.target.value = "";
      } catch {
        // Drag-drop synthetic events may not allow value writes
      }

      setError("");
      setUploadError("");

      const remaining = MAX_IMAGES - images.length;
      if (remaining <= 0) {
        setError(`Maximum ${MAX_IMAGES} images allowed`);
        return;
      }

      const validFiles: File[] = [];
      for (const file of picked) {
        if (validFiles.length >= remaining) break;
        const reason = validateImage(file);
        if (reason) {
          setError(reason);
          continue;
        }
        validFiles.push(file);
      }

      if (validFiles.length === 0) return;

      const { urls, error: upErr } = await uploadImages(validFiles);
      if (upErr || urls.length === 0) {
        setError(upErr || "Failed to upload images. Please try again.");
        return;
      }

      setImages((prev) => [...prev, ...urls].slice(0, MAX_IMAGES));
    },
    [images.length, uploadImages, setUploadError],
  );

  const formDirty =
    Boolean(form.name || form.description || form.brand || form.partType) ||
    images.length > 0 ||
    Boolean(conditionAttributes && Object.keys(conditionAttributes.selections || {}).length);

  useEffect(() => {
    if (!formDirty || listedProduct) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [formDirty, listedProduct]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (loading || uploadingImages) return;
    setError("");
    setSuccess("");

    if (
      !form.deviceCategory ||
      !form.brand ||
      !form.deviceModel ||
      !form.partType ||
      !form.name ||
      !form.description ||
      !form.price
    ) {
      setError("Please fill in all required fields");
      return;
    }

    if (!isLoggedInClient()) {
      setError("Not authenticated");
      return;
    }

    if (uploadingImages) {
      setError("Please wait for image uploads to finish");
      return;
    }

    const uploadedImageUrls = images.filter(
      (url) =>
        url.startsWith("https://") ||
        url.startsWith("http://") ||
        url.startsWith("/uploads/"),
    );

    setLoading(true);

    try {
      const res = await authFetch("/api/technician/products", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          ...form,
          price: Number(form.price),
          images: uploadedImageUrls,
          conditionAttributes: conditionAttributes || null,
        }),
      });

      const data = await res.json();

      if (res.ok) {
        const created = data.product || {};
        setListedProduct({
          _id: created._id,
          slug: created.slug,
          name: created.name || form.name,
          brand: created.brand || form.brand,
          deviceModel: created.deviceModel || form.deviceModel,
          partType: created.partType || form.partType,
          price: Number(created.price ?? form.price),
        });
        setListedPending(created.status === "pending");
        setSuccess(
          created.status === "pending"
            ? "Listing submitted for review. Share it once it goes live, or send the link to buyers now."
            : "Product listed successfully. Share it with other technicians.",
        );
      } else if (data.code === "PHONE_UNVERIFIED") {
        setError(data.message || "Verify your phone before posting");
        setTimeout(() => router.push("/verify"), 800);
      } else {
        setError(data.message || "Failed to add product");
      }
    } catch (err) {
      setError("An error occurred. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  if (listedProduct) {
    const href = productPath(listedProduct);
    return (
      <div className="max-w-xl mx-auto py-8 px-3 sm:px-6">
        <Card padding="lg" className="space-y-5">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--brand)] mb-1">
              Listing created
            </p>
            <h1 className="text-2xl font-semibold text-[var(--ink)]">
              Share your part
            </h1>
            <p className="mt-2 text-sm text-[var(--muted)]">
              {success ||
                "Hey, I have listed this product on SparesX.com — check it out."}
            </p>
            {listedPending ? (
              <p className="mt-2 text-sm text-[var(--warning)]">
                This listing is waiting for approval. The public page may not
                appear in search until a moderator approves it.
              </p>
            ) : null}
          </div>
          <ShareListingPanel product={listedProduct} intent="listed" />
          <div className="flex flex-col sm:flex-row gap-2 pt-2">
            <Button
              size="lg"
              className="flex-1"
              onClick={() => router.push(href)}
            >
              View listing
            </Button>
            <Button
              size="lg"
              variant="secondary"
              className="flex-1"
              onClick={() => router.push("/technician/products")}
            >
              My listings
            </Button>
          </div>
          <Button
            type="button"
            variant="link"
            className="w-full"
            onClick={() => {
              window.location.assign("/technician/products/new");
            }}
          >
            List another part
          </Button>
        </Card>
      </div>
    );
  }

  if (phoneGate === "checking" || dataLoading) {
    return (
      <div className="max-w-3xl mx-auto py-8 px-3 sm:px-6 min-h-[50vh] flex items-center justify-center">
        <LoadingState label="Loading form options…" />
      </div>
    );
  }

  if (phoneGate === "blocked") {
    return (
      <div className="max-w-lg mx-auto py-16 px-4 text-center">
        <h1 className="text-2xl font-semibold text-[var(--ink)] mb-2">
          Verify your phone first
        </h1>
        <p className="text-sm text-[var(--muted)] mb-6">
          You must verify your mobile number before posting a listing.
        </p>
        <Button size="lg" onClick={() => router.push("/verify")}>
          Go to verification
        </Button>
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto py-4 sm:py-6 lg:py-8 px-3 sm:px-6">
      <PageHeader
        title="Add New Product"
        description="List your device parts for sale"
      />

      <Card padding="lg">
      <form onSubmit={handleSubmit} className="space-y-6">
        {error ? <Alert tone="danger">{error}</Alert> : null}
        {success ? <Alert tone="success">{success}</Alert> : null}

        {/* Step 1: Device Category Selection */}
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 rounded-full bg-[var(--brand)] text-[var(--primary-foreground)] flex items-center justify-center text-xs font-bold">
              1
            </div>
            <label className="text-sm font-semibold text-[var(--ink-secondary)]">
              Select Device Category <span className="text-[var(--danger)]">*</span>
            </label>
          </div>
          <div className="overflow-x-auto scrollbar-hide">
            <div className="flex gap-2 min-w-min pb-1">
              {deviceCategories.map((cat) => (
                <button
                  key={cat.value}
                  type="button"
                  onClick={() => {
                    setPartTypeSearch("");
                    setConditionAttributes(null);
                    setForm((f) => ({
                      ...f,
                      deviceCategory: cat.value,
                      brand: "",
                      brandSlug: "",
                      deviceModel: "",
                      modelNumber: "",
                      partType: "",
                      description: "",
                    }));
                  }}
                  className={`px-4 py-3 rounded-[var(--radius)] border-2 transition-all duration-200 font-medium capitalize text-center flex-shrink-0 min-w-max w-28 active:scale-95 ${
                    form.deviceCategory === cat.value
                      ? "border-[var(--brand)] bg-[var(--brand)] text-[var(--primary-foreground)] shadow-[var(--shadow-sm)] hover:bg-[var(--brand-hover)] hover:border-[var(--brand-hover)]"
                      : "border-[var(--border-strong)] bg-[var(--surface)] text-[var(--ink-secondary)] hover:border-[var(--brand)] hover:bg-[var(--brand-soft)] shadow-[var(--shadow-sm)]"
                  }`}
                >
                  <div className="text-base mb-1">{cat.icon}</div>
                  <div className="text-xs font-semibold leading-tight">
                    {cat.label}
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Step 2: Device Details (Brand & Model) */}
        {form.deviceCategory && (
          <div className="relative z-20 p-6 bg-[var(--brand-soft)] rounded-[var(--radius)] border-2 border-[var(--brand-muted)] space-y-4 animate-in fade-in slide-in-from-top-2 duration-300">
            <div className="flex items-center gap-2">
              <div className="w-6 h-6 rounded-full bg-[var(--brand)] text-[var(--primary-foreground)] flex items-center justify-center text-xs font-bold">
                2
              </div>
              <h3 className="text-sm font-semibold text-[var(--brand-hover)]">
                Choose Brand & Model
              </h3>
            </div>

            {/* Brand field + side tip (tip sits to the right of the input) */}
            <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:gap-3">
              <div
                className={`relative min-w-0 flex-1 ${showBrandDropdown ? "z-30" : ""}`}
              >
                <Field label="Brand" required>
                <Input
                  type="text"
                  placeholder="Search brand..."
                  value={brandSearch}
                  onChange={(e) => {
                    setBrandSearch(e.target.value);
                    setShowBrandDropdown(true);
                  }}
                  onFocus={() => {
                    if (form.brand) {
                      setForm((f) => ({
                        ...f,
                        brand: "",
                        brandSlug: "",
                        deviceModel: "",
                        modelNumber: "",
                      }));
                      setBrandSearch("");
                      setModelSearch("");
                    }
                    setShowBrandDropdown(true);
                  }}
                  onBlur={() =>
                    setTimeout(() => setShowBrandDropdown(false), 300)
                  }
                  required={!!form.deviceCategory}
                  autoComplete="off"
                />
                {form.brand && (
                  <Badge tone="brand" className="mt-2 bg-[var(--brand)] text-[var(--ink-inverse)]">
                    ✓ {form.brand}
                  </Badge>
                )}
                {showBrandDropdown && (
                  <div className="absolute left-0 right-0 top-full z-50 mt-1.5 max-h-80 overflow-y-auto border border-[var(--border-strong)] rounded-[var(--radius)] bg-[var(--surface)] shadow-[var(--shadow-lg)]">
                    {filteredBrands.length > 0 ? (
                      filteredBrands.map((brand) => (
                        <button
                          key={brand._id}
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            handleBrandSelect(brand);
                          }}
                          onClick={(e) => e.preventDefault()}
                          className="w-full px-4 py-3 text-left hover:bg-[var(--brand-soft)] active:bg-[var(--brand-muted)] transition font-medium text-[var(--ink-secondary)] border-b border-[var(--border)] last:border-b-0"
                        >
                          {brand.name}
                        </button>
                      ))
                    ) : (
                      <div className="px-4 py-2.5 text-[var(--muted)] text-center">
                        No brands found
                      </div>
                    )}
                  </div>
                )}
                </Field>
              </div>
              {!form.brand && (
                <p className="sm:mt-8 shrink-0 text-sm font-medium text-[var(--ink-secondary)] sm:max-w-[10.5rem] sm:pt-1">
                  👈 Choose a brand
                </p>
              )}
            </div>

            {/* Model selector + side tip */}
            {form.brand && (
              <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:gap-3 animate-in fade-in duration-200">
                <div className="relative z-20 min-w-0 flex-1">
                  <ModelSelector
                    models={models}
                    value={form.deviceModel}
                    searchValue={modelSearch}
                    onSearchChange={setModelSearch}
                    onSelect={handleModelSelect}
                    brandSlug={form.brandSlug}
                    category={form.deviceCategory}
                    onModelsUpdated={setModels}
                    required
                  />
                </div>
                {!form.deviceModel && (
                  <p className="sm:mt-8 shrink-0 text-sm font-medium text-[var(--ink-secondary)] sm:max-w-[10.5rem] sm:pt-1">
                    👈 Select a model
                  </p>
                )}
              </div>
            )}
          </div>
        )}

        {!form.deviceCategory && (
          <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
            <p className="text-sm font-medium text-[var(--muted)]">
              👈 Select a device category to get started
            </p>
          </div>
        )}

        {/* Step 3: Product Details (only show after device is fully selected) */}
        {form.deviceCategory && form.brand && form.deviceModel && (
          <>
            <div className="border-t-2 border-[var(--border)] pt-6 animate-in fade-in slide-in-from-bottom-2 duration-300">
              <div className="flex items-center gap-2 mb-4">
                <div className="w-6 h-6 rounded-full bg-[var(--ink-secondary)] text-[var(--primary-foreground)] flex items-center justify-center text-xs font-bold">
                  3
                </div>
                <h3 className="text-sm font-semibold text-[var(--ink-secondary)]">
                  Product Details
                </h3>
              </div>

              {/* Product Name (Auto-populated) */}
              <Field
                label="Product Name"
                required
                hint="💡 Auto-populated from model selection"
              >
                <Input
                  type="text"
                  placeholder="e.g., iPhone 15 Pro Screen"
                  value={form.name}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, name: e.target.value }))
                  }
                  required
                />
              </Field>

              {/* Part Type */}
              <div className="mt-4">
                <Field label="Part Type" required className="relative">
                  <Input
                    type="text"
                    placeholder="Search part type (e.g., Screen, Battery, Camera)..."
                    value={partTypeSearch}
                    onChange={(e) => {
                      const value = e.target.value;
                      setPartTypeSearch(value);
                      setShowPartTypeDropdown(true);
                      // Clear stale selection when the typed label no longer matches
                      setForm((f) => {
                        if (!f.partType) return f;
                        const selectedLabel =
                          partTypes.find((p) => p.value === f.partType)
                            ?.label || f.partType;
                        if (
                          value.trim().toLowerCase() ===
                          selectedLabel.toLowerCase()
                        ) {
                          return f;
                        }
                        return { ...f, partType: "" };
                      });
                    }}
                    onFocus={() => setShowPartTypeDropdown(true)}
                    onBlur={() =>
                      setTimeout(() => setShowPartTypeDropdown(false), 300)
                    }
                  />
                  {form.partType && (
                    <Badge tone="brand" className="mt-2 bg-[var(--brand-hover)] text-[var(--ink-inverse)]">
                      ✓{" "}
                      {partTypes.find((p) => p.value === form.partType)?.label}
                    </Badge>
                  )}
                  {showPartTypeDropdown && (
                    <div className="absolute left-0 right-0 top-full z-50 mt-1.5 max-h-64 overflow-y-auto border border-[var(--border-strong)] rounded-[var(--radius)] bg-[var(--surface)] shadow-[var(--shadow-md)]">
                      {filteredPartTypes.length > 0 ? (
                        filteredPartTypes.map((partType) => (
                          <button
                            key={partType.value}
                            type="button"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              handlePartTypeSelect(partType);
                            }}
                            onClick={(e) => e.preventDefault()}
                            className="w-full px-4 py-2.5 text-left hover:bg-[var(--brand-soft)] active:bg-[var(--brand-muted)] transition font-medium text-[var(--ink-secondary)] flex items-center gap-3 border-b border-[var(--border)] last:border-b-0"
                          >
                            <span className="text-lg">{partType.icon}</span>
                            {partType.label}
                          </button>
                        ))
                      ) : (
                        <div className="px-4 py-2.5 text-[var(--muted)] text-center">
                          No part types found
                        </div>
                      )}
                    </div>
                  )}
                </Field>
              </div>

              {/* Condition form + description generator */}
              {form.partType ? (
                <div className="mt-4">
                  <ConditionDescriptionBuilder
                    deviceCategory={form.deviceCategory}
                    partType={form.partType}
                    brand={form.brand}
                    deviceModel={form.deviceModel}
                    partTypeLabel={
                      partTypes.find((p) => p.value === form.partType)?.label
                    }
                    description={form.description}
                    attributes={conditionAttributes}
                    onAttributesChange={setConditionAttributes}
                    onDescriptionChange={(description) =>
                      setForm((f) => ({ ...f, description }))
                    }
                  />
                </div>
              ) : (
                <Field label="Description" required className="mt-4">
                  <Textarea
                    placeholder="Select a part type first, or describe the product here…"
                    value={form.description}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, description: e.target.value }))
                    }
                    className="h-32 resize-none"
                    required
                  />
                </Field>
              )}

              {/* Price & Condition */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
                <Field label="Price (₹)" required>
                  <Input
                    type="number"
                    placeholder="0"
                    value={form.price}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, price: e.target.value }))
                    }
                    required
                  />
                  <PriceSuggestHint
                    brand={form.brand}
                    partType={form.partType}
                    deviceModel={form.deviceModel}
                    condition={form.condition}
                    onApplyMedian={(median) =>
                      setForm((f) => ({ ...f, price: String(median) }))
                    }
                  />
                  <label className="mt-3 flex items-center gap-2 cursor-pointer select-none">
                    <Checkbox
                      checked={form.priceNegotiable}
                      onChange={(e) =>
                        setForm((f) => ({
                          ...f,
                          priceNegotiable: e.target.checked,
                        }))
                      }
                    />
                    <span className="text-sm text-[var(--ink-secondary)]">
                      Price is negotiable
                    </span>
                  </label>
                </Field>

                <Field label="Condition" required>
                  <Select
                    value={form.condition}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, condition: e.target.value }))
                    }
                  >
                    {conditions.map((cond) => (
                      <option key={cond.value} value={cond.value}>
                        {cond.label}
                      </option>
                    ))}
                  </Select>
                </Field>
              </div>

              {/* Image Upload */}
              <div className="mt-4">
                <label className="block text-sm font-semibold text-[var(--ink-secondary)] mb-3">
                  Product Images (Max {MAX_IMAGES})
                </label>

                {/* Drag and Drop Zone */}
                <div
                  onDragEnter={() => setDragActive(true)}
                  onDragLeave={() => setDragActive(false)}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragActive(true);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragActive(false);
                    const dt = e.dataTransfer.files;
                    if (!dt?.length) return;
                    handleImageChange({
                      target: {
                        files: dt,
                        value: "",
                      },
                    } as unknown as React.ChangeEvent<HTMLInputElement>);
                  }}
                  className={`relative border-2 border-dashed rounded-[var(--radius)] p-8 transition-all duration-300 cursor-pointer ${
                    dragActive
                      ? "border-[var(--brand)] bg-[var(--brand-soft)] shadow-[var(--shadow-md)] scale-105"
                      : "border-[var(--border-strong)] bg-[var(--surface-2)] hover:border-[var(--brand)] hover:bg-[var(--brand-soft)]"
                  } ${uploadingImages ? "opacity-50 pointer-events-none" : ""}`}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    accept={IMAGE_UPLOAD_ACCEPT}
                    onChange={handleImageChange}
                    disabled={uploadingImages}
                    className="hidden"
                  />
                  <div
                    onClick={() => fileInputRef.current?.click()}
                    className="text-center"
                  >
                    <div className="flex justify-center mb-3">
                      <svg
                        className={`w-12 h-12 transition-all duration-300 ${
                          dragActive
                            ? "text-[var(--brand)] scale-110"
                            : "text-[var(--muted)]"
                        }`}
                        fill="none"
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={1.5}
                          d="M12 16.5V9.75m0 0l3 3m-3-3l-3 3M6.75 19.5a4.5 4.5 0 01-1.41-8.775 5.25 5.25 0 0110.233-2.33A3 3 0 0116.5 19.5H6.75z"
                        />
                      </svg>
                    </div>
                    <p className="text-sm font-semibold text-[var(--ink-secondary)]">
                      {dragActive
                        ? "Drop images here"
                        : "Drag images here or click to browse"}
                    </p>
                    <p className="text-xs text-[var(--muted)] mt-1">
                      PNG, JPG, WebP up to 5MB each ({images.length}/
                      {MAX_IMAGES})
                    </p>
                  </div>
                </div>

                {/* Camera and Gallery Buttons for Mobile */}
                <div className="mt-4 flex gap-3 sm:hidden">
                  <input
                    type="file"
                    accept={IMAGE_UPLOAD_ACCEPT}
                    capture="environment"
                    onChange={handleImageChange}
                    className="hidden"
                    id="cameraInput"
                  />
                  <label
                    htmlFor="cameraInput"
                    className="flex-1 bg-[var(--brand)] text-[var(--primary-foreground)] py-2.5 rounded-[var(--radius)] font-semibold hover:bg-[var(--brand-hover)] hover:shadow-[var(--shadow-md)] transition-all duration-200 cursor-pointer text-center flex items-center justify-center gap-2"
                  >
                    <svg
                      className="w-5 h-5"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.222A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.222A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z"
                      />
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M15 13a3 3 0 11-6 0 3 3 0 016 0z"
                      />
                    </svg>
                    Take Photo
                  </label>
                </div>

                {/* Image Preview Grid and Confirmation */}
                {images.length > 0 && (
                  <div className="mt-4 animate-in fade-in zoom-in duration-300">
                    {/* Confirmation Message */}
                    <div className="mb-4 p-3 sm:p-4 bg-[var(--success-soft)] border-l-4 border-[var(--success)] rounded-[var(--radius)]">
                      <p className="text-sm font-semibold text-[var(--success)] flex items-center gap-2">
                        <svg
                          className="w-5 h-5"
                          fill="currentColor"
                          viewBox="0 0 20 20"
                        >
                          <path
                            fillRule="evenodd"
                            d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z"
                            clipRule="evenodd"
                          />
                        </svg>
                        {images.length} image
                        {images.length !== 1 ? "s" : ""} uploaded
                      </p>
                    </div>

                    <p className="text-sm font-semibold text-[var(--ink-secondary)] mb-3">
                      Uploaded Images ({images.length}/{MAX_IMAGES})
                    </p>
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                      {images.map((image, idx) => (
                        <div
                          key={idx}
                          className="relative group animate-in fade-in zoom-in duration-300"
                        >
                          <div className="aspect-square bg-[var(--surface-3)] rounded-[var(--radius)] overflow-hidden shadow-[var(--shadow-sm)]">
                            <img
                              src={image}
                              alt={`Preview ${idx + 1}`}
                              className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-300"
                            />
                          </div>
                          <IconButton
                            type="button"
                            variant="danger"
                            size="sm"
                            onClick={() => {
                              setImages((prev) =>
                                prev.filter((_, i) => i !== idx),
                              );
                            }}
                            className="absolute top-1 right-1 rounded-full opacity-100 sm:opacity-0 sm:group-hover:opacity-100 shadow-[var(--shadow-md)]"
                            aria-label="Remove image"
                          >
                            <svg
                              className="w-4 h-4"
                              fill="currentColor"
                              viewBox="0 0 20 20"
                            >
                              <path
                                fillRule="evenodd"
                                d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z"
                                clipRule="evenodd"
                              />
                            </svg>
                          </IconButton>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {(uploadingImages || uploadError) && (
                  <div className="mt-4 space-y-2">
                    {uploadingImages && (
                      <p className="text-sm text-[var(--brand)] font-semibold">
                        Uploading images…
                      </p>
                    )}
                    {uploadError && (
                      <p className="text-sm text-[var(--danger)] font-medium">
                        {uploadError}
                      </p>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Submit Button */}
            <Button
              type="submit"
              disabled={loading || uploadingImages}
              loading={loading || uploadingImages}
              size="lg"
              className="w-full mt-2"
            >
              {uploadingImages
                ? "Uploading Images..."
                : loading
                  ? "Adding Product..."
                  : "Add Product"}
            </Button>
          </>
        )}

      </form>
      </Card>
    </div>
  );
}
