import type { Types } from "mongoose";
import { connectDB } from "@/lib/db/connect";
import { User } from "@/lib/models/User";

/**
 * Blocked accounts whose approved listings must stay off public surfaces.
 * Admin block only sets `isBlocked`; listings themselves stay `approved`.
 */
export async function loadBlockedTechnicianObjectIds(): Promise<
  Types.ObjectId[]
> {
  await connectDB();
  const rows = await User.find({ isBlocked: true }).select("_id").lean();
  return rows.map((row) => row._id as Types.ObjectId);
}

export function technicianNotIn(
  ids: Types.ObjectId[],
): { technician: { $nin: Types.ObjectId[] } } | Record<string, never> {
  if (ids.length === 0) return {};
  return { technician: { $nin: ids } };
}

/** Merge a blocked-seller exclusion into an existing product query. */
export async function excludeBlockedSellers<T extends Record<string, unknown>>(
  query: T,
): Promise<T> {
  if (query.technician) return query;
  const ids = await loadBlockedTechnicianObjectIds();
  if (ids.length === 0) return query;
  return { ...query, ...technicianNotIn(ids) };
}
