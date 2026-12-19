import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db/connect";
import { Product } from "@/lib/models/Product";
import { isAuthError, requireUser } from "@/lib/auth/requireUser";
import { getOrCreateSiteSettings } from "@/lib/models/SiteSettings";
import { sanitizeListingImageUrls } from "@/lib/security/allowedImageUrl";
import { normalizeCondition } from "@/lib/products/createListing";
import { rejectIfPublicContactInfo } from "@/lib/privacy/contactInfo";

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireUser(req);
  if (isAuthError(auth)) return auth;
  if (auth.role !== "technician") {
    return NextResponse.json({ message: "Forbidden" }, { status: 403 });
  }
  const { id } = await params;
  const body = await req.json();
  const {
    name,
    description,
    price,
    category,
    condition,
    images,
    conditionAttributes,
    deviceCategory,
    brand,
    deviceModel,
    modelNumber,
    partType,
    priceNegotiable,
  } = body;
  await connectDB();
  const product = await Product.findOne({ _id: id, technician: auth.id });
  if (!product) {
    return NextResponse.json({ message: "Product not found" }, { status: 404 });
  }

  if (product.status === "sold") {
    return NextResponse.json(
      { message: "Sold listings cannot be edited. Relist first." },
      { status: 400 },
    );
  }

  if (conditionAttributes !== undefined) {
    const { validateConditionAttributes } = await import(
      "@/lib/products/condition-desc"
    );
    const validated = validateConditionAttributes(conditionAttributes, {
      strictConflicts: true,
    });
    if (!validated.ok) {
      return NextResponse.json(
        {
          message: validated.errors[0] || "Invalid condition attributes",
          code: "INVALID_CONDITION_ATTRIBUTES",
          details: validated.errors,
        },
        { status: 400 },
      );
    }
    product.conditionAttributes = validated.value;
  }

  const prev = {
    name: product.name,
    description: product.description,
    price: product.price,
    category: product.category,
    condition: product.condition,
    deviceCategory: product.deviceCategory,
    brand: product.brand,
    deviceModel: product.deviceModel,
    modelNumber: product.modelNumber,
    partType: product.partType,
    priceNegotiable: Boolean(product.priceNegotiable),
    images: [...(product.images || [])],
  };

  const contactError = rejectIfPublicContactInfo([
    typeof name === "string" ? name : product.name,
    typeof description === "string" ? description : product.description,
  ]);
  if (contactError) {
    return NextResponse.json({ message: contactError }, { status: 400 });
  }

  if (typeof name === "string" && name.trim()) product.name = name.trim();
  if (typeof description === "string" && description.trim()) {
    product.description = description.trim();
  }
  if (price !== undefined && price !== null && price !== "") {
    const nextPrice = Number(price);
    if (!Number.isFinite(nextPrice) || nextPrice < 0) {
      return NextResponse.json(
        { message: "Enter a valid price" },
        { status: 400 },
      );
    }
    product.price = nextPrice;
  }
  if (typeof category === "string" && category.trim()) {
    product.category = category.trim();
  }
  if (condition !== undefined && condition !== null && condition !== "") {
    const normalized = normalizeCondition(String(condition));
    if (!normalized) {
      return NextResponse.json(
        { message: "Invalid condition" },
        { status: 400 },
      );
    }
    product.condition = normalized;
  }
  if (typeof deviceCategory === "string" && deviceCategory.trim()) {
    product.deviceCategory = deviceCategory.trim().toLowerCase();
  }
  if (typeof brand === "string" && brand.trim()) {
    product.brand = brand.trim();
  }
  if (typeof deviceModel === "string" && deviceModel.trim()) {
    product.deviceModel = deviceModel.trim();
  }
  if (modelNumber !== undefined) {
    product.modelNumber = String(modelNumber || "").trim();
  }
  if (typeof partType === "string" && partType.trim()) {
    product.partType = partType.trim();
  }
  if (typeof priceNegotiable === "boolean") {
    product.priceNegotiable = priceNegotiable;
  }
  if (images !== undefined) {
    product.images = sanitizeListingImageUrls(images);
  }

  const catalogChanged =
    prev.deviceCategory !== product.deviceCategory ||
    prev.brand !== product.brand ||
    prev.partType !== product.partType;
  if (catalogChanged) {
    const { resolveCatalogRefs } = await import("@/lib/catalog/resolveRefs");
    const refs = await resolveCatalogRefs({
      deviceCategory: product.deviceCategory,
      brand: product.brand,
      partType: product.partType,
    });
    product.deviceTypeId = refs.deviceTypeId || null;
    product.brandId = refs.brandId || null;
    product.partCategoryId = refs.partCategoryId || null;
  }

  const majorChanged =
    prev.name !== product.name ||
    prev.description !== product.description ||
    prev.price !== product.price ||
    prev.category !== product.category ||
    prev.condition !== product.condition ||
    prev.deviceCategory !== product.deviceCategory ||
    prev.brand !== product.brand ||
    prev.deviceModel !== product.deviceModel ||
    prev.partType !== product.partType ||
    prev.priceNegotiable !== Boolean(product.priceNegotiable) ||
    JSON.stringify(prev.images) !== JSON.stringify(product.images || []);

  const settings = await getOrCreateSiteSettings();
  const wasRejected = product.status === "rejected";
  if (wasRejected) {
    product.status = settings.requireListingApproval ? "pending" : "approved";
  } else if (majorChanged && product.status === "approved") {
    if (settings.requireListingApproval) {
      product.status = "pending";
    }
  }

  await product.save();

  try {
    const { revalidateListingCaches } = await import(
      "@/lib/products/revalidateListings"
    );
    revalidateListingCaches(product);
  } catch {
    // cache optional
  }

  if (product.status === "approved" && (majorChanged || wasRejected)) {
    const { notifySavedSearchesForProduct } = await import(
      "@/lib/saved-searches/match"
    );
    void notifySavedSearchesForProduct(product.toObject());
  }

  return NextResponse.json(
    {
      product,
      message: wasRejected
        ? product.status === "pending"
          ? "Listing updated and submitted for review"
          : "Listing updated and is live again"
        : product.status === "pending" && majorChanged
          ? "Listing updated and submitted for review"
          : "Product updated successfully",
    },
    { status: 200 },
  );
}
