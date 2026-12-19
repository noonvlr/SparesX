import { NextRequest, NextResponse } from "next/server";
import { put } from "@vercel/blob";
import { promises as fs } from "fs";
import path from "path";
import {
  checkRateLimitAsync,
  clientIpFromRequest,
} from "@/lib/security/authRateLimit";

const MAX_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/gif",
]);

/**
 * Unauthenticated avatar upload used only during account creation.
 * Tight IP rate limit; one image per request.
 */
export async function POST(req: NextRequest) {
  try {
    const ip = clientIpFromRequest(req);
    const rate = await checkRateLimitAsync({
      key: `register-avatar:${ip}`,
      limit: 8,
      windowMs: 60 * 60 * 1000,
    });
    if (!rate.ok) {
      return NextResponse.json(
        { error: "Too many uploads. Try again later." },
        { status: 429 },
      );
    }

    const formData = await req.formData();
    const files = formData
      .getAll("files")
      .filter((f): f is File => f instanceof File);

    if (files.length !== 1) {
      return NextResponse.json(
        { error: "Upload one profile photo" },
        { status: 400 },
      );
    }

    const file = files[0];
    const mime = (file.type || "").toLowerCase();
    if (mime && !ALLOWED_MIME.has(mime)) {
      return NextResponse.json(
        { error: "Only JPEG, PNG, WebP, or GIF images are allowed" },
        { status: 400 },
      );
    }
    if (file.size > MAX_BYTES) {
      return NextResponse.json(
        { error: "Each image must be 5MB or smaller" },
        { status: 400 },
      );
    }

    const token = process.env.BLOB_READ_WRITE_TOKEN;
    const uploadsDir = path.join(process.cwd(), "public", "uploads");
    const isDevelopment = process.env.NODE_ENV === "development";
    const useLocalStorage = isDevelopment || !token;

    if (!isDevelopment && !token) {
      return NextResponse.json(
        {
          error:
            "Image storage is not configured. Please contact support (missing BLOB_READ_WRITE_TOKEN).",
        },
        { status: 503 },
      );
    }

    if (useLocalStorage) {
      await fs.mkdir(uploadsDir, { recursive: true });
    }

    const { sniffImageMime, isHeicLike } = await import(
      "@/lib/images/sniffImage"
    );
    const ab = await file.arrayBuffer();
    const raw = Buffer.from(new Uint8Array(ab));
    if (isHeicLike(raw)) {
      return NextResponse.json(
        {
          error:
            "HEIC/HEIF photos are not supported. Export or share as JPEG.",
        },
        { status: 400 },
      );
    }
    const sniffed = sniffImageMime(raw);
    if (!sniffed) {
      return NextResponse.json(
        { error: "File content is not a valid JPEG, PNG, WebP, or GIF image" },
        { status: 400 },
      );
    }

    let optimized: { buffer: Buffer; contentType: string; ext: string };
    try {
      const { optimizeUploadImage } = await import(
        "@/lib/images/optimizeUpload"
      );
      optimized = await optimizeUploadImage(raw, sniffed);
    } catch {
      const ext =
        sniffed === "image/png"
          ? "png"
          : sniffed === "image/gif"
            ? "gif"
            : sniffed === "image/webp"
              ? "webp"
              : "jpg";
      optimized = { buffer: raw, contentType: sniffed, ext };
    }

    const safeName = `${Date.now()}-reg-${Math.random()
      .toString(36)
      .slice(2, 8)}.${optimized.ext}`;
    let url: string;
    if (useLocalStorage) {
      await fs.writeFile(path.join(uploadsDir, safeName), optimized.buffer);
      url = `/uploads/${safeName}`;
    } else {
      const blob = await put(safeName, optimized.buffer, {
        access: "public",
        addRandomSuffix: true,
        token,
        contentType: optimized.contentType,
      });
      url = blob.url;
    }

    return NextResponse.json({ urls: [url] }, { status: 200 });
  } catch (error) {
    console.error("[register-avatar]", error);
    return NextResponse.json(
      { error: "Failed to upload image" },
      { status: 500 },
    );
  }
}
