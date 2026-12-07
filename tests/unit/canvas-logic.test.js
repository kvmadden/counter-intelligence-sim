import { describe, expect, it } from "vitest";
import { BAL, CHARS } from "../../src/engine/canvas/data.js";
import { L, mulberry32, setCharIndex } from "../../src/engine/canvas/logic.js";
import { mulberry32 as sharedMulberry32 } from "../../src/engine/rng.js";

const GOOD = { q: "good", tech: "ACKNOWLEDGE" };
const ADEQUATE = { q: "adequate", tech: "INFORM" };
const BAD = { q: "bad", tech: "LECTURE" };
const PLAIN = { cleanBonus: 0, sticky: false };
const OBJECTION = { doubt: 4 };

function graded(partial) {
  return L.gradeEncounter({
    stats: { good: 0, adequate: 0, bad: 0, shots: 0, made: 0, exchanges: 0, ...partial },
  });
}

describe("a new encounter", () => {
  it("copies that character's trust, goal count and the shared pitch clock", () => {
    const steve = L.newEnc(0);
    expect(steve.id).toBe(CHARS[0].id);
    expect(steve.charIdx).toBe(0);
    expect(steve.trust).toBe(CHARS[0].startTrust);
    expect(steve.need).toBe(CHARS[0].goals);
    expect(steve.goals).toBe(0);
    expect(steve.doubt).toBe(0);
    expect(steve.clock).toBe(BAL.PITCH_CLOCK);
    expect(steve.heat).toBe(0);
    expect(steve.fire).toBe(false);
    expect(steve.forcedUsed).toBe(false);
    expect(steve.stats).toEqual({ good: 0, adequate: 0, bad: 0, shots: 0, made: 0, exchanges: 0 });

    setCharIndex(1);
    expect(L.newEnc().id).toBe(CHARS[1].id);
    setCharIndex(0);
    expect(L.newEnc(3).id).toBe(CHARS[3].id);
    expect(L.newEnc(3).trust).toBe(CHARS[3].startTrust);
    expect(L.newEnc(3).need).toBe(CHARS[3].goals);
  });

  it("throws when the character index is not on the ladder", () => {
    expect(() => L.newEnc(99)).toThrow(TypeError);
    expect(() => L.newEnc(-1)).toThrow(TypeError);
  });
});

describe("objection draws", () => {
  it("walks the unused pool, then opens it again only after every objection has been used", () => {
    const pool = CHARS[0].objections;
    const enc = L.newEnc(0);
    delete enc.usedObjs;

    const forward = [];
    for (let i = 0; i < pool.length; i += 1) forward.push(L.pickObjection(enc, () => 0));
    forward.forEach((objection, index) => expect(objection).toBe(pool[index]));
    expect(enc.usedObjs[0]).toBe(true);
    expect(Object.keys(enc.usedObjs)).toHaveLength(pool.length);

    const again = L.pickObjection(enc, () => 0);
    expect(again).toBe(pool[0]);
    expect(enc.usedObjs).toEqual({ 0: true });

    const reverseEnc = L.newEnc(0);
    const reverse = [];
    for (let i = 0; i < pool.length; i += 1) reverse.push(L.pickObjection(reverseEnc, () => 0.999999));
    expect(reverse.map((objection) => pool.indexOf(objection))).toEqual([...pool.keys()].reverse());
    expect(pool.map((objection) => objection.text)).toEqual(CHARS[0].objections.map((objection) => objection.text));
  });

  it("keeps a character's own pool when the global character index moves", () => {
    const enc = L.newEnc(0);
    setCharIndex(3);
    expect(L.pickObjection(enc, () => 0)).toBe(CHARS[0].objections[0]);
    setCharIndex(0);
  });

  it("returns without recursing when the character has no objections", () => {
    const enc = L.newEnc(0);
    const saved = CHARS[0].objections;
    CHARS[0].objections = [];
    try {
      expect(L.pickObjection(enc, () => {
        throw new Error("nothing to draw");
      })).toBeNull();
      expect(enc.usedObjs).toEqual({});
    } finally {
      CHARS[0].objections = saved;
    }
  });
});

describe("response scoring", () => {
  it("adds clean trust, builds heat to a fire on the third good answer, and clamps both meters", () => {
    const enc = L.newEnc(0);
    const char = { cleanBonus: 0, sticky: false };
    let last = null;
    for (let i = 0; i < 2; i += 1) last = L.applyResponse(enc, GOOD, OBJECTION, char);
    expect(enc.heat).toBe(2);
    expect(enc.fire).toBe(false);
    expect(last.ignited).toBe(false);
    expect(last.trustGain).toBe(BAL.CLEAN_TRUST);
    expect(last.doubtGain).toBe(0);
    expect(enc.doubt).toBe(0);

    last = L.applyResponse(enc, GOOD, OBJECTION, char);
    expect(enc.heat).toBe(BAL.HEAT_MAX);
    expect(enc.fire).toBe(true);
    expect(last.ignited).toBe(true);
    expect(last.result).toBe("good");
    expect(last.technique).toBe("ACKNOWLEDGE");

    enc.trust = BAL.TRUST_MAX - 1;
    last = L.applyResponse(enc, GOOD, OBJECTION, char);
    expect(enc.trust).toBe(BAL.TRUST_MAX);
    expect(enc.heat).toBe(BAL.HEAT_MAX);
    expect(last.ignited).toBe(false);
    expect(last.trustGain).toBe(BAL.CLEAN_TRUST);
    expect(enc.stats.good).toBe(4);
    expect(enc.stats.exchanges).toBe(4);
  });

  it("uses the character clean bonus when the caller does not pass a card", () => {
    const enc = L.newEnc(0);
    const result = L.applyResponse(enc, GOOD, OBJECTION);
    expect(result.trustGain).toBe(BAL.CLEAN_TRUST + CHARS[0].cleanBonus);
    expect(enc.trust).toBe(CHARS[0].startTrust + BAL.CLEAN_TRUST + CHARS[0].cleanBonus);
  });

  it("gives an adequate answer a fixed small trust gain and leaves heat alone", () => {
    const enc = L.newEnc(0);
    enc.heat = 2;
    enc.fire = true;
    const before = enc.trust;
    const result = L.applyResponse(enc, ADEQUATE, OBJECTION, PLAIN);
    expect(result).toMatchObject({
      kind: "response",
      result: "adequate",
      trustGain: 4,
      doubtGain: 0,
      ignited: false,
      heat: 2,
      technique: "INFORM",
    });
    expect(enc.trust).toBe(before + 4);
    expect(enc.heat).toBe(2);
    expect(enc.fire).toBe(true);
    expect(enc.doubt).toBe(0);
    expect(enc.stats.adequate).toBe(1);
  });

  it("wipes heat on a bad answer and adds one extra doubt when the worry is sticky", () => {
    const cool = L.newEnc(0);
    cool.heat = 2;
    cool.fire = true;
    const plain = L.applyResponse(cool, BAD, OBJECTION, PLAIN);
    expect(plain.doubtGain).toBe(OBJECTION.doubt);
    expect(plain.trustGain).toBe(0);
    expect(plain.technique).toBeNull();
    expect(cool.trust).toBe(CHARS[0].startTrust);
    expect(cool.heat).toBe(0);
    expect(cool.fire).toBe(false);
    expect(cool.doubt).toBe(OBJECTION.doubt);
    expect(cool.stats.bad).toBe(1);

    const sticky = L.newEnc(3);
    const hot = L.applyResponse(sticky, BAD, { doubt: 4 }, { cleanBonus: 0, sticky: true });
    expect(hot.doubtGain).toBe(5);
    expect(sticky.doubt).toBe(5);
    expect(sticky.trust).toBe(CHARS[3].startTrust);
  });

  it("counts an unknown response quality as a bad exchange instead of storing NaN", () => {
    const enc = L.newEnc(0);
    const result = L.applyResponse(enc, { q: "mystery", tech: "LECTURE" }, OBJECTION, PLAIN);
    expect(result).toMatchObject({
      kind: "response",
      result: "bad",
      trustGain: 0,
      doubtGain: OBJECTION.doubt,
      technique: null,
    });
    expect(enc.stats.bad).toBe(1);
    expect(enc.stats.exchanges).toBe(1);
    expect(enc.stats.good).toBe(0);
    expect(enc.stats.adequate).toBe(0);
    expect(Object.hasOwn(enc.stats, "mystery")).toBe(false);
    expect(enc.doubt).toBe(OBJECTION.doubt);
    expect(enc.heat).toBe(0);
    expect(enc.fire).toBe(false);
    for (const value of Object.values(enc.stats)) expect(Number.isNaN(value)).toBe(false);
  });
});

describe("pitch odds and results", () => {
  it("adds trust, fire and the one-time clock bonus, then clamps to 5 through 100 percent", () => {
    const enc = L.newEnc(0);
    enc.trust = 0;
    enc.fire = false;
    enc.clock = BAL.PITCH_CLOCK;
    const noDraw = () => {
      throw new Error("pitch odds must not draw");
    };
    expect(L.pitchOdds(enc, "THREE", noDraw)).toBeCloseTo(0.15, 12);
    enc.fire = true;
    expect(L.pitchOdds(enc, "THREE", noDraw)).toBeCloseTo(0.65, 12);
    enc.fire = false;
    enc.clock = 0;
    expect(L.pitchOdds(enc, "THREE", noDraw)).toBeCloseTo(0.25, 12);
    enc.fire = true;
    expect(L.pitchOdds(enc, "THREE", noDraw)).toBeCloseTo(0.75, 12);
    enc.forcedUsed = true;
    expect(L.pitchOdds(enc, "THREE", noDraw)).toBeCloseTo(0.65, 12);

    enc.trust = -1000;
    enc.fire = false;
    enc.clock = 10;
    enc.forcedUsed = false;
    expect(L.pitchOdds(enc, "THREE", noDraw)).toBe(0.05);

    enc.trust = 100;
    expect(L.pitchOdds(enc, "LAYUP", noDraw)).toBe(1);
    enc.fire = true;
    expect(L.pitchOdds(enc, "LAYUP", noDraw)).toBe(1);
    enc.clock = 1;
    expect(L.pitchOdds(enc, "LAYUP", noDraw)).toBe(1);
  });

  it("scores a made shot, spends fire, and arms the clock bonus only at zero", () => {
    const made = L.newEnc(0);
    made.trust = 0;
    made.fire = true;
    made.heat = BAL.HEAT_MAX;
    made.clock = 30;
    const sunk = L.applyPitch(made, "DUNK", () => 0);
    expect(sunk.made).toBe(true);
    expect(sunk.kind).toBe("pitch");
    expect(made.goals).toBe(BAL.SHOT_GOALS.DUNK);
    expect(made.fire).toBe(false);
    expect(made.heat).toBe(0);
    expect(made.doubt).toBe(0);
    expect(made.forcedUsed).toBe(false);
    expect(made.trust).toBe(0);
    expect(made.stats.shots).toBe(1);
    expect(made.stats.made).toBe(1);

    const missed = L.newEnc(0);
    missed.trust = 0;
    missed.fire = true;
    missed.heat = BAL.HEAT_MAX;
    missed.clock = 0;
    const firstOdds = L.pitchOdds(missed, "THREE", () => 0);
    const air = L.applyPitch(missed, "THREE", () => 0.99);
    expect(firstOdds).toBeCloseTo(0.75, 12);
    expect(air.made).toBe(false);
    expect(air.roll).toBe(0.99);
    expect(missed.goals).toBe(0);
    expect(missed.doubt).toBe(BAL.SHOT_FAIL_DOUBT.THREE);
    expect(missed.fire).toBe(false);
    expect(missed.heat).toBe(0);
    expect(missed.forcedUsed).toBe(true);
    expect(missed.stats.shots).toBe(1);
    expect(missed.stats.made).toBe(0);
    expect(L.pitchOdds(missed, "THREE", () => 0)).toBeCloseTo(0.15, 12);

    const later = L.newEnc(0);
    later.clock = 10;
    L.applyPitch(later, "LAYUP", () => 0);
    expect(later.forcedUsed).toBe(false);
    expect(later.goals).toBe(BAL.SHOT_GOALS.LAYUP);
    later.clock = 0;
    expect(L.pitchOdds(later, "LAYUP", () => 0)).toBeGreaterThan(L.pitchOdds({ ...later, clock: 10, forcedUsed: false, trust: later.trust, fire: false }, "LAYUP", () => 0));
  });

  it("rejects an unknown shot id without setting doubt to NaN", () => {
    const enc = L.newEnc(0);
    enc.doubt = 3;
    enc.trust = 40;
    enc.fire = true;
    enc.heat = BAL.HEAT_MAX;
    const rng = () => 0.99;
    expect(L.pitchOdds(enc, "NOPE", rng)).toBe(0);
    expect(Number.isNaN(L.pitchOdds(enc, "NOPE", rng))).toBe(false);
    const result = L.applyPitch(enc, "NOPE", rng);
    expect(result).toMatchObject({ kind: "pitch", made: false, rejected: true, odds: 0, shot: { id: "NOPE" } });
    expect(enc.doubt).toBe(3);
    expect(Number.isNaN(enc.doubt)).toBe(false);
    expect(enc.goals).toBe(0);
    expect(enc.fire).toBe(true);
    expect(enc.heat).toBe(BAL.HEAT_MAX);
    expect(enc.trust).toBe(40);
    expect(enc.forcedUsed).toBe(false);
    expect(enc.stats).toEqual({ good: 0, adequate: 0, bad: 0, shots: 0, made: 0, exchanges: 0 });
  });
});

describe("encounter grades", () => {
  it("grades listening, addressing and the recommendation on the exact cutoffs", () => {
    expect(graded({ good: 7, adequate: 3 }).listen).toBe("A");
    expect(graded({ good: 5, adequate: 5 }).listen).toBe("B");
    expect(graded({ good: 3, adequate: 7 }).listen).toBe("C");
    expect(graded({ good: 2, adequate: 8 }).listen).toBe("F");

    expect(graded({ good: 9, bad: 1 }).address).toBe("A");
    expect(graded({ good: 3, bad: 1 }).address).toBe("B");
    expect(graded({ good: 3, bad: 2 }).address).toBe("C");
    expect(graded({ good: 1, bad: 1 }).address).toBe("F");

    expect(graded({ good: 1, shots: 10, made: 7 }).recommend).toBe("A");
    expect(graded({ good: 1, shots: 10, made: 5 }).recommend).toBe("B");
    expect(graded({ good: 1, shots: 10, made: 3 }).recommend).toBe("C");
    expect(graded({ good: 1, shots: 10, made: 2 }).recommend).toBe("F");
    expect(graded({ good: 1, shots: 4, made: 0 }).recommend).toBe("F");
    expect(graded({ good: 1, shots: 0, made: 0 }).recommend).toBe("F");
  });

  it("returns bare failing marks when nobody has spoken, and rates once they have", () => {
    expect(L.gradeEncounter({})).toEqual({ listen: "F", address: "F", recommend: "F" });
    expect(graded({})).toEqual({ listen: "F", address: "F", recommend: "F" });

    const gradedMix = graded({ good: 7, adequate: 3, bad: 0, shots: 10, made: 7 });
    expect(gradedMix.listen).toBe("A");
    expect(gradedMix.address).toBe("A");
    expect(gradedMix.recommend).toBe("A");
    expect(gradedMix.empathyPct).toBeCloseTo(0.7, 12);
    expect(gradedMix.badPct).toBe(0);
    expect(gradedMix.shotQuality).toBeCloseTo(0.7, 12);
  });

  it("grades the recommendation from made shots even when no dialogue quality was recorded", () => {
    const both = graded({ shots: 2, made: 2 });
    expect(both.listen).toBe("F");
    expect(both.address).toBe("F");
    expect(both.recommend).toBe("A");
    expect(both.shotQuality).toBe(1);
    expect(graded({ shots: 10, made: 5 }).recommend).toBe("B");
    expect(graded({ shots: 10, made: 3 }).recommend).toBe("C");
    expect(graded({ shots: 10, made: 2 }).recommend).toBe("F");
    expect(graded({ shots: 4, made: 0 })).toEqual({
      listen: "F",
      address: "F",
      recommend: "F",
      empathyPct: 0,
      badPct: 0,
      shotQuality: 0,
    });
  });
});

describe("encounter rng", () => {
  it("matches the shared mulberry stream for the same seed", () => {
    const local = mulberry32(42);
    const shared = sharedMulberry32(42);
    const draws = [local(), local(), local()];
    expect(draws).toEqual([shared(), shared(), shared()]);
    expect(draws).toEqual([
      0.6011037519201636,
      0.44829055899754167,
      0.8524657934904099,
    ]);
    for (const value of draws) {
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
  });
});
