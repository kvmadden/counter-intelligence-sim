import { describe, expect, it } from "vitest";
import { hashSeed, mulberry32, pick, shuffle } from "../../src/engine/rng.js";

const draw = (rng, n) => Array.from({ length: n }, () => rng());

describe("mulberry32", () => {
  it("replays one stream for one seed and stays inside the unit interval", () => {
    const first = draw(mulberry32(0), 4);
    expect(draw(mulberry32(0), 4)).toEqual(first);
    expect(first).toEqual([
      0.26642920868471265,
      0.0003297457005828619,
      0.2232720274478197,
      0.1462021479383111,
    ]);
    for (const value of first) {
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
    expect(mulberry32(1)()).toBeCloseTo(0.6270739405881613, 12);
    expect(mulberry32(0)()).not.toBe(mulberry32(1)());
  });

  it("folds every seed onto a uint32 before the first draw", () => {
    const first = (seed) => mulberry32(seed)();
    expect(first(1)).toBe(first(1 + 2 ** 32));
    expect(first(1)).toBe(first(1.9));
    expect(first(-1)).toBe(first(2 ** 32 - 1));
    expect(first(-1.2)).toBe(first(-1));
    expect(first(NaN)).toBe(first(0));
  });
});

describe("hashSeed", () => {
  it("hashes code units and stringifies values that are not already text", () => {
    expect(hashSeed("")).toBe(2166136261);
    expect(hashSeed("a")).toBe(3826002220);
    expect(hashSeed("ab")).toBe(1294271946);
    expect(hashSeed("ab")).not.toBe(hashSeed("ba"));
    expect(hashSeed("é")).not.toBe(hashSeed("e"));
    expect(hashSeed(null)).toBe(hashSeed("null"));
    expect(hashSeed(undefined)).toBe(hashSeed("undefined"));
    expect(hashSeed(0)).toBe(hashSeed("0"));
  });
});

describe("pick and shuffle", () => {
  const deck = ["LAYUP", "DUNK", "THREE", "SWAT"];

  it("scales a unit draw onto the list and returns undefined when the list is empty", () => {
    expect(pick(mulberry32(1), deck)).toBe("THREE");
    expect(pick(() => 0, deck)).toBe("LAYUP");
    expect(pick(() => 0.999999, deck)).toBe("SWAT");
    expect(pick(mulberry32(3), ["ONLY"])).toBe("ONLY");
    expect(pick(() => 0, [])).toBeUndefined();
    expect(deck).toEqual(["LAYUP", "DUNK", "THREE", "SWAT"]);
  });

  it("returns a new permutation for the seed and leaves the source list in place", () => {
    const source = [...deck];
    const once = shuffle(mulberry32(42), source);
    expect(once).toEqual(["LAYUP", "SWAT", "DUNK", "THREE"]);
    expect(once).not.toBe(source);
    expect(shuffle(mulberry32(42), source)).toEqual(once);
    expect(shuffle(mulberry32(7), source)).toEqual(["THREE", "DUNK", "SWAT", "LAYUP"]);
    expect(shuffle(mulberry32(7), source)).not.toEqual(once);

    const bag = ["A", "A", "B"];
    expect(shuffle(mulberry32(9), bag).slice().sort()).toEqual(["A", "A", "B"]);
    expect(shuffle(mulberry32(1), [])).toEqual([]);
    expect(shuffle(mulberry32(1), ["ONLY"])).toEqual(["ONLY"]);
    expect(source).toEqual(deck);
    expect(bag).toEqual(["A", "A", "B"]);
  });
});
