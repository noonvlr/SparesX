import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db/connect";
import { RequestModel } from "@/lib/models/Request";
import { getOptionalUser } from "@/lib/auth/getOptionalUser";
import { isAuthError, requireUser } from "@/lib/auth/requireUser";
import { sanitizePublicContactInfo } from "@/lib/privacy/contactInfo";
import {
  normalizeRequestExpireDays,
  openRequestActiveFilter,
  requestExpiresAt,
} from "@/lib/requests/expiry";

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export async function GET(req: NextRequest) {
  try {
    await connectDB();
    const { searchParams } = new URL(req.url);
    const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10) || 1);
    const limit = Math.min(
      50,
      Math.max(1, parseInt(searchParams.get("limit") || "20", 10) || 20),
    );
    const status = searchParams.get("status") || "open";
    const search = searchParams.get("search");
    const category = searchParams.get("category");
    const brand = searchParams.get("brand");
    const deviceCategory = searchParams.get("deviceCategory");
    const mine = searchParams.get("mine") === "1";

    const payload = await getOptionalUser(req);

    if (mine) {
      if (!payload?.id) {
        return NextResponse.json(
          { message: "Login required to view your requests." },
          { status: 401 },
        );
      }
    }

    const query: Record<string, unknown> = {};
    const andClauses: Record<string, unknown>[] = [];
    if (mine && payload?.id) {
      query.userId = payload.id;
      if (status !== "all") query.status = status;
    } else {
      // Public board is open requests only — fulfilled/closed/all stay private.
      query.status = "open";
      andClauses.push(openRequestActiveFilter());
    }
    if (category?.trim()) {
      query.category = {
        $regex: escapeRegex(category.trim().slice(0, 80)),
        $options: "i",
      };
    }
    if (brand?.trim()) {
      query.brand = {
        $regex: escapeRegex(brand.trim().slice(0, 80)),
        $options: "i",
      };
    }
    if (deviceCategory) query.deviceCategory = deviceCategory.toLowerCase();

    if (search?.trim()) {
      const tokens = search
        .trim()
        .split(/[\s,]+/)
        .map((t) => t.trim())
        .filter((t) => t.length >= 2);

      const fields = [
        "description",
        "category",
        "brand",
        "deviceModel",
        "deviceCategory",
        "name",
      ] as const;

      // Every keyword must match at least one field (including description)
      if (tokens.length > 0) {
        andClauses.push(
          ...tokens.map((token) => ({
            $or: fields.map((field) => ({
              [field]: { $regex: escapeRegex(token), $options: "i" },
            })),
          })),
        );
      } else {
        andClauses.push({
          $or: fields.map((field) => ({
            [field]: { $regex: escapeRegex(search.trim()), $options: "i" },
          })),
        });
      }
    }

    if (andClauses.length > 0) {
      query.$and = andClauses;
    }

    const total = await RequestModel.countDocuments(query);
    const requests = await RequestModel.find(query)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean();

    let categoryFacets: { name: string; count: number }[] = [];
    if (!mine) {
      const { fetchOpenRequestCategoryFacets } = await import(
        "@/lib/requests/openRequests"
      );
      categoryFacets = await fetchOpenRequestCategoryFacets(12);
    }

    const sanitized = requests.map((item) => {
      const row = item as {
        email?: string;
        phone?: string;
        userId?: unknown;
      };
      const isOwner =
        !!payload?.id && String(row.userId) === String(payload.id);
      const isAdmin = payload?.role === "admin";
      if (isOwner || isAdmin || mine) {
        return item;
      }
      // Never expose email/phone on the public board. Authenticated sellers
      // get requesterId so they can open in-app chat (same pattern as listings).
      const { email, phone, userId, ...rest } = row as Record<
        string,
        unknown
      > & {
        email?: string;
        phone?: string;
        userId?: unknown;
      };
      const requesterId =
        payload?.id && userId ? String(userId) : undefined;
      return {
        ...rest,
        name:
          typeof rest.name === "string"
            ? sanitizePublicContactInfo(rest.name)
            : rest.name,
        description:
          typeof rest.description === "string"
            ? sanitizePublicContactInfo(rest.description)
            : rest.description,
        email: undefined,
        phone: undefined,
        userId: undefined,
        requesterId,
        canMessage: Boolean(requesterId),
        hasContact: Boolean(requesterId),
      };
    });

    return NextResponse.json(
      {
        requests: sanitized,
        total,
        page,
        pages: Math.ceil(total / limit),
        isAuthenticated: Boolean(payload),
        categoryFacets,
      },
      { status: 200 },
    );
  } catch (error) {
    return NextResponse.json(
      { message: "Failed to fetch requests.", requests: [], total: 0 },
      { status: 500 },
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireUser(req);
    if (isAuthError(auth)) {
      return NextResponse.json(
        { message: "Login required to submit a request." },
        { status: 401 },
      );
    }

    const {
      name,
      email,
      phone,
      category,
      brand,
      model,
      deviceModel,
      deviceCategory,
      description,
      expireAfterDays: expireAfterDaysRaw,
    } = await req.json();

    if (!name || !email || !category || !description) {
      return NextResponse.json(
        { message: "Name, email, category, and description are required." },
        { status: 400 },
      );
    }

    const { rejectIfPublicContactInfo } = await import(
      "@/lib/privacy/contactInfo"
    );
    const contactError = rejectIfPublicContactInfo([name, description]);
    if (contactError) {
      return NextResponse.json({ message: contactError }, { status: 400 });
    }

    const expireAfterDays = normalizeRequestExpireDays(expireAfterDaysRaw);
    const expiresAt = requestExpiresAt(expireAfterDays);

    const { checkRateLimitAsync, clientIpFromRequest } = await import(
      "@/lib/security/authRateLimit"
    );
    const ip = clientIpFromRequest(req);
    const rate = await checkRateLimitAsync({
      key: `request-post:${auth.id}:${ip}`,
      limit: 10,
      windowMs: 60 * 60 * 1000,
    });
    if (!rate.ok) {
      return NextResponse.json(
        { message: "Too many part requests. Try again later." },
        { status: 429 },
      );
    }

    await connectDB();
    const { User } = await import("@/lib/models/User");
    const { isProfileComplete } = await import("@/lib/auth/profileComplete");
    const poster = await User.findById(auth.id)
      .select("mobile whatsappNumber address pinCode city state")
      .lean();
    if (!poster || !isProfileComplete(poster)) {
      return NextResponse.json(
        {
          message:
            "Complete your profile with phone and address before posting a request.",
          code: "PROFILE_INCOMPLETE",
        },
        { status: 403 },
      );
    }
    const contactPhone = String(phone || poster.whatsappNumber || poster.mobile || "").trim();
    if (!contactPhone) {
      return NextResponse.json(
        { message: "Add a WhatsApp or mobile number before posting a request." },
        { status: 400 },
      );
    }
    const { resolveCatalogRefs } = await import("@/lib/catalog/resolveRefs");
    const catalogRefs = await resolveCatalogRefs({
      deviceCategory: deviceCategory || "",
      brand,
      partType: category,
    });

    const request = await RequestModel.create({
      name,
      email,
      phone: contactPhone,
      category,
      deviceCategory: deviceCategory || "",
      brand,
      deviceModel: deviceModel || model || "",
      description,
      status: "open",
      expireAfterDays,
      expiresAt,
      userId: auth.id,
      deviceTypeId: catalogRefs.deviceTypeId || null,
      brandId: catalogRefs.brandId || null,
      partCategoryId: catalogRefs.partCategoryId || null,
    });

    const { notifyOnPartRequestCreated } = await import(
      "@/lib/requests/notifySellers"
    );
    void notifyOnPartRequestCreated({
      requestId: String(request._id),
      requesterId: String(auth.id),
      category,
      brand,
      deviceModel: deviceModel || model || "",
      deviceCategory: deviceCategory || "",
      description,
      brandId: catalogRefs.brandId ? String(catalogRefs.brandId) : null,
      partCategoryId: catalogRefs.partCategoryId
        ? String(catalogRefs.partCategoryId)
        : null,
      deviceTypeId: catalogRefs.deviceTypeId
        ? String(catalogRefs.deviceTypeId)
        : null,
    });

    try {
      const { trackMarketplaceEvent } = await import("@/lib/analytics/events");
      void trackMarketplaceEvent({
        type: "request_created",
        brand: brand || undefined,
        partType: category || undefined,
        deviceModel: deviceModel || model || undefined,
      });
    } catch {
      // ignore
    }

    return NextResponse.json({ request }, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      { message: "Failed to submit request." },
      { status: 500 },
    );
  }
}
