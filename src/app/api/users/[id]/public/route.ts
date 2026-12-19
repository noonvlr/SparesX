import { NextRequest, NextResponse } from "next/server";
import mongoose from "mongoose";
import { getOptionalUser } from "@/lib/auth/getOptionalUser";
import { fetchPublicProfile } from "@/lib/users/publicProfile";

/**
 * Public profile — never returns contact/PII fields
 * (email, mobile, whatsapp, address, pinCode, OTPs).
 */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;

    if (!id || !mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json({ message: "Invalid user id" }, { status: 400 });
    }

    const { searchParams } = new URL(req.url);
    const listingLimit = parseInt(searchParams.get("listingsLimit") || "24", 10);
    const listingSkip = parseInt(searchParams.get("listingsSkip") || "0", 10);
    const bundle = await fetchPublicProfile(id, {
      listingLimit: Number.isFinite(listingLimit) ? listingLimit : 24,
      listingSkip: Number.isFinite(listingSkip) ? listingSkip : 0,
    });
    if (!bundle) {
      return NextResponse.json({ message: "User not found" }, { status: 404 });
    }

    const viewer = await getOptionalUser(req);
    const viewerId = viewer?.id || null;

    return NextResponse.json(
      {
        profile: bundle.profile,
        listings: bundle.listings,
        meta: {
          isOwnProfile: viewerId === bundle.profile._id,
          listingCount: bundle.listingCount,
        },
      },
      { status: 200 },
    );
  } catch {
    return NextResponse.json(
      { message: "Failed to load profile" },
      { status: 500 },
    );
  }
}
