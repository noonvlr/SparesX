import { NextResponse } from "next/server";
import { buildLlmsTxt } from "@/lib/agent/llms";
import { applyDiscoveryHeaders } from "@/lib/agent/headers";

export const dynamic = "force-dynamic";

export async function GET() {
  const body = await buildLlmsTxt();
  const response = new NextResponse(body, {
    status: 200,
    headers: {
      "Content-Type": "text/plain; charset=UTF-8",
      "Cache-Control": "public, max-age=300",
    },
  });
  applyDiscoveryHeaders(response.headers, "/");
  return response;
}
