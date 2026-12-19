import { AGENT_MARKDOWN_HEADER } from "@/lib/agent/constants";
import { htmlToMarkdown } from "@/lib/agent/htmlToMarkdown";
import { isPrivateAgentPath } from "@/lib/agent/accept";
import { SITE_NAME, absoluteUrl } from "@/lib/seo/site";
import {
  FOUNDER_NAME,
  NOON_COMPUTERS_NAME,
} from "@/lib/seo/entities";
import { SITE_CONTACT_EMAIL } from "@/lib/seo/site";
import { SITE_CONTACT_PHONE_DISPLAY } from "@/lib/agent/constants";

function fallbackMarkdown(path: string): string {
  return [
    `# ${SITE_NAME}`,
    "",
    `Public page: ${absoluteUrl(path)}`,
    "",
    `${SITE_NAME} is a spare-parts marketplace for technicians in India, operated by ${NOON_COMPUTERS_NAME}. Founder: ${FOUNDER_NAME}.`,
    `Contact: ${SITE_CONTACT_PHONE_DISPLAY} · ${SITE_CONTACT_EMAIL}`,
    "",
    `Source: ${absoluteUrl(path)}`,
    `Index: ${absoluteUrl("/llms.txt")}`,
    "",
  ].join("\n");
}

export async function renderAgentMarkdown(
  path: string,
  origin: string,
): Promise<{ status: number; body: string }> {
  const normalized = path.startsWith("/") ? path : `/${path}`;
  if (isPrivateAgentPath(normalized)) {
    return {
      status: 404,
      body: "# Not available\n\nThis page is private and is not published for agents.\n",
    };
  }

  try {
    const response = await fetch(`${origin}${normalized === "/" ? "/" : normalized}`, {
      headers: {
        Accept: "text/html",
        [AGENT_MARKDOWN_HEADER]: "1",
      },
      redirect: "follow",
      cache: "no-store",
    });
    const html = await response.text();
    if (!response.ok || !html.includes("<")) {
      return {
        status: response.status === 404 ? 404 : 200,
        body: fallbackMarkdown(normalized),
      };
    }
    return {
      status: response.status,
      body: htmlToMarkdown(html, {
        sourceUrl: absoluteUrl(normalized),
        indexUrl: absoluteUrl("/llms.txt"),
      }),
    };
  } catch {
    return { status: 200, body: fallbackMarkdown(normalized) };
  }
}
