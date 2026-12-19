import {
  MCP_PROTOCOL_VERSION,
  MCP_SERVER_NAME,
  MCP_SERVER_TITLE,
  MCP_SERVER_VERSION,
  SITE_CONTACT_PHONE_DISPLAY,
} from "@/lib/agent/constants";
import { markdownUrlForPath } from "@/lib/agent/accept";
import { buildLlmsTxt } from "@/lib/agent/llms";
import { renderAgentMarkdown } from "@/lib/agent/markdown";
import {
  formatListingLines,
  getPublicListing,
  listPublicRequests,
  listPublicTechnicians,
  searchPublicListings,
} from "@/lib/agent/publicData";
import {
  FOUNDER_NAME,
  NOON_COMPUTERS_NAME,
  NOON_COMPUTERS_URL,
} from "@/lib/seo/entities";
import { SITE_CONTACT_EMAIL, SITE_NAME, SITE_URL, absoluteUrl } from "@/lib/seo/site";

type JsonRpcId = string | number | null;

function result(id: JsonRpcId, value: unknown) {
  return { jsonrpc: "2.0", id, result: value };
}

function error(id: JsonRpcId, code: number, message: string) {
  return { jsonrpc: "2.0", id, error: { code, message } };
}

function textResult(text: string) {
  return { content: [{ type: "text", text }] };
}

export function mcpServerCard() {
  const endpoint = absoluteUrl("/mcp");
  return {
    $schema: "https://static.modelcontextprotocol.io/schemas/mcp-server-card/v1.json",
    version: "1.0.0",
    protocolVersion: MCP_PROTOCOL_VERSION,
    name: SITE_NAME,
    description:
      "Read-only MCP server for SparesX public listings, requests, technicians, and marketplace pages.",
    documentationUrl: absoluteUrl("/llms.txt"),
    endpoint,
    url: endpoint,
    serverInfo: {
      name: MCP_SERVER_NAME,
      title: MCP_SERVER_TITLE,
      version: MCP_SERVER_VERSION,
    },
    transport: {
      type: "streamable-http",
      endpoint,
    },
    remotes: [{ type: "streamable-http", url: endpoint }],
    capabilities: {
      tools: { listChanged: false },
    },
    authentication: {
      required: false,
      schemes: [],
    },
  };
}

function tools() {
  return [
    {
      name: "search_listings",
      description:
        "Search public SparesX spare-part listings by text, city, brand, or part type.",
      inputSchema: {
        type: "object",
        properties: {
          query: { type: "string", description: "Search text such as iPhone 13 battery" },
          city: { type: "string" },
          brand: { type: "string" },
          partType: { type: "string" },
        },
      },
    },
    {
      name: "get_listing",
      description: "Get a public listing by slug or id. Contact numbers are not included.",
      inputSchema: {
        type: "object",
        properties: {
          id: { type: "string", description: "Listing slug or id" },
        },
        required: ["id"],
      },
    },
    {
      name: "list_open_requests",
      description: "List open public part requests. Email and phone are omitted.",
      inputSchema: {
        type: "object",
        properties: {
          query: { type: "string" },
        },
      },
    },
    {
      name: "list_technicians",
      description: "List public technician profiles by name or city.",
      inputSchema: {
        type: "object",
        properties: {
          query: { type: "string" },
          city: { type: "string" },
        },
      },
    },
    {
      name: "get_page",
      description: "Fetch a public SparesX page as Markdown.",
      inputSchema: {
        type: "object",
        properties: {
          path: { type: "string", description: "Site path such as /about or /products" },
        },
        required: ["path"],
      },
    },
    {
      name: "get_contact",
      description: "Get SparesX public contact details and operator information.",
      inputSchema: { type: "object", properties: {} },
    },
    {
      name: "get_site_index",
      description: "Read the SparesX llms.txt index of key pages.",
      inputSchema: { type: "object", properties: {} },
    },
  ];
}

async function callTool(
  name: string,
  args: Record<string, unknown>,
  origin: string,
): Promise<string> {
  if (name === "search_listings") {
    const data = await searchPublicListings({
      query: typeof args.query === "string" ? args.query : undefined,
      city: typeof args.city === "string" ? args.city : undefined,
      brand: typeof args.brand === "string" ? args.brand : undefined,
      partType: typeof args.partType === "string" ? args.partType : undefined,
    });
    return [`${data.total} matching listing${data.total === 1 ? "" : "s"}.`, "", formatListingLines(data.listings)].join("\n");
  }
  if (name === "get_listing") {
    const id = String(args.id || "").trim();
    if (!id) return "Provide a listing slug or id.";
    const listing = await getPublicListing(id);
    if (!listing) return "Listing not found.";
    return [
      listing.name,
      listing.description,
      `Price: ₹${listing.price}${listing.priceNegotiable ? " (negotiable)" : ""}`,
      listing.brand ? `Brand: ${listing.brand}` : "",
      listing.deviceModel ? `Model: ${listing.deviceModel}` : "",
      listing.partType ? `Part type: ${listing.partType}` : "",
      listing.condition ? `Condition: ${listing.condition}` : "",
      listing.sellerName ? `Seller: ${listing.sellerName}` : "",
      listing.sellerCity
        ? `Seller location: ${[listing.sellerCity, listing.sellerState].filter(Boolean).join(", ")}`
        : "",
      `URL: ${listing.url}`,
      "Contact the seller on the listing page. Phone numbers are not published through MCP.",
    ]
      .filter(Boolean)
      .join("\n");
  }
  if (name === "list_open_requests") {
    const rows = await listPublicRequests({
      query: typeof args.query === "string" ? args.query : undefined,
    });
    if (!rows.length) return "No open requests right now.";
    return rows
      .map((row) => `- ${row.title || "Part request"} — ${row.requester}\n  ${row.description}\n  ${row.url}`)
      .join("\n");
  }
  if (name === "list_technicians") {
    const rows = await listPublicTechnicians({
      query: typeof args.query === "string" ? args.query : undefined,
      city: typeof args.city === "string" ? args.city : undefined,
    });
    if (!rows.length) return "No matching technicians.";
    return rows
      .map((row) => {
        const location = [row.city, row.state].filter(Boolean).join(", ");
        return `- ${row.name}${location ? ` — ${location}` : ""} — ${row.url}`;
      })
      .join("\n");
  }
  if (name === "get_page") {
    const path = String(args.path || "/");
    const rendered = await renderAgentMarkdown(path, origin);
    return `${rendered.body}\nMarkdown: ${absoluteUrl(markdownUrlForPath(path))}`;
  }
  if (name === "get_contact") {
    return [
      SITE_NAME,
      `Phone: ${SITE_CONTACT_PHONE_DISPLAY}`,
      `Email: ${SITE_CONTACT_EMAIL}`,
      `Operator: ${NOON_COMPUTERS_NAME} (${NOON_COMPUTERS_URL})`,
      `Founder: ${FOUNDER_NAME}`,
      `Website: ${SITE_URL}/`,
      `Support: ${absoluteUrl("/support")}`,
    ].join("\n");
  }
  if (name === "get_site_index") {
    return buildLlmsTxt();
  }
  throw new Error(`Unknown tool: ${name}`);
}

export async function handleMcpMessage(
  payload: Record<string, unknown>,
  origin: string,
): Promise<Record<string, unknown> | null> {
  const method = typeof payload.method === "string" ? payload.method : "";
  const id = (payload.id ?? null) as JsonRpcId;
  const params =
    payload.params && typeof payload.params === "object"
      ? (payload.params as Record<string, unknown>)
      : {};

  if (!method || method.startsWith("notifications/")) return null;

  try {
    if (method === "initialize") {
      return result(id, {
        protocolVersion:
          typeof params.protocolVersion === "string"
            ? params.protocolVersion
            : MCP_PROTOCOL_VERSION,
        capabilities: { tools: { listChanged: false } },
        serverInfo: {
          name: MCP_SERVER_NAME,
          title: MCP_SERVER_TITLE,
          version: MCP_SERVER_VERSION,
        },
        instructions:
          "Read-only tools for SparesX public listings, requests, technicians, pages, and contact details. No private account data is available.",
      });
    }
    if (method === "ping") return result(id, {});
    if (method === "tools/list") return result(id, { tools: tools() });
    if (method === "tools/call") {
      const name = typeof params.name === "string" ? params.name : "";
      const args =
        params.arguments && typeof params.arguments === "object"
          ? (params.arguments as Record<string, unknown>)
          : {};
      const text = await callTool(name, args, origin);
      return result(id, textResult(text));
    }
    return error(id, -32601, "Method not found");
  } catch (err) {
    const message = err instanceof Error ? err.message : "MCP error";
    if (message.startsWith("Unknown tool:")) {
      return error(id, -32602, message);
    }
    return error(id, -32000, message);
  }
}
