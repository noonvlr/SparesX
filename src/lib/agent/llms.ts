import {
  FOUNDER_NAME,
  NOON_COMPUTERS_NAME,
  NOON_COMPUTERS_URL,
} from "@/lib/seo/entities";
import {
  SITE_CONTACT_EMAIL,
  SITE_NAME,
  SITE_URL,
  absoluteUrl,
} from "@/lib/seo/site";
import {
  SITE_CONTACT_PHONE_DISPLAY,
} from "@/lib/agent/constants";
import { recentPublicListings } from "@/lib/agent/publicData";
import { getPartsHubCategories } from "@/lib/seo/partsHubs";

const KEY_PAGES: Array<[string, string, string]> = [
  ["Home", "/index.md", "Marketplace overview for technicians"],
  ["Browse parts", "/products.md", "Search live spare-part listings"],
  ["Parts hubs", "/parts.md", "Browse by part type, brand, and model"],
  ["Part requests", "/requests.md", "Open requests from technicians"],
  ["Technicians", "/technicians.md", "Public technician directory"],
  ["How it works", "/how-it-works.md", "How listing, requesting, and contact work"],
  ["Trust Score", "/trust-score.md", "How technician Trust Scores are calculated"],
  ["About", "/about.md", "What SparesX is and who operates it"],
  ["Founder", "/founder.md", `${FOUNDER_NAME}, founder of SparesX`],
  ["FAQ", "/faq.md", "Common buyer and technician questions"],
  ["Support", "/support.md", "Contact and support options"],
  ["Privacy", "/privacy.md", "Privacy policy"],
  ["Terms", "/terms.md", "Terms of service"],
];

export async function buildLlmsTxt(): Promise<string> {
  const lines = [
    `# ${SITE_NAME}`,
    "",
    "> SparesX is an India marketplace for buying, selling, and requesting new, used, and refurbished mobile spare parts. Repair technicians and spare-parts sellers connect directly. SparesX does not process payments, escrow, or shipping.",
    "",
    `${SITE_NAME} is operated by ${NOON_COMPUTERS_NAME} (${NOON_COMPUTERS_URL}). Founder: ${FOUNDER_NAME}.`,
    "",
    `Contact: ${SITE_CONTACT_PHONE_DISPLAY} · ${SITE_CONTACT_EMAIL}`,
    `Website: ${SITE_URL}/`,
    "",
    "Markdown versions of public pages are available by appending `.md` or sending `Accept: text/markdown`.",
    `MCP endpoint: ${absoluteUrl("/mcp")}`,
    "",
    "## Key pages",
    "",
  ];

  for (const [title, path, note] of KEY_PAGES) {
    lines.push(`- [${title}](${absoluteUrl(path)}): ${note}`);
  }

  try {
    const hubs = await getPartsHubCategories();
    if (hubs.length) {
      lines.push("", "## Category hubs", "");
      for (const hub of hubs) {
        lines.push(
          `- [${hub.label}](${absoluteUrl(`/parts/${hub.slug}.md`)}): Public category hub`,
        );
      }
    }
  } catch {
    // Hubs may be unavailable during build or local work.
  }

  try {
    const listings = await recentPublicListings(8);
    if (listings.length) {
      lines.push("", "## Recent listings", "");
      for (const listing of listings) {
        const note = listing.note
          ? `: ${listing.note} · ₹${listing.price}`
          : `: ₹${listing.price}`;
        lines.push(`- [${listing.name}](${listing.url}.md)${note}`);
      }
    }
  } catch {
    // Database may be unavailable during build or local work.
  }

  lines.push(
    "",
    "## Optional",
    "",
    `- [Sitemap](${absoluteUrl("/sitemap.xml")}): Full URL list with last-modified dates`,
    `- [MCP server card](${absoluteUrl("/.well-known/mcp/server-card.json")}): MCP discovery document`,
    `- [llms.txt](${absoluteUrl("/llms.txt")})`,
    "",
  );

  return lines.join("\n");
}
