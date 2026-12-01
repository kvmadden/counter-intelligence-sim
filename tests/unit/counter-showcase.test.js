import { describe, expect, it } from "vitest";
import { TREES } from "../../src/counter/trees/index.js";
import { SHARED, TAKES, atFork, offersFor, playThrough, startShowcase, step, summaryOf, takeOf } from "../../src/counter/showcase.js";

// The public field demo plays Jordan's file through the real engine. It may choose the
// order of moves, never the words, and the listening take must land above the pushing one.

const toFork = () => SHARED.reduce((run, move) => step(run, move), startShowcase());

describe("the field demo script", () => {
  it("offers both takes at the fork and only the scripted line elsewhere", () => {
    expect(offersFor(startShowcase(), null).map((offer) => offer.id)).toEqual([SHARED[0]]);
    const fork = toFork();
    expect(atFork(fork, null)).toBe(true);
    expect(offersFor(fork, null).map((offer) => offer.id)).toEqual([TAKES.listen.moves[0], TAKES.push.moves[0]]);
  });

  it("uses only lines written in the tree", () => {
    const authored = new Set();
    const collect = (value) => (Array.isArray(value) ? value.forEach((variant) => authored.add(variant.text)) : authored.add(value));
    const tree = TREES.jordan;
    for (const node of Object.values(tree.nodes)) {
      collect(node.line);
      for (const choice of node.choices) { collect(choice.label); if (choice.reply !== undefined) collect(choice.reply); }
    }
    for (const takeId of Object.keys(TAKES)) {
      for (const beat of playThrough(takeId).transcript) expect(authored.has(beat.text), beat.text).toBe(true);
    }
  });

  it("ranks the listening take at the top and the pushing take below a respectful no", () => {
    const listen = summaryOf(playThrough("listen"));
    const push = summaryOf(playThrough("push"));
    expect(listen.tier.rank).toBe(6);
    expect(listen.ending.best).toBe(true);
    expect(push.tier.rank).toBe(2);
    expect(push.method).toMatch(/pressure/);
    expect(listen.tier.rank).toBeGreaterThan(push.tier.rank);
  });

  it("names the take from the fork move and carries the move's own note", () => {
    for (const takeId of Object.keys(TAKES)) {
      const run = playThrough(takeId);
      expect(takeOf(run)).toBe(takeId);
      expect(summaryOf(run).pivot).toBeTruthy();
    }
  });

  it("cites every fact used, with its review status", () => {
    const { sources } = summaryOf(playThrough("listen"));
    expect(sources.length).toBeGreaterThan(0);
    for (const source of sources) { expect(source.url).toMatch(/^https:\/\/www\.cdc\.gov\//); expect(source.label).toBeTruthy(); }
    expect(summaryOf(playThrough("push")).sources).toEqual([]);
  });
});
