import { before, describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  markdownPathFromRequest,
  markdownUrlForPath,
  wantsMarkdown,
} from "@/lib/agent/accept";
import { htmlToMarkdown } from "@/lib/agent/htmlToMarkdown";

type McpModule = typeof import("@/lib/agent/mcp");

let handleMcpMessage: McpModule["handleMcpMessage"];
let mcpServerCard: McpModule["mcpServerCard"];

describe("agent readiness", () => {
  before(async () => {
    process.env.MONGODB_URI ||= "mongodb://127.0.0.1:27017/sparesx-unit";
    const mcp = await import("@/lib/agent/mcp");
    handleMcpMessage = mcp.handleMcpMessage;
    mcpServerCard = mcp.mcpServerCard;
  });

  it("prefers markdown when the client asks for it", () => {
    assert.equal(wantsMarkdown("text/markdown"), true);
    assert.equal(wantsMarkdown("text/markdown, text/html;q=0.8"), true);
    assert.equal(wantsMarkdown("text/html, text/markdown;q=0.5"), false);
    assert.equal(wantsMarkdown("text/html"), false);
  });

  it("maps .md URLs onto public HTML paths", () => {
    assert.equal(markdownPathFromRequest("/index.md"), "/");
    assert.equal(markdownPathFromRequest("/about.md"), "/about");
    assert.equal(markdownPathFromRequest("/product/iphone-13-battery.md"), "/product/iphone-13-battery");
    assert.equal(markdownUrlForPath("/"), "/index.md");
    assert.equal(markdownUrlForPath("/about"), "/about.md");
  });

  it("converts public HTML into markdown", () => {
    const markdown = htmlToMarkdown(
      `<html><head><title>About SparesX</title><meta name="description" content="Marketplace for technicians"></head><body><main><h1>About</h1><p>SparesX connects technicians.</p></main></body></html>`,
      {
        sourceUrl: "https://www.sparesx.com/about",
        indexUrl: "https://www.sparesx.com/llms.txt",
      },
    );
    assert.match(markdown, /# About SparesX/);
    assert.match(markdown, /SparesX connects technicians/);
    assert.doesNotMatch(markdown, /<html/);
  });

  it("publishes an MCP server card and read-only tools", async () => {
    const card = mcpServerCard();
    assert.equal(card.name, "SparesX");
    assert.equal(card.endpoint, "https://www.sparesx.com/mcp");
    assert.equal(card.authentication.required, false);

    const listed = await handleMcpMessage(
      { jsonrpc: "2.0", id: 1, method: "tools/list" },
      "https://www.sparesx.com",
    );
    const tools = (listed?.result as { tools: Array<{ name: string }> }).tools;
    assert.equal(tools[0]?.name, "search_listings");

    const contact = await handleMcpMessage(
      {
        jsonrpc: "2.0",
        id: 2,
        method: "tools/call",
        params: { name: "get_contact", arguments: {} },
      },
      "https://www.sparesx.com",
    );
    const text = (
      contact?.result as { content: Array<{ text: string }> }
    ).content[0].text;
    assert.match(text, /noon\.vlr@gmail\.com/);
  });
});
