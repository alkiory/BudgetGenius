import { describe, expect, it } from "vitest";
import {
  DEFAULT_FINNY_VISIBILITY,
  FINNY_VISIBILITY_STORAGE_KEY,
  parseFinnyVisibility,
  readFinnyVisibility,
  writeFinnyVisibility,
} from "../finnyVisibilityContext";

function createStorage(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial));

  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
    value: (key: string) => values.get(key) ?? null,
  };
}

describe("Finny visibility persistence", () => {
  it("defaults to minimized when there is no saved preference", () => {
    expect(parseFinnyVisibility(null)).toBe(DEFAULT_FINNY_VISIBILITY);
    expect(readFinnyVisibility(createStorage())).toBe(DEFAULT_FINNY_VISIBILITY);
  });

  it("reads each supported state from its dedicated key", () => {
    for (const visibility of ["open", "minimized", "hidden"] as const) {
      const storage = createStorage({
        [FINNY_VISIBILITY_STORAGE_KEY]: JSON.stringify(visibility),
      });

      expect(readFinnyVisibility(storage)).toBe(visibility);
    }
  });

  it("falls back to minimized for corrupt, unknown or legacy values", () => {
    for (const raw of [
      "{",
      "null",
      "true",
      '"away"',
      '{"state":"hidden"}',
      "hidden",
      "",
    ]) {
      expect(parseFinnyVisibility(raw)).toBe(DEFAULT_FINNY_VISIBILITY);
    }
  });

  it("writes the state as JSON under the dedicated key", () => {
    const storage = createStorage();

    writeFinnyVisibility(storage, "hidden");

    expect(storage.value(FINNY_VISIBILITY_STORAGE_KEY)).toBe(
      JSON.stringify("hidden"),
    );
  });

  it("does not throw when storage is blocked or returns invalid data", () => {
    const blocked = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    };

    expect(readFinnyVisibility(blocked)).toBe(DEFAULT_FINNY_VISIBILITY);
    expect(() => writeFinnyVisibility(blocked, "open")).not.toThrow();
  });
});
