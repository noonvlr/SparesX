import { AGENT_MARKDOWN_HEADER, PRIVATE_AGENT_PREFIXES } from "@/lib/agent/constants";

function acceptQuality(accept: string, type: string): number | null {
  for (const part of accept.split(",")) {
    const bits = part.split(";").map((item) => item.trim());
    if ((bits[0] || "").toLowerCase() !== type) continue;
    let q = 1;
    for (const param of bits.slice(1)) {
      const match = /^q=([0-9.]+)$/i.exec(param);
      if (match) q = Number(match[1]);
    }
    return q;
  }
  return null;
}

export function wantsMarkdown(acceptHeader: string | null | undefined): boolean {
  const accept = String(acceptHeader || "").toLowerCase();
  if (!accept.includes("text/markdown")) return false;
  const mdQ = acceptQuality(accept, "text/markdown");
  const htmlQ = acceptQuality(accept, "text/html");
  if (htmlQ === null) return mdQ !== null && mdQ > 0;
  return mdQ !== null && mdQ > htmlQ;
}

export function markdownPathFromRequest(pathname: string): string | null {
  const pathOnly = pathname.split("?")[0] || "/";
  if (!pathOnly.toLowerCase().endsWith(".md")) return null;
  let base = pathOnly.slice(0, -3) || "/";
  if (base === "/index" || base === "") return "/";
  if (base.endsWith("/index")) base = base.slice(0, -6) || "/";
  return base.startsWith("/") ? base : `/${base}`;
}

export function markdownUrlForPath(path: string): string {
  const normalized = `/${String(path || "/").replace(/^\/+|\/+$/g, "")}`;
  if (normalized === "/") return "/index.md";
  return `${normalized}.md`;
}

export function isPrivateAgentPath(pathname: string): boolean {
  const path = pathname.split("?")[0] || "/";
  return PRIVATE_AGENT_PREFIXES.some(
    (prefix) => path === prefix || path.startsWith(`${prefix}/`),
  );
}

export function isAgentInfrastructurePath(pathname: string): boolean {
  const path = pathname.split("?")[0] || "/";
  return (
    path === "/llms.txt" ||
    path === "/robots.txt" ||
    path === "/sitemap.xml" ||
    path === "/mcp" ||
    path === "/mcp/" ||
    path.startsWith("/.well-known/") ||
    path.startsWith("/_next/") ||
    path.startsWith("/api/agent-markdown")
  );
}

export function isInternalMarkdownFetch(headers: Headers): boolean {
  return headers.get(AGENT_MARKDOWN_HEADER) === "1";
}
