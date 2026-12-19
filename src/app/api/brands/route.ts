import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db/connect";
import { CategoryBrand } from "@/lib/models/CategoryBrand";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const includeModels = searchParams.get("includeModels") !== "false";

    await connectDB();

    const brands = await CategoryBrand.find({ isActive: true })
      .select(includeModels ? "name slug logo models" : "name slug logo")
      .sort({ name: 1, slug: 1 })
      .lean();

    const uniqueBrands: typeof brands = [];
    const seen = new Set<string>();
    for (const brand of brands) {
      const key = brand.name.trim().toLowerCase();
      if (seen.has(key)) {
        if (includeModels) {
          const existing = uniqueBrands.find(
            (item) => item.name.trim().toLowerCase() === key,
          );
          if (existing) {
            const models = [...(existing.models || [])];
            const modelKeys = new Set(
              models.map(
                (model) =>
                  `${model.name}::${model.modelNumber || ""}`.toLowerCase(),
              ),
            );
            for (const model of brand.models || []) {
              const modelKey =
                `${model.name}::${model.modelNumber || ""}`.toLowerCase();
              if (modelKeys.has(modelKey)) continue;
              modelKeys.add(modelKey);
              models.push(model);
            }
            existing.models = models;
          }
        }
        continue;
      }
      seen.add(key);
      uniqueBrands.push(brand);
    }

    return NextResponse.json({ brands: uniqueBrands }, { status: 200 });
  } catch (error: unknown) {
    console.error("[brands]", error);
    return NextResponse.json(
      { error: "Failed to fetch brands" },
      { status: 500 },
    );
  }
}
