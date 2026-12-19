import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db/connect";
import { Product } from "@/lib/models/Product";
import { isAuthError, requireUser } from "@/lib/auth/requireUser";

/**
 * Owner relists a sold product — back to approved and public browse.
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireUser(req);
  if (isAuthError(auth)) return auth;
  if (auth.role !== "technician") {
    return NextResponse.json({ message: "Forbidden" }, { status: 403 });
  }

  const { id } = await params;
  await connectDB();

  const product = await Product.findOne({ _id: id, technician: auth.id });
  if (!product) {
    return NextResponse.json({ message: "Product not found" }, { status: 404 });
  }

  if (product.status !== "sold") {
    return NextResponse.json(
      { message: "Only sold listings can be relisted" },
      { status: 400 },
    );
  }

  const soldVia = product.soldVia;
  const { getOrCreateSiteSettings } = await import(
    "@/lib/models/SiteSettings"
  );
  const settings = await getOrCreateSiteSettings();
  product.status = settings.requireListingApproval ? "pending" : "approved";
  product.soldVia = null;
  product.soldAt = null;
  await product.save();

  if (soldVia === "sparesx") {
    try {
      const { User } = await import("@/lib/models/User");
      await User.updateOne(
        { _id: auth.id, completedSales: { $gt: 0 } },
        { $inc: { completedSales: -1 } },
      );
      const { recomputeUserBadges } = await import("@/lib/badges/engine");
      void recomputeUserBadges(auth.id);
    } catch (err) {
      console.warn("[relist] completedSales rollback failed:", err);
    }
  }

  try {
    const { revalidateListingCaches } = await import(
      "@/lib/products/revalidateListings"
    );
    revalidateListingCaches(product);
  } catch {
    // cache optional
  }

  if (product.status === "approved") {
    const { notifySavedSearchesForProduct } = await import(
      "@/lib/saved-searches/match"
    );
    void notifySavedSearchesForProduct(product.toObject());
  }

  return NextResponse.json(
    {
      message:
        product.status === "pending"
          ? "Product submitted for re-approval"
          : "Product relisted",
      product: {
        _id: String(product._id),
        status: product.status,
        soldVia: product.soldVia,
        soldAt: product.soldAt,
      },
    },
    { status: 200 },
  );
}
