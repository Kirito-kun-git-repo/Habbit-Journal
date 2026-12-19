import type { ISODate } from "@/lib/dates";

/**
 * Where an entry photo lives in storage: userId/habitId/date-uuid.ext. Both
 * stores and the offline layer build paths here, so the path a phone picks
 * with no network is the path the server keeps.
 */
export function photoPath(
  userId: string,
  habitId: string,
  date: ISODate,
  fileName: string,
  id: string = crypto.randomUUID(),
): string {
  const dot = fileName.lastIndexOf(".");
  const ext = dot > 0 ? fileName.slice(dot + 1).toLowerCase().replace(/[^a-z0-9]/g, "") : "";
  return `${userId}/${habitId}/${date}-${id}.${ext || "jpg"}`;
}
