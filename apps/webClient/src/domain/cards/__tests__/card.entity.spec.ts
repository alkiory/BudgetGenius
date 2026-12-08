import { describe, expect, it } from "vitest";
import {
  CARD_LIMIT_REACHED_CODE,
  hasReachedCardLimit,
  isCardLimitReachedError,
  MAX_CARDS_PER_USER,
  type Card,
} from "../card.entity";

const card = (id: number): Card => ({
  id,
  name: `Card ${id}`,
  type: "debit",
  balance: 0,
});

describe("card limit helpers", () => {
  it("keeps the add action available below four cards", () => {
    expect(hasReachedCardLimit(undefined)).toBe(false);
    expect(hasReachedCardLimit([])).toBe(false);
    expect(hasReachedCardLimit([card(1), card(2), card(3)])).toBe(false);
  });

  it("blocks the add action at and above four cards", () => {
    expect(
      hasReachedCardLimit([card(1), card(2), card(3), card(4)]),
    ).toBe(true);
    expect(
      hasReachedCardLimit([card(1), card(2), card(3), card(4), card(5)]),
    ).toBe(true);
    expect(MAX_CARDS_PER_USER).toBe(4);
  });

  it("maps only the backend card-limit code to the limit message", () => {
    expect(
      isCardLimitReachedError({
        response: { data: { code: CARD_LIMIT_REACHED_CODE } },
      }),
    ).toBe(true);
    expect(
      isCardLimitReachedError({
        response: { data: { code: "SOMETHING_ELSE" } },
      }),
    ).toBe(false);
    expect(isCardLimitReachedError(new Error("Network Error"))).toBe(false);
  });
});
