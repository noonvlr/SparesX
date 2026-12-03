/** Event taxonomy — keep in sync with docs/analytics/ANALYTICS_EVENT_REGISTRY.md */

const NAVIGATION = ["page_view", "session_start", "engaged_session", "session_activity"] as const;

const PRODUCT_CLIENT = [
  "product_impression",
  "product_view",
  "product_share",
  "product_contact_click",
  "product_whatsapp_click",
  "product_message_click",
] as const;

const PRODUCT_SHARED = ["product_favourite", "product_unfavourite"] as const;

const PRODUCT_SERVER = [
  "product_listing_created",
  "product_listing_published",
  "product_listing_sold",
] as const;

const REQUEST_CLIENT = ["request_impression", "request_view", "request_contact_click"] as const;

const REQUEST_SERVER = ["request_created", "request_response", "request_fulfilled"] as const;

const SEARCH_CLIENT = [
  "search_result_click",
  "category_view",
  "filter_applied",
  "sort_applied",
] as const;

const SEARCH_SHARED = ["search_performed", "search_no_results"] as const;

const CONVERSION_CLIENT = ["registration_started"] as const;

const CONVERSION_SERVER = [
  "registration_completed",
  "login_completed",
  "phone_verification_completed",
  "conversation_started",
  "first_listing_created",
  "first_request_created",
] as const;

const ENGAGEMENT_CLIENT = ["seller_profile_view"] as const;

const ENGAGEMENT_SERVER = ["buyer_enquiry", "listing_reported"] as const;

export const CLIENT_EVENT_LIST = [
  ...NAVIGATION,
  ...PRODUCT_CLIENT,
  ...PRODUCT_SHARED,
  ...REQUEST_CLIENT,
  ...SEARCH_CLIENT,
  ...SEARCH_SHARED,
  ...CONVERSION_CLIENT,
  ...ENGAGEMENT_CLIENT,
] as const;

export const SERVER_EVENT_LIST = [
  ...PRODUCT_SHARED,
  ...PRODUCT_SERVER,
  ...REQUEST_SERVER,
  ...SEARCH_SHARED,
  ...CONVERSION_SERVER,
  ...ENGAGEMENT_SERVER,
] as const;

export type ClientEventType = (typeof CLIENT_EVENT_LIST)[number];
export type ServerEventType = (typeof SERVER_EVENT_LIST)[number];
export type FpEventType = ClientEventType | ServerEventType;

/** Types the browser may send to the ingest endpoint. */
export const CLIENT_EVENTS: ReadonlySet<string> = new Set(CLIENT_EVENT_LIST);
/** Types `trackServerEvent` may write (includes authoritative conversions). */
export const SERVER_EVENTS: ReadonlySet<string> = new Set(SERVER_EVENT_LIST);
export const ALL_EVENTS: ReadonlySet<string> = new Set<string>([
  ...CLIENT_EVENT_LIST,
  ...SERVER_EVENT_LIST,
]);

/** Server-only — never accepted from the browser. */
export const SERVER_ONLY_EVENTS: ReadonlySet<string> = new Set(
  SERVER_EVENT_LIST.filter((t) => !CLIENT_EVENTS.has(t)),
);

export function isClientEvent(type: unknown): type is ClientEventType {
  return typeof type === "string" && CLIENT_EVENTS.has(type);
}

export function isServerEvent(type: unknown): type is ServerEventType {
  return typeof type === "string" && SERVER_EVENTS.has(type);
}

export function isFpEvent(type: unknown): type is FpEventType {
  return typeof type === "string" && ALL_EVENTS.has(type);
}

/** Events that must reference a product / request / seller. */
export function requiresEntityId(type: string): boolean {
  return (
    type.startsWith("product_") ||
    type.startsWith("request_") ||
    type === "seller_profile_view"
  );
}

export const CHANNELS = [
  "organic_search",
  "social",
  "messaging",
  "paid",
  "referral",
  "email",
  "direct",
  "internal",
  "other",
] as const;
export type Channel = (typeof CHANNELS)[number];

export const DEVICES = ["mobile", "desktop", "tablet", "unknown"] as const;
export type DeviceKind = (typeof DEVICES)[number];

/** Meta keys kept per event type; everything else is dropped. */
export const META_ALLOWLIST: Readonly<Record<FpEventType, readonly string[]>> = {
  page_view: ["title", "entityType", "hasSearch", "hasFilters"],
  session_start: ["landingPath", "isNewVisitor"],
  engaged_session: ["engagedMs"],
  session_activity: ["engagedMsDelta"],

  product_impression: ["list", "position"],
  product_view: ["brand", "partType"],
  product_share: ["method"],
  product_contact_click: ["surface"],
  product_whatsapp_click: ["surface"],
  product_message_click: ["surface"],
  product_favourite: [],
  product_unfavourite: [],
  product_listing_created: ["brand", "partType"],
  product_listing_published: ["brand", "partType"],
  product_listing_sold: ["brand", "partType"],

  request_impression: [],
  request_view: [],
  request_created: [],
  request_contact_click: [],
  request_response: [],
  request_fulfilled: [],

  search_performed: ["q", "resultCount", "brand", "partType"],
  search_result_click: ["productId", "position"],
  search_no_results: ["q"],
  category_view: ["category"],
  filter_applied: ["filters"],
  sort_applied: ["sort"],

  registration_started: [],
  registration_completed: [],
  login_completed: [],
  phone_verification_completed: [],
  conversation_started: [],
  first_listing_created: [],
  first_request_created: [],

  seller_profile_view: [],
  buyer_enquiry: [],
  listing_reported: [],
};

/** Meta keys holding free text that may carry emails/phones. */
export const SEARCH_META_KEYS: ReadonlySet<string> = new Set(["q"]);
/** Meta keys holding a flat object (bounded entries). */
export const OBJECT_META_KEYS: ReadonlySet<string> = new Set(["filters"]);

export const MAX_META_STRING = 120;
export const MAX_META_OBJECT_KEYS = 8;
export const MAX_META_BYTES = 1000;
