import mongoose, { Schema, Model } from "mongoose";

/** One document per IST calendar day. Counters are filled by the aggregation job. */
export type AnalyticsDailyDoc = {
  /** IST calendar day YYYY-MM-DD */
  day: string;
  pageViews: number;
  sessions: number;
  newVisitors: number;
  engagedSessions: number;
  productViews: number;
  impressions: number;
  /** Total contact-intent clicks (contactClicks + whatsappClicks + messageClicks). */
  contacts: number;
  contactClicks?: number;
  whatsappClicks?: number;
  messageClicks?: number;
  searches: number;
  zeroResultSearches: number;
  registrations: number;
  listings: number;
  requests: number;
  /** Exact distinct visitorIds seen that day. */
  uniqueVisitors: number;
  byChannel: Record<string, number>;
  byDevice: Record<string, number>;
  createdAt: Date;
  updatedAt: Date;
};

const counter = { type: Number, default: 0, min: 0 };

const AnalyticsDailySchema = new Schema<AnalyticsDailyDoc>(
  {
    day: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    pageViews: counter,
    sessions: counter,
    newVisitors: counter,
    engagedSessions: counter,
    productViews: counter,
    impressions: counter,
    contacts: counter,
    contactClicks: counter,
    whatsappClicks: counter,
    messageClicks: counter,
    searches: counter,
    zeroResultSearches: counter,
    registrations: counter,
    listings: counter,
    requests: counter,
    uniqueVisitors: counter,
    byChannel: { type: Schema.Types.Mixed, default: () => ({}) },
    byDevice: { type: Schema.Types.Mixed, default: () => ({}) },
  },
  { timestamps: true, minimize: false },
);

AnalyticsDailySchema.index({ day: 1 }, { unique: true });

export const AnalyticsDaily: Model<AnalyticsDailyDoc> =
  mongoose.models.AnalyticsDaily ||
  mongoose.model<AnalyticsDailyDoc>("AnalyticsDaily", AnalyticsDailySchema);
