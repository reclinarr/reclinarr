import { describe, expect, it } from "vitest";
import { isKidsParentalRating } from "./profiles.js";

describe("isKidsParentalRating", () => {
  it("marks low parental ceilings as kids", () => {
    expect(isKidsParentalRating(0)).toBe(true);
    expect(isKidsParentalRating(10)).toBe(true);
  });

  it("leaves unlimited or adult ceilings unmarked", () => {
    expect(isKidsParentalRating(null)).toBe(false);
    expect(isKidsParentalRating(undefined)).toBe(false);
    expect(isKidsParentalRating(13)).toBe(false);
    expect(isKidsParentalRating(100)).toBe(false);
  });
});
