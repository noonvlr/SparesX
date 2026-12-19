import { AGENT_CONTENT_SIGNAL } from "@/lib/agent/constants";
import { SITE_URL } from "@/lib/seo/site";

const PRIVATE_PATHS = [
  "/admin",
  "/dashboard",
  "/technician$",
  "/technician/",
  "/api",
  "/api/promos",
  "/messages",
  "/notifications",
  "/support/cases",
  "/support/report",
  "/support/submitted",
  "/complete-profile",
  "/verify",
  "/whatsapp-connect",
  "/forgot-password",
  "/login",
  "/register",
];

function rulesFor(agent: string): string {
  return [
    `User-Agent: ${agent}`,
    "Allow: /",
    ...PRIVATE_PATHS.map((path) => `Disallow: ${path}`),
    `Content-Signal: ${AGENT_CONTENT_SIGNAL}`,
  ].join("\n");
}

export async function GET() {
  const body = [
    rulesFor("Googlebot"),
    "",
    rulesFor("*"),
    "",
    `Sitemap: ${SITE_URL}/sitemap.xml`,
    `Llms-txt: ${SITE_URL}/llms.txt`,
    "",
  ].join("\n");

  return new Response(body, {
    headers: {
      "Content-Type": "text/plain; charset=UTF-8",
      "Cache-Control": "public, max-age=3600",
    },
  });
}
