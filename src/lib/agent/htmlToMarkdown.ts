function decodeEntities(value: string): string {
  return value
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">");
}

function stripTags(value: string): string {
  return decodeEntities(value.replace(/<[^>]+>/g, " "));
}

export function htmlToMarkdown(
  html: string,
  options: { sourceUrl: string; indexUrl: string },
): string {
  const titleMatch = html.match(/<title>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? stripTags(titleMatch[1]).trim() : "";
  const descriptionMatch = html.match(
    /<meta\s+name=["']description["']\s+content=["']([\s\S]*?)["']/i,
  );
  const description = descriptionMatch
    ? decodeEntities(descriptionMatch[1]).trim()
    : "";

  let main = html;
  const mainMatch = html.match(/<main\b[^>]*>([\s\S]*)<\/main>/i);
  if (mainMatch) main = mainMatch[1];

  main = main.replace(
    /<(script|style|noscript|svg|iframe)\b[^>]*>[\s\S]*?<\/\1>/gi,
    "",
  );
  main = main.replace(/<!--[\s\S]*?-->/g, "");
  main = main.replace(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi, (_all, level, text) => {
    const heading = stripTags(String(text)).trim();
    return `\n\n${"#".repeat(Number(level))} ${heading}\n\n`;
  });
  main = main.replace(
    /<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi,
    (_all, href, text) => {
      const label = stripTags(String(text)).trim() || String(href);
      return `[${label}](${href})`;
    },
  );
  main = main.replace(/<(strong|b)\b[^>]*>([\s\S]*?)<\/\1>/gi, "**$2**");
  main = main.replace(/<(em|i)\b[^>]*>([\s\S]*?)<\/\1>/gi, "*$2*");
  main = main.replace(/<br\s*\/?>/gi, "\n");
  main = main.replace(/<\/p>/gi, "\n\n");
  main = main.replace(/<li\b[^>]*>/gi, "\n- ");
  main = main.replace(
    /<\/(div|section|article|header|footer|ul|ol|tr|table|blockquote)>/gi,
    "\n",
  );
  main = stripTags(main);
  main = main.replace(/[ \t]+/g, " ");
  main = main.replace(/\n{3,}/g, "\n\n");
  main = main.trim();

  const out: string[] = [];
  if (title) {
    out.push(`# ${title}`, "");
  }
  if (description) {
    out.push(`> ${description}`, "");
  }
  out.push(main, "", `Source: ${options.sourceUrl}`, `Index: ${options.indexUrl}`, "");
  return out.join("\n");
}
