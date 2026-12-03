import mongoose, { Schema, Model } from "mongoose";

export type AnalyticsSearchDailyDoc = {
  /** IST calendar day YYYY-MM-DD */
  day: string;
  /** Lower-cased, redacted query (see searchQueryKey). */
  queryKey: string;
  searches: number;
  uniqueSearchers: number;
  zeroResults: number;
  resultClicks: number;
  contacts: number;
  createdAt: Date;
  updatedAt: Date;
};

const counter = { type: Number, default: 0, min: 0 };

const AnalyticsSearchDailySchema = new Schema<AnalyticsSearchDailyDoc>(
  {
    day: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    queryKey: { type: String, required: true, maxlength: 120 },
    searches: counter,
    uniqueSearchers: counter,
    zeroResults: counter,
    resultClicks: counter,
    contacts: counter,
  },
  { timestamps: true },
);

AnalyticsSearchDailySchema.index({ day: 1, queryKey: 1 }, { unique: true });
AnalyticsSearchDailySchema.index({ queryKey: 1, day: -1 });

export const AnalyticsSearchDaily: Model<AnalyticsSearchDailyDoc> =
  mongoose.models.AnalyticsSearchDaily ||
  mongoose.model<AnalyticsSearchDailyDoc>(
    "AnalyticsSearchDaily",
    AnalyticsSearchDailySchema,
  );
