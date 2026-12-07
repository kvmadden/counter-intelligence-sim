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

  it("reports zero width for an empty string", () => {
    expect(textW("")).toBe(0);
    expect(textW("", 2)).toBe(0);
    expect(textW("", 0)).toBe(0);
  });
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

  it("keeps a too-narrow line inside maxW instead of appending dots to most of the string", () => {
    expect(fitLine("HELLO", 0)).toBe("");
    expect(textW(fitLine("HELLO", 0))).toBeLessThanOrEqual(0);
    expect(fitLine("HELLO", 5)).toBe("H");
    expect(textW(fitLine("HELLO", 5))).toBeLessThanOrEqual(5);
    expect(fitLine("HELLO", textW(".."))).toBe("..");
    expect(textW(fitLine("HELLO WORLD", 40))).toBeLessThanOrEqual(40);
    expect(fitLine("HELLO", 0).endsWith("..")).toBe(false);
    expect(fitLine("HELLO", 5).endsWith("..")).toBe(false);
  });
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

  it("returns no lines when maxLines is 0", () => {
    expect(wrapText("one two three", 20, 1, 0)).toEqual([]);
    expect(wrapText("hello world", 80, 1, 0)).toEqual([]);
  });
});
