import { AGENT_CONTENT_SIGNAL } from "@/lib/agent/constants";
import { markdownUrlForPath } from "@/lib/agent/accept";
import { SITE_URL, absoluteUrl } from "@/lib/seo/site";

export function discoveryLinkHeader(pathname: string): string {
  const markdownPath = markdownUrlForPath(pathname);
  return [
    `<${absoluteUrl("/llms.txt")}>; rel="describedby"; type="text/plain"`,
    `<${absoluteUrl(markdownPath)}>; rel="alternate"; type="text/markdown"`,
    `<${absoluteUrl("/.well-known/mcp/server-card.json")}>; rel="service-desc"; type="application/json"`,
  ].join(", ");
}

export function applyDiscoveryHeaders(
  headers: Headers,
  pathname: string,
  options?: { markdown?: boolean },
) {
  headers.set("Vary", mergeVary(headers.get("Vary"), "Accept"));
  headers.set("Link", discoveryLinkHeader(pathname));
  headers.set("Content-Signal", AGENT_CONTENT_SIGNAL);
  if (options?.markdown) {
    headers.set("Content-Type", "text/markdown; charset=UTF-8");
  }
}

export function mergeVary(current: string | null, value: string): string {
  const parts = String(current || "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  if (!parts.some((item) => item.toLowerCase() === value.toLowerCase())) {
    parts.push(value);
  }
  return parts.join(", ");
}

export function mcpCorsHeaders(): HeadersInit {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers":
      "Content-Type, Accept, MCP-Protocol-Version, Mcp-Session-Id",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Expose-Headers": "Mcp-Session-Id",
  };
}

export function siteOrigin(): string {
  return SITE_URL;
}
