/**
 * Detect and redact public contact details that bypass SparesX login-gated
 * seller contact. Original seller text stays in the database; callers sanitise
 * the public representation.
 */

export const CONTACT_INFO_POLICY_MESSAGE =
  "Please remove phone numbers, email addresses, and WhatsApp or direct contact links from public listing text. Buyers should use SparesX chat and WhatsApp after login.";

const PLACEHOLDER = "contact via SparesX";

const EMAIL_RE =
  /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;

const CONTACT_URL_RE =
  /\b(?:https?:\/\/)?(?:wa\.me\/|api\.whatsapp\.com\/|whatsapp\.com\/send\S*|chat\.whatsapp\.com\/|t\.me\/|telegram\.me\/)\S+/gi;

const TEL_RE = /\b(?:tel|callto|sms|whatsapp):[^\s]+/gi;

const SPELLED_DIGIT: Record<string, string> = {
  zero: "0",
  oh: "0",
  one: "1",
  two: "2",
  three: "3",
  four: "4",
  five: "5",
  six: "6",
  seven: "7",
  eight: "8",
  nine: "9",
};

function isIndianMobileDigits(digits: string): boolean {
  if (/^[6-9]\d{9}$/.test(digits)) return true;
  if (/^0[6-9]\d{9}$/.test(digits)) return true;
  if (/^91[6-9]\d{9}$/.test(digits)) return true;
  if (/^091[6-9]\d{9}$/.test(digits)) return true;
  return false;
}

function looksLikeModelOrSpec(token: string): boolean {
  const value = token.trim();
  if (!value) return true;
  if (/[A-Za-z]/.test(value) && /\d/.test(value) && /[-_/]/.test(value)) {
    return true;
  }
  if (/^(?:sm|xt|cph|rmx|mzb|a)\-?[a-z0-9]+$/i.test(value)) return true;
  return false;
}

function collectPhoneSpans(text: string): Array<{ start: number; end: number }> {
  const spans: Array<{ start: number; end: number }> = [];
  const re =
    /(?:\+?\s*91[\s.-]*)?(?:\(?0\)?[\s.-]*)?[6-9](?:[\s.-]*\d){9}(?!\d)/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(text))) {
    const raw = match[0];
    const start = match.index;
    const end = start + raw.length;
    const before = start > 0 ? text[start - 1] : "";
    const after = end < text.length ? text[end] : "";
    if (/[A-Za-z0-9]/.test(before) || /[A-Za-z0-9]/.test(after)) continue;
    if (looksLikeModelOrSpec(raw)) continue;
    const digits = raw.replace(/\D/g, "");
    if (!isIndianMobileDigits(digits)) continue;
    spans.push({ start, end });
  }
  return spans;
}

function collectSpelledPhoneSpans(
  text: string,
): Array<{ start: number; end: number }> {
  const spans: Array<{ start: number; end: number }> = [];
  const re =
    /\b(?:zero|oh|one|two|three|four|five|six|seven|eight|nine)(?:[\s,-]+(?:zero|oh|one|two|three|four|five|six|seven|eight|nine)){9,12}\b/gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(text))) {
    const words = match[0].toLowerCase().split(/[\s,-]+/).filter(Boolean);
    const digits = words.map((word) => SPELLED_DIGIT[word] || "").join("");
    if (!isIndianMobileDigits(digits) && !isIndianMobileDigits(digits.slice(-10))) {
      continue;
    }
    spans.push({ start: match.index, end: match.index + match[0].length });
  }
  return spans;
}

function applySpans(
  text: string,
  spans: Array<{ start: number; end: number }>,
): string {
  if (!spans.length) return text;
  const ordered = [...spans].sort((a, b) => a.start - b.start);
  let out = "";
  let cursor = 0;
  for (const span of ordered) {
    if (span.start < cursor) continue;
    out += text.slice(cursor, span.start) + PLACEHOLDER;
    cursor = span.end;
  }
  out += text.slice(cursor);
  return out;
}

function collectRegexSpans(
  text: string,
  re: RegExp,
): Array<{ start: number; end: number }> {
  const spans: Array<{ start: number; end: number }> = [];
  const copy = new RegExp(re.source, re.flags.includes("g") ? re.flags : `${re.flags}g`);
  let match: RegExpExecArray | null;
  while ((match = copy.exec(text))) {
    spans.push({ start: match.index, end: match.index + match[0].length });
  }
  return spans;
}

export function containsPublicContactInfo(value?: string | null): boolean {
  const text = String(value || "");
  if (!text.trim()) return false;
  if (EMAIL_RE.test(text)) {
    EMAIL_RE.lastIndex = 0;
    return true;
  }
  EMAIL_RE.lastIndex = 0;
  if (CONTACT_URL_RE.test(text)) {
    CONTACT_URL_RE.lastIndex = 0;
    return true;
  }
  CONTACT_URL_RE.lastIndex = 0;
  if (TEL_RE.test(text)) {
    TEL_RE.lastIndex = 0;
    return true;
  }
  TEL_RE.lastIndex = 0;
  return (
    collectPhoneSpans(text).length > 0 || collectSpelledPhoneSpans(text).length > 0
  );
}

/** Replace detected contact details. Leaves model numbers, prices and specs intact. */
export function sanitizePublicContactInfo(value?: string | null): string {
  const text = String(value || "");
  if (!text) return "";
  const spans = [
    ...collectRegexSpans(text, EMAIL_RE),
    ...collectRegexSpans(text, CONTACT_URL_RE),
    ...collectRegexSpans(text, TEL_RE),
    ...collectPhoneSpans(text),
    ...collectSpelledPhoneSpans(text),
  ];
  return applySpans(text, spans).replace(/\s{2,}/g, " ").trim();
}

export function rejectIfPublicContactInfo(
  fields: Array<string | null | undefined>,
): string | null {
  for (const field of fields) {
    if (containsPublicContactInfo(field)) return CONTACT_INFO_POLICY_MESSAGE;
  }
  return null;
}
