import mongoose, { Schema, Model } from "mongoose";

export type AnalyticsProductDailyDoc = {
  /** IST calendar day YYYY-MM-DD */
  day: string;
  productId: string;
  impressions: number;
  views: number;
  uniqueViewers: number;
  contactClicks: number;
  whatsappClicks: number;
  messageClicks: number;
  favourites: number;
  createdAt: Date;
  updatedAt: Date;
};

const counter = { type: Number, default: 0, min: 0 };

const AnalyticsProductDailySchema = new Schema<AnalyticsProductDailyDoc>(
  {
    day: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    productId: { type: String, required: true, maxlength: 64 },
    impressions: counter,
    views: counter,
    uniqueViewers: counter,
    contactClicks: counter,
    whatsappClicks: counter,
    messageClicks: counter,
    favourites: counter,
  },
  { timestamps: true },
);

AnalyticsProductDailySchema.index({ day: 1, productId: 1 }, { unique: true });
AnalyticsProductDailySchema.index({ productId: 1, day: -1 });

export const AnalyticsProductDaily: Model<AnalyticsProductDailyDoc> =
  mongoose.models.AnalyticsProductDaily ||
  mongoose.model<AnalyticsProductDailyDoc>(
    "AnalyticsProductDaily",
    AnalyticsProductDailySchema,
  );
