import { describe, expect, it } from "vitest";
import { fitLine, textW, wrapText } from "../../src/engine/canvas/font.js";

describe("text width", () => {
  it("counts a 5px glyph plus a 1px gap and drops the trailing gap", () => {
    expect(textW("A")).toBe(5);
    expect(textW("AB")).toBe(11);
    expect(textW("A", 2)).toBe(10);
    expect(textW("AB", 2)).toBe(22);
    expect(textW("HI YO")).toBe(29);
    // A missing or zero scale uses the 1x advance.
    expect(textW("A", 0)).toBe(textW("A"));
    expect(textW("A", undefined)).toBe(5);
  });

  // The width formula subtracts one spacing unit even when there are no glyphs,
  // so the empty string is reported as -1 at 1x and -2 at 2x. Left unfixed on purpose.
  it.todo("reports zero width for an empty string");
});

describe("fitLine", () => {
  it("keeps a line that already fits and ellipsizes one that does not", () => {
    expect(fitLine("hello", 80)).toBe("hello");
    expect(fitLine("HELLO", textW("HELLO"))).toBe("HELLO");
    expect(fitLine("HI", 40)).toBe("HI");

    const fitted = fitLine("HELLO WORLD", 40);
    expect(fitted).toBe("HELL..");
    expect(fitted.endsWith("..")).toBe(true);
    expect(textW(fitted)).toBeLessThanOrEqual(40);
    expect(textW(fitted)).toBeGreaterThan(0);
  });

  // The fitter budgets at least one character, then slices budget-2. A budget of
  // 1 uses slice(0, -1), which keeps almost the whole string and then appends
  // "..", so "HELLO" at maxW 0 or 5 becomes "HELL.." and grows. Left unfixed on purpose.
  it.todo("keeps a too-narrow line inside maxW instead of appending dots to most of the string");
});

describe("wrapText", () => {
  it("uppercases, collapses whitespace, and stops at maxLines", () => {
    expect(wrapText("")).toEqual([]);
    expect(wrapText("   ")).toEqual([]);
    expect(wrapText("hello   world", 80)).toEqual(["HELLO WORLD"]);
    expect(wrapText("hello world this is fine", 40)).toEqual(["HELLO", "WORLD"]);
    expect(wrapText("one two three four", 20, 1, 1)).toEqual(["ONE"]);
    expect(wrapText("hi", 80, 1, 5)).toEqual(["HI"]);
    for (const line of wrapText("hello world this is fine", 40)) {
      expect(textW(line)).toBeLessThanOrEqual(40);
    }
  });

  it("cuts an overlong word that cannot sit on the line, and keeps one that can", () => {
    expect(wrapText("ABCDEFGHIJKLMNO", 85)).toEqual(["ABCDEFGHIJKL.."]);
    expect(textW("ABCDEFGHIJKL..")).toBeLessThanOrEqual(85);
    expect(wrapText("ABCDEFGHIJKLMNO", 200)).toEqual(["ABCDEFGHIJKLMNO"]);
  });

  // maxLines || 2 treats an explicit 0 as the default. "one two three" at a
  // 20px measure still returns two lines. Left unfixed on purpose.
  it.todo("returns no lines when maxLines is 0");
});
