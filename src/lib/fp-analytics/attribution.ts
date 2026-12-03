import { cleanString } from "./sanitize";
import type { Channel } from "./registry";

export type Utm = {
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  utmContent?: string;
  utmTerm?: string;
};

export type Attribution = Utm & {
  channel: Channel;
  referrerHost?: string;
};

/** Host (no `www.`/`m.`) → display name. Search hosts are matched exactly; others by suffix. */
export const SEARCH_HOSTS: Readonly<Record<string, string>> = {
  "google.com": "google",
  "google.co.in": "google",
  "bing.com": "bing",
  "duckduckgo.com": "duckduckgo",
  "search.yahoo.com": "yahoo",
  "yandex.com": "yandex",
  "yandex.ru": "yandex",
  "baidu.com": "baidu",
  "ecosia.org": "ecosia",
  "brave.com": "brave",
  "startpage.com": "startpage",
  "qwant.com": "qwant",
};

export const SOCIAL_HOSTS: Readonly<Record<string, string>> = {
  "facebook.com": "facebook",
  "fb.com": "facebook",
  "l.facebook.com": "facebook",
  "lm.facebook.com": "facebook",
  "instagram.com": "instagram",
  "l.instagram.com": "instagram",
  "twitter.com": "twitter",
  "x.com": "twitter",
  "t.co": "twitter",
  "linkedin.com": "linkedin",
  "lnkd.in": "linkedin",
  "youtube.com": "youtube",
  "youtu.be": "youtube",
  "reddit.com": "reddit",
  "pinterest.com": "pinterest",
  "quora.com": "quora",
  "snapchat.com": "snapchat",
  "threads.net": "threads",
};

export const MESSAGING_HOSTS: Readonly<Record<string, string>> = {
  "wa.me": "whatsapp",
  "whatsapp.com": "whatsapp",
  "api.whatsapp.com": "whatsapp",
  "web.whatsapp.com": "whatsapp",
  "t.me": "telegram",
  "telegram.org": "telegram",
  "web.telegram.org": "telegram",
  "messenger.com": "messenger",
  "discord.com": "discord",
  "signal.org": "signal",
};

export const PAID_HOSTS: Readonly<Record<string, string>> = {
  "googleadservices.com": "google_ads",
  "googlesyndication.com": "google_ads",
  "doubleclick.net": "google_ads",
  "ads.google.com": "google_ads",
  "adclick.g.doubleclick.net": "google_ads",
  "ads.facebook.com": "facebook_ads",
  "business.facebook.com": "facebook_ads",
  "ads.twitter.com": "twitter_ads",
};

const EMAIL_HOSTS: Readonly<Record<string, string>> = {
  "mail.google.com": "gmail",
  "outlook.live.com": "outlook",
  "outlook.office.com": "outlook",
  "mail.yahoo.com": "yahoo_mail",
};

export const PAID_MEDIUMS: ReadonlySet<string> = new Set([
  "cpc",
  "ppc",
  "cpm",
  "cpv",
  "paid",
  "paidsearch",
  "paid_search",
  "paidsocial",
  "paid_social",
  "paid-social",
  "display",
  "banner",
  "retargeting",
  "ads",
  "ad",
]);

const EMAIL_MEDIUMS = new Set(["email", "e-mail", "e_mail", "newsletter", "mail"]);
const SOCIAL_MEDIUMS = new Set(["social", "social-media", "social_media", "sm"]);
const MESSAGING_MEDIUMS = new Set(["messaging", "whatsapp", "sms", "chat"]);
const ORGANIC_MEDIUMS = new Set(["organic", "seo"]);

const UTM_KEYS: ReadonlyArray<[keyof Utm, string, number]> = [
  ["utmSource", "utm_source", 60],
  ["utmMedium", "utm_medium", 60],
  ["utmCampaign", "utm_campaign", 100],
  ["utmContent", "utm_content", 100],
  ["utmTerm", "utm_term", 100],
];

type ParamsLike =
  | URLSearchParams
  | string
  | { get(name: string): string | null };

function toParams(input: ParamsLike): { get(name: string): string | null } {
  if (typeof input === "string") {
    return new URLSearchParams(input.includes("?") ? input.slice(input.indexOf("?") + 1) : input);
  }
  return input;
}

export function parseUtm(searchParams: ParamsLike | null | undefined): Utm {
  if (!searchParams) return {};
  const params = toParams(searchParams);
  const out: Utm = {};
  for (const [field, key, max] of UTM_KEYS) {
    const value = cleanString(params.get(key), max);
    if (value) out[field] = value.toLowerCase();
  }
  return out;
}

export function normalizeHost(host: string | null | undefined): string | undefined {
  if (!host) return undefined;
  let h = host.trim().toLowerCase();
  if (!h) return undefined;
  if (h.includes("://")) {
    try {
      h = new URL(h).hostname;
    } catch {
      return undefined;
    }
  }
  h = h.replace(/:\d+$/, "").replace(/\.$/, "");
  h = h.replace(/^(www|m|mobile|l|lm)\./, "");
  if (!/^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/.test(h) || h.length > 100) return undefined;
  return h;
}

export function referrerHostFromUrl(referrer: string | null | undefined): string | undefined {
  if (!referrer) return undefined;
  try {
    return normalizeHost(new URL(referrer).hostname);
  } catch {
    return undefined;
  }
}

function matchHost(host: string, map: Readonly<Record<string, string>>): string | undefined {
  if (map[host]) return map[host];
  const parts = host.split(".");
  for (let i = 1; i < parts.length - 1; i++) {
    const suffix = parts.slice(i).join(".");
    if (map[suffix]) return map[suffix];
  }
  return undefined;
}

function isSearchHost(host: string): boolean {
  if (SEARCH_HOSTS[host]) return true;
  return (
    /^google\.[a-z]{2,3}(\.[a-z]{2})?$/.test(host) ||
    /(^|\.)(bing|duckduckgo)\.com$/.test(host) ||
    /(^|\.)search\.yahoo\.com$/.test(host)
  );
}

function classifyByName(name: string): Channel | undefined {
  const n = name.toLowerCase();
  if (Object.values(SEARCH_HOSTS).includes(n)) return "organic_search";
  if (Object.values(SOCIAL_HOSTS).includes(n)) return "social";
  if (Object.values(MESSAGING_HOSTS).includes(n) || n === "sms") return "messaging";
  if (n === "email" || n === "newsletter") return "email";
  return undefined;
}

/**
 * Channel for a session. No referrer and no UTM → `direct`.
 * `ownHosts` are first-party hosts treated as `internal`.
 */
export function classifyChannel(
  referrerHost: string | null | undefined,
  utm: Utm = {},
  ownHosts: readonly string[] = [],
): Channel {
  const medium = utm.utmMedium?.toLowerCase();
  const source = utm.utmSource?.toLowerCase();

  if (medium) {
    if (PAID_MEDIUMS.has(medium)) return "paid";
    if (EMAIL_MEDIUMS.has(medium)) return "email";
    if (SOCIAL_MEDIUMS.has(medium)) return "social";
    if (MESSAGING_MEDIUMS.has(medium)) return "messaging";
    if (ORGANIC_MEDIUMS.has(medium)) return "organic_search";
  }

  const host = normalizeHost(referrerHost);
  const own = ownHosts.map((h) => normalizeHost(h)).filter(Boolean);

  if (host && own.includes(host)) return "internal";

  if (host) {
    if (matchHost(host, PAID_HOSTS)) return "paid";
    if (matchHost(host, MESSAGING_HOSTS)) return "messaging";
    if (matchHost(host, SOCIAL_HOSTS)) return "social";
    if (EMAIL_HOSTS[host]) return "email";
    if (isSearchHost(host)) return "organic_search";
  }

  if (source) {
    const named = classifyByName(source);
    if (named) return named;
  }

  if (host) return "referral";
  if (source || medium || utm.utmCampaign) return "other";
  return "direct";
}

export function classifyAttribution(
  referrerHost: string | null | undefined,
  utm: Utm = {},
  ownHosts: readonly string[] = [],
): Attribution {
  const host = normalizeHost(referrerHost);
  const internal = host ? ownHosts.map(normalizeHost).includes(host) : false;
  return {
    channel: classifyChannel(host, utm, ownHosts),
    referrerHost: internal ? undefined : host,
    ...utm,
  };
}

const SENSITIVE_PARAM =
  /^(token|access_token|refresh_token|id_token|auth|authorization|password|pass|pwd|secret|otp|code|email|e-mail|phone|mobile|msisdn|key|api_key|apikey|session|sid|signature|sig|reset|verify|jwt|csrf|state|nonce)$/i;
const SENSITIVE_FRAGMENT = /(token|secret|password|passwd|otp)/i;

/** Remove sensitive query params and the hash; relative URLs stay relative. */
export function stripSensitiveParams(url: string): string {
  const absolute = /^[a-z][a-z0-9+.-]*:\/\//i.test(url);
  let parsed: URL;
  try {
    parsed = new URL(url, "http://local.invalid");
  } catch {
    return "";
  }
  for (const key of Array.from(parsed.searchParams.keys())) {
    if (SENSITIVE_PARAM.test(key) || SENSITIVE_FRAGMENT.test(key)) {
      parsed.searchParams.delete(key);
    }
  }
  parsed.hash = "";
  if (absolute) return parsed.toString();
  return `${parsed.pathname}${parsed.search}`;
}
