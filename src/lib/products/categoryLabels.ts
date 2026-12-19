import { slugifyPathSegment } from "@/lib/seo/partsPath";

export type CategoryLabelStyle = "hub" | "part" | "nav";

type LabelEntry = {
  hub: string;
  part: string;
  nav: string;
};

/**
 * Canonical human labels for stored part-type slugs and common aliases.
 * Hub labels are plural landing-page headings. Part labels are singular nouns
 * used in product titles. Nav labels are compact chips.
 */
const LABELS: Record<string, LabelEntry> = {
  "mobile-motherboard": {
    hub: "Mobile Motherboards",
    part: "Motherboard",
    nav: "Motherboards",
  },
  motherboard: {
    hub: "Mobile Motherboards",
    part: "Motherboard",
    nav: "Motherboards",
  },
  "logic-board": {
    hub: "Mobile Motherboards",
    part: "Motherboard",
    nav: "Motherboards",
  },
  "mobile-display": {
    hub: "Mobile Phone Displays",
    part: "Display",
    nav: "Displays",
  },
  display: {
    hub: "Mobile Phone Displays",
    part: "Display",
    nav: "Displays",
  },
  screen: {
    hub: "Mobile Phone Displays",
    part: "Display",
    nav: "Displays",
  },
  "screen-display": {
    hub: "Mobile Phone Displays",
    part: "Display",
    nav: "Displays",
  },
  "mobile-camera": {
    hub: "Mobile Cameras",
    part: "Camera",
    nav: "Cameras",
  },
  camera: {
    hub: "Mobile Cameras",
    part: "Camera",
    nav: "Cameras",
  },
  "mobile-camera-full-set-front-rear-wide-tele": {
    hub: "Complete Camera Sets",
    part: "Camera Set",
    nav: "Camera Sets",
  },
  "camera-full-set": {
    hub: "Complete Camera Sets",
    part: "Camera Set",
    nav: "Camera Sets",
  },
  "mobile-camera-flash": {
    hub: "Mobile Camera Flash Modules",
    part: "Camera Flash",
    nav: "Camera Flash",
  },
  "mobile-battery": {
    hub: "Mobile Batteries",
    part: "Battery",
    nav: "Batteries",
  },
  battery: {
    hub: "Mobile Batteries",
    part: "Battery",
    nav: "Batteries",
  },
  "mobile-charging-port": {
    hub: "Mobile Charging Ports",
    part: "Charging Port",
    nav: "Charging Ports",
  },
  "charging-port": {
    hub: "Mobile Charging Ports",
    part: "Charging Port",
    nav: "Charging Ports",
  },
  "mobile-charging-flex": {
    hub: "Mobile Charging Flex Cables",
    part: "Charging Flex",
    nav: "Charging Flex",
  },
  "charging-flex": {
    hub: "Mobile Charging Flex Cables",
    part: "Charging Flex",
    nav: "Charging Flex",
  },
  "mobile-loud-speaker": {
    hub: "Mobile Loudspeakers",
    part: "Loudspeaker",
    nav: "Loudspeakers",
  },
  "loud-speaker": {
    hub: "Mobile Loudspeakers",
    part: "Loudspeaker",
    nav: "Loudspeakers",
  },
  speaker: {
    hub: "Mobile Loudspeakers",
    part: "Speaker",
    nav: "Speakers",
  },
  "mobile-middle-frame": {
    hub: "Mobile Middle Frames",
    part: "Middle Frame",
    nav: "Middle Frames",
  },
  "middle-frame": {
    hub: "Mobile Middle Frames",
    part: "Middle Frame",
    nav: "Middle Frames",
  },
  "mobile-mobile": {
    hub: "Mobile Phones",
    part: "Mobile Phone",
    nav: "Mobile Phones",
  },
  mobile: {
    hub: "Mobile Phones",
    part: "Mobile Phone",
    nav: "Mobile Phones",
  },
  "flex-cable": {
    hub: "Flex Cables",
    part: "Flex Cable",
    nav: "Flex Cables",
  },
  earpiece: {
    hub: "Earpieces",
    part: "Earpiece",
    nav: "Earpieces",
  },
  microphone: {
    hub: "Microphones",
    part: "Microphone",
    nav: "Microphones",
  },
  "back-panel": {
    hub: "Back Panels",
    part: "Back Panel",
    nav: "Back Panels",
  },
  buttons: {
    hub: "Buttons",
    part: "Button",
    nav: "Buttons",
  },
  antenna: {
    hub: "Antennas",
    part: "Antenna",
    nav: "Antennas",
  },
  "sim-tray": {
    hub: "SIM Trays",
    part: "SIM Tray",
    nav: "SIM Trays",
  },
  "vibration-motor": {
    hub: "Vibration Motors",
    part: "Vibration Motor",
    nav: "Vibration Motors",
  },
  fingerprint: {
    hub: "Fingerprint Sensors",
    part: "Fingerprint Sensor",
    nav: "Fingerprint Sensors",
  },
};

const HUB_INTROS: Record<string, string> = {
  "Mobile Motherboards":
    "Browse new, used and refurbished mobile motherboards listed by repair technicians and spare-parts sellers in India.",
  "Mobile Phone Displays":
    "Find mobile phone displays and touch assemblies listed by technicians and spare-parts sellers across India.",
  "Mobile Cameras":
    "Compare front, rear and secondary camera modules listed by technicians and spare-parts sellers in India.",
  "Complete Camera Sets":
    "Browse complete mobile camera sets listed by technicians and spare-parts sellers across India.",
  "Mobile Batteries":
    "Find mobile phone batteries listed by repair technicians and spare-parts sellers in India.",
  "Mobile Charging Ports":
    "Browse charging-port and USB boards listed by technicians and spare-parts sellers across India.",
  "Mobile Charging Flex Cables":
    "Find charging flex cables listed by repair technicians and spare-parts sellers in India.",
  "Mobile Loudspeakers":
    "Browse loudspeaker modules listed by technicians and spare-parts sellers across India.",
  "Mobile Middle Frames":
    "Find middle frames listed by repair technicians and spare-parts sellers in India.",
  "Mobile Phones":
    "Browse mobile phones listed by technicians and spare-parts sellers across India.",
};

function titleCaseSlug(slug: string): string {
  return slug
    .split("-")
    .filter(Boolean)
    .map((part) => {
      const upper = part.toUpperCase();
      if (["usb", "lcd", "oled", "amoled", "sim", "nfc"].includes(part)) {
        return upper;
      }
      return part.charAt(0).toUpperCase() + part.slice(1);
    })
    .join(" ");
}

function pluralize(label: string): string {
  if (!label) return label;
  if (/s$/i.test(label) || /set$/i.test(label) || /flex$/i.test(label)) {
    return label;
  }
  if (/y$/i.test(label) && !/[aeiou]y$/i.test(label)) {
    return `${label.slice(0, -1)}ies`;
  }
  return `${label}s`;
}

function lookup(value?: string | null): LabelEntry | null {
  const raw = String(value || "").trim();
  if (!raw) return null;
  const slug = slugifyPathSegment(raw);
  if (slug && LABELS[slug]) return LABELS[slug];
  const stripped = slug.replace(/^mobile-/, "");
  if (stripped && LABELS[stripped]) return LABELS[stripped];
  return null;
}

/** Human-readable category label. Never returns a raw hyphenated slug. */
export function resolveCategoryLabel(
  value?: string | null,
  style: CategoryLabelStyle = "nav",
): string {
  const raw = String(value || "").trim();
  if (!raw) return "";
  const known = lookup(raw);
  if (known) return known[style];

  const slug = slugifyPathSegment(raw);
  const human = raw.includes("-") || raw.includes("_")
    ? titleCaseSlug(slug)
    : raw.replace(/[_-]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

  if (style === "part") {
    return human.replace(/^Mobile\s+/i, "").trim() || human;
  }
  if (style === "hub") {
    const withDevice = /^mobile\b/i.test(human) ? human : `Mobile ${human}`;
    return pluralize(withDevice);
  }
  return human;
}

export function resolvePartNoun(value?: string | null): string {
  return resolveCategoryLabel(value, "part");
}

export function categoryHubIntro(label: string): string {
  return (
    HUB_INTROS[label] ||
    `Browse ${label.toLowerCase()} listed by repair technicians and spare-parts sellers across India. Buyers and sellers connect directly on SparesX.`
  );
}

export function isRawCategorySlug(value?: string | null): boolean {
  const raw = String(value || "").trim();
  return Boolean(raw) && /^[a-z0-9]+(?:-[a-z0-9]+)+$/.test(raw);
}
