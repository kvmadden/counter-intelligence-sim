import { describe, expect, it } from "vitest";
import { TREES } from "../../src/counter/trees/index.js";
import { SHARED, TAKES, TAKE_IDS, atFork, atForkRun, offersFor, playThrough, startShowcase, summaryOf, takeOf } from "../../src/counter/showcase.js";

// The public field demo plays Jordan's file through the real engine. It may choose the
// order of moves, never the words. Four of the game's own answers at the fork, each
// with its own reply, and listening must land highest while pushing lands lowest.

describe("the field demo script", () => {
  it("offers four different answers at the fork and only the scripted line elsewhere", () => {
    expect(offersFor(startShowcase(), null).map((offer) => offer.id)).toEqual([SHARED[0]]);
    const fork = atForkRun();
    expect(atFork(fork, null)).toBe(true);
    const offers = offersFor(fork, null);
    expect(offers.map((offer) => offer.id)).toEqual(TAKE_IDS.map((id) => TAKES[id].moves[0]));
    expect(new Set(offers.map((offer) => offer.family)).size).toBeGreaterThanOrEqual(3);
  });

  it("gives each answer its own reply and its own ending", () => {
    const replies = TAKE_IDS.map((id) => playThrough(id).transcript[SHARED.length * 2 + 2].text);
    expect(new Set(replies).size).toBe(TAKE_IDS.length);
    const endings = TAKE_IDS.map((id) => summaryOf(playThrough(id)).ending.id);
    expect(new Set(endings).size).toBe(TAKE_IDS.length);
  });

  it("uses only lines written in the tree", () => {
    const authored = new Set();
    const collect = (value) => (Array.isArray(value) ? value.forEach((variant) => authored.add(variant.text)) : authored.add(value));
    for (const node of Object.values(TREES.jordan.nodes)) {
      collect(node.line);
      for (const choice of node.choices) { collect(choice.label); if (choice.reply !== undefined) collect(choice.reply); }
    }
    for (const id of TAKE_IDS) for (const beat of playThrough(id).transcript) expect(authored.has(beat.text), beat.text).toBe(true);
  });

  it("ranks asking at the top and pushing below every other answer", () => {
    const rank = (id) => summaryOf(playThrough(id)).tier.rank;
    expect(rank("ask")).toBe(6);
    expect(rank("push")).toBe(2);
    for (const id of TAKE_IDS.filter((id) => id !== "push")) expect(rank(id)).toBeGreaterThan(rank("push"));
    expect(summaryOf(playThrough("push")).method).toMatch(/pressure/);
  });

  it("names the take from the fork move and carries the move's own note", () => {
    for (const id of TAKE_IDS) {
      const run = playThrough(id);
      expect(takeOf(run)).toBe(id);
      expect(summaryOf(run).pivot).toBeTruthy();
    }
  });

  it("cites every fact used, with its review status", () => {
    for (const id of TAKE_IDS) {
      for (const source of summaryOf(playThrough(id)).sources) { expect(source.url).toMatch(/^https:\/\/www\.cdc\.gov\//); expect(source.label).toBeTruthy(); }
    }
    expect(summaryOf(playThrough("push")).sources).toEqual([]);
  });
});
