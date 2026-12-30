/** Household profile shown on Who's Watching (backed by a Jellyfin user). */
export type WatchProfile = {
  id: string;
  name: string;
  /** Jellyfin requires a password for AuthenticateByName. */
  hasPassword: boolean;
  /**
   * Heuristic kids mark from Jellyfin `Policy.MaxParentalRating` when present
   * (≤ 10). Full kids home filtering is a follow-up.
   */
  kids: boolean;
  primaryImageTag?: string;
};

/**
 * Jellyfin stores an optional integer parental ceiling. Treat a low ceiling as a
 * kids-oriented profile for the Who's Watching badge — not a full content filter.
 */
export function isKidsParentalRating(maxParentalRating: number | null | undefined): boolean {
  return maxParentalRating != null && Number.isFinite(maxParentalRating) && maxParentalRating <= 10;
}
