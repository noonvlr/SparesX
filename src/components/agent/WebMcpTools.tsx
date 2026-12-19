"use client";

import { useEffect } from "react";

type ToolResult = { content: Array<{ type: "text"; text: string }> };

type ModelContextApi = {
  registerTool?: (tool: Record<string, unknown>) => void;
  provideContext?: (context: { tools: Array<Record<string, unknown>> }) => void;
};

function textResult(text: string): ToolResult {
  return { content: [{ type: "text", text }] };
}

async function mcpCall(name: string, args: Record<string, unknown> = {}) {
  const response = await fetch("/mcp", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: { name, arguments: args },
    }),
  });
  const data = await response.json();
  const text = data?.result?.content?.[0]?.text;
  return textResult(typeof text === "string" ? text : JSON.stringify(data));
}

export default function WebMcpTools() {
  useEffect(() => {
    const tools = [
      {
        name: "search_listings",
        description: "Search public SparesX spare-part listings.",
        inputSchema: {
          type: "object",
          properties: { query: { type: "string" } },
          required: ["query"],
        },
        execute: (input: { query?: string }) =>
          mcpCall("search_listings", { query: input?.query || "" }),
      },
      {
        name: "get_page",
        description: "Read a public SparesX page as Markdown.",
        inputSchema: {
          type: "object",
          properties: { path: { type: "string" } },
          required: ["path"],
        },
        execute: (input: { path?: string }) =>
          mcpCall("get_page", { path: input?.path || "/" }),
      },
      {
        name: "list_open_requests",
        description: "List open public part requests on SparesX.",
        inputSchema: { type: "object", properties: {} },
        execute: () => mcpCall("list_open_requests"),
      },
      {
        name: "get_contact",
        description: "Get SparesX public contact details.",
        inputSchema: { type: "object", properties: {} },
        execute: () => mcpCall("get_contact"),
      },
      {
        name: "get_site_index",
        description: "Read the SparesX llms.txt index of key pages.",
        inputSchema: { type: "object", properties: {} },
        execute: () => mcpCall("get_site_index"),
      },
    ];

    const registerAll = (api: ModelContextApi | undefined) => {
      if (!api) return false;
      if (typeof api.provideContext === "function") {
        api.provideContext({ tools });
        return true;
      }
      if (typeof api.registerTool !== "function") return false;
      tools.forEach((tool) => api.registerTool?.(tool));
      return true;
    };

    const nav = navigator as Navigator & { modelContext?: ModelContextApi };
    const doc = document as Document & { modelContext?: ModelContextApi };
    const win = window as Window & { toolManager?: ModelContextApi };

    registerAll(win.toolManager);
    registerAll(doc.modelContext);
    registerAll(nav.modelContext);
  }, []);

  return null;
}
