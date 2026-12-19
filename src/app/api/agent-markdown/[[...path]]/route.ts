import { NextRequest, NextResponse } from "next/server";
import { renderAgentMarkdown } from "@/lib/agent/markdown";
import { applyDiscoveryHeaders } from "@/lib/agent/headers";

export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ path?: string[] }> },
) {
  const segments = (await params).path || [];
  const path =
    segments.length === 0 || (segments.length === 1 && segments[0] === "index")
      ? "/"
      : `/${segments.join("/")}`;
  const rendered = await renderAgentMarkdown(path, req.nextUrl.origin);
  const response = new NextResponse(rendered.body, { status: rendered.status });
  applyDiscoveryHeaders(response.headers, path, { markdown: true });
  response.headers.set(
    "X-Markdown-Tokens",
    String(Math.max(1, Math.ceil(rendered.body.length / 4))),
  );
  response.headers.set("Cache-Control", "public, max-age=60");
  return response;
}
