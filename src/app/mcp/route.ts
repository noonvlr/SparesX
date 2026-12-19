import { NextRequest, NextResponse } from "next/server";
import { handleMcpMessage } from "@/lib/agent/mcp";
import { mcpCorsHeaders } from "@/lib/agent/headers";
import { checkRateLimitAsync } from "@/lib/security/authRateLimit";

export const dynamic = "force-dynamic";

function clientIp(req: NextRequest): string {
  return (
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") ||
    "unknown"
  );
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: mcpCorsHeaders() });
}

export async function GET() {
  return NextResponse.json(
    {
      name: "sparesx",
      version: "1.0.0",
      transport: "streamable-http",
      endpoint: "/mcp",
    },
    { headers: mcpCorsHeaders() },
  );
}

export async function POST(req: NextRequest) {
  const rate = await checkRateLimitAsync({
    key: `mcp:${clientIp(req)}`,
    limit: 60,
    windowMs: 60_000,
  });
  if (!rate.ok) {
    return NextResponse.json(
      { jsonrpc: "2.0", id: null, error: { code: -32000, message: "Rate limited" } },
      { status: 429, headers: mcpCorsHeaders() },
    );
  }

  let payload: unknown;
  try {
    payload = await req.json();
  } catch {
    return NextResponse.json(
      { jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } },
      { status: 400, headers: mcpCorsHeaders() },
    );
  }

  const origin = req.nextUrl.origin;

  if (Array.isArray(payload)) {
    const replies = [];
    for (const item of payload) {
      if (!item || typeof item !== "object") continue;
      const reply = await handleMcpMessage(item as Record<string, unknown>, origin);
      if (reply) replies.push(reply);
    }
    return NextResponse.json(replies, { headers: mcpCorsHeaders() });
  }

  if (!payload || typeof payload !== "object") {
    return NextResponse.json(
      { jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } },
      { status: 400, headers: mcpCorsHeaders() },
    );
  }

  const reply = await handleMcpMessage(payload as Record<string, unknown>, origin);
  if (!reply) {
    return new NextResponse(null, { status: 202, headers: mcpCorsHeaders() });
  }
  return NextResponse.json(reply, { headers: mcpCorsHeaders() });
}
