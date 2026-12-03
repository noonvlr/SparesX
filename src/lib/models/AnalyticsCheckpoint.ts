import mongoose, { Schema, Model } from "mongoose";

/** Aggregation watermarks and ingest health counters. */
export type AnalyticsCheckpointDoc = {
  key: string;
  cursor?: { createdAt?: Date; id?: string };
  /** Overlap lock for the aggregation job. */
  runningUntil?: Date;
  lastRunAt?: Date;
  lastSuccessAt?: Date;
  lastError?: string;
  stats: Record<string, number>;
  createdAt: Date;
  updatedAt: Date;
};

const AnalyticsCheckpointSchema = new Schema<AnalyticsCheckpointDoc>(
  {
    key: { type: String, required: true, maxlength: 64 },
    cursor: {
      type: new Schema(
        {
          createdAt: { type: Date },
          id: { type: String, maxlength: 64 },
        },
        { _id: false },
      ),
    },
    runningUntil: { type: Date },
    lastRunAt: { type: Date },
    lastSuccessAt: { type: Date },
    lastError: { type: String, maxlength: 300 },
    stats: { type: Schema.Types.Mixed, default: () => ({}) },
  },
  { timestamps: true, minimize: false },
);

AnalyticsCheckpointSchema.index({ key: 1 }, { unique: true });

export const AnalyticsCheckpoint: Model<AnalyticsCheckpointDoc> =
  mongoose.models.AnalyticsCheckpoint ||
  mongoose.model<AnalyticsCheckpointDoc>(
    "AnalyticsCheckpoint",
    AnalyticsCheckpointSchema,
  );
