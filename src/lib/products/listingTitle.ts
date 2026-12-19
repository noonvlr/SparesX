import { resolveCategoryLabel, resolvePartNoun } from "@/lib/products/categoryLabels";

const PRESERVED_TOKENS: Record<string, string> = {
  iphone: "iPhone",
  ipad: "iPad",
  ipod: "iPod",
  ios: "iOS",
  oled: "OLED",
  amoled: "AMOLED",
  lcd: "LCD",
  tft: "TFT",
  usb: "USB",
  "usb-c": "USB-C",
  usbc: "USB-C",
  nfc: "NFC",
  lte: "LTE",
  esim: "eSIM",
  "5g": "5G",
  "4g": "4G",
  "3g": "3G",
  se: "SE",
  fe: "FE",
  gt: "GT",
  plus: "Plus",
  pro: "Pro",
  max: "Max",
  ultra: "Ultra",
  mini: "Mini",
  lite: "Lite",
  note: "Note",
  neo: "Neo",
  fold: "Fold",
  flip: "Flip",
  poco: "POCO",
  oppo: "OPPO",
  iqoo: "iQOO",
  oneplus: "OnePlus",
  realme: "Realme",
  redmi: "Redmi",
  vivo: "vivo",
  mi: "Mi",
};

function normalizeToken(token: string): string {
  const raw = token.trim();
  if (!raw) return "";
  const lower = raw.toLowerCase();
  if (PRESERVED_TOKENS[lower]) return PRESERVED_TOKENS[lower];
  if (/^\d+[a-z]$/i.test(raw)) {
    const suffix = raw.slice(-1);
    return raw.slice(0, -1) + (suffix.toLowerCase() === "x" ? "x" : suffix.toUpperCase());
  }
  if (/^[a-z]\d{1,3}[a-z]?$/i.test(raw)) {
    return raw.charAt(0).toUpperCase() + raw.slice(1);
  }
  if (/^[A-Z0-9+.-]{2,}$/.test(raw) && /[A-Z]/.test(raw)) return raw;
  if (/^\d/.test(raw)) return raw.toUpperCase() === raw ? raw : raw;
  return raw.charAt(0).toUpperCase() + raw.slice(1).toLowerCase();
}

/** Normalise common casing while preserving model identifiers. */
export function normalizeDeviceName(value?: string | null): string {
  return String(value || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map(normalizeToken)
    .join(" ");
}

/** Humanize part-type slugs for display. */
export function formatPartTypeLabel(partType?: string | null): string {
  return resolveCategoryLabel(partType, "nav");
}

/** "Samsung" + "S24 Ultra" → "Samsung S24 Ultra", without doubling the brand. */
export function formatDeviceLabel(p: {
  brand?: string | null;
  deviceModel?: string | null;
}): string {
  const brand = normalizeDeviceName(p.brand);
  const model = normalizeDeviceName(p.deviceModel);
  if (!brand) return model;
  if (!model) return brand;
  if (model.toLowerCase().startsWith(brand.toLowerCase())) return model;
  return `${brand} ${model}`;
}

function collapseRepeatedWords(value: string): string {
  const words = value.split(/\s+/).filter(Boolean);
  const out: string[] = [];
  for (const word of words) {
    const prev = out[out.length - 1];
    if (prev && prev.toLowerCase() === word.toLowerCase()) continue;
    out.push(word);
  }
  return out.join(" ");
}

/**
 * Card / heading title.
 * Examples: "Samsung Galaxy S22 Plus 5G Motherboard", "Redmi 13C 5G – Mobile Phone".
 */
export function formatListingTitle(p: {
  name?: string | null;
  brand?: string | null;
  deviceModel?: string | null;
  partType?: string | null;
}): string {
  const part = resolvePartNoun(p.partType);
  const device = formatDeviceLabel(p);
  const name = normalizeDeviceName(p.name);

  let title = "";
  if (device && part) {
    if (part === "Mobile Phone") {
      title = `${device} – Mobile Phone`;
    } else if (device.toLowerCase().includes(part.toLowerCase())) {
      title = device;
    } else {
      title = `${device} ${part}`;
    }
  } else if (device) {
    title = device;
  } else if (name && part) {
    const lower = name.toLowerCase();
    title = lower.includes(part.toLowerCase()) ? name : `${name} ${part}`;
  } else {
    title = name || "Listing";
  }

  return collapseRepeatedWords(title.replace(/\s+[—]\s+/g, " ").trim());
}

/**
 * Image alt text. Leads with brand + model + part, since that is what
 * people search for.
 */
export function formatListingAlt(p: {
  name?: string | null;
  brand?: string | null;
  deviceModel?: string | null;
  partType?: string | null;
  condition?: string | null;
}): string {
  const title = formatListingTitle(p);
  const condition = String(p.condition || "").trim();
  if (!title) return "Spare part listing";
  return condition ? `${title}, ${condition} condition` : title;
}
