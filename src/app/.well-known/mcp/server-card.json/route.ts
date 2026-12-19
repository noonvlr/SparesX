import { NextResponse } from "next/server";
import { mcpServerCard } from "@/lib/agent/mcp";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(mcpServerCard(), {
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Cache-Control": "public, max-age=3600",
    },
  });
}
