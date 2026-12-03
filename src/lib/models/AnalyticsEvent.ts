import mongoose, { Schema, Model } from "mongoose";
import { RAW_TTL_DAYS, SCHEMA_VERSION } from "@/lib/fp-analytics/config";
import { CHANNELS, DEVICES, ALL_EVENTS } from "@/lib/fp-analytics/registry";

/**
 * Raw first-party analytics event (compact, allowlisted fields, no raw IP/UA).
 * `createdAt` is the server receive time and drives the TTL.
 */
export type AnalyticsEventDoc = {
  eventId: string;
  type: string;
  schemaVersion: number;
  /** Client event time, clamped server-side. */
  ts: Date;
  visitorId?: string;
  sessionId?: string;
  userId?: string;
  path?: string;
  entityId?: string;
  channel?: string;
  referrerHost?: string;
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  utmContent?: string;
  utmTerm?: string;
  device?: string;
  browser?: string;
  os?: string;
  country?: string;
  region?: string;
  meta?: Record<string, unknown>;
  createdAt: Date;
};

const AnalyticsEventSchema = new Schema<AnalyticsEventDoc>(
  {
    eventId: { type: String, required: true, maxlength: 80 },
    type: { type: String, required: true, enum: Array.from(ALL_EVENTS) },
    schemaVersion: { type: Number, default: SCHEMA_VERSION },
    ts: { type: Date, required: true },
    visitorId: { type: String, maxlength: 32 },
    sessionId: { type: String, maxlength: 32 },
    userId: { type: String, maxlength: 32 },
    path: { type: String, maxlength: 200 },
    entityId: { type: String, maxlength: 64 },
    channel: { type: String, enum: CHANNELS },
    referrerHost: { type: String, maxlength: 100 },
    utmSource: { type: String, maxlength: 60 },
    utmMedium: { type: String, maxlength: 60 },
    utmCampaign: { type: String, maxlength: 100 },
    utmContent: { type: String, maxlength: 100 },
    utmTerm: { type: String, maxlength: 100 },
    device: { type: String, enum: DEVICES },
    browser: { type: String, maxlength: 20 },
    os: { type: String, maxlength: 20 },
    country: { type: String, maxlength: 2 },
    region: { type: String, maxlength: 8 },
    meta: { type: Schema.Types.Mixed },
  },
  { timestamps: { createdAt: true, updatedAt: false }, minimize: true },
);

AnalyticsEventSchema.index({ eventId: 1 }, { unique: true });
AnalyticsEventSchema.index({ type: 1, createdAt: -1 });
AnalyticsEventSchema.index({ visitorId: 1, createdAt: -1 });
AnalyticsEventSchema.index({ entityId: 1, type: 1, createdAt: -1 });
AnalyticsEventSchema.index(
  { createdAt: 1 },
  { expireAfterSeconds: RAW_TTL_DAYS * 24 * 60 * 60 },
);

export const AnalyticsEvent: Model<AnalyticsEventDoc> =
  mongoose.models.AnalyticsEvent ||
  mongoose.model<AnalyticsEventDoc>("AnalyticsEvent", AnalyticsEventSchema);
