import { beforeEach, describe, expect, it } from "vitest";
import { BAL, T } from "../../src/engine/canvas/data.js";
import { SC, G } from "../../src/engine/canvas/game.js";
import { ST } from "../../src/engine/canvas/state.js";

function reachChoice() {
  SC.newGame();
  SC.setSeed(42);
  SC.press("Enter");
  SC.press("Enter");
  SC.step(T.INTRO);
  SC.step(T.OBJCARD);
  SC.step(100);
  SC.step(T.YOUCARD);
}

beforeEach(() => {
  SC.newGame();
  SC.setSeed(42);
});

describe("the shift state machine", () => {
  it("boots on the title and freezes time plus input while paused", () => {
    expect(G.mode).toBe("title");
    expect(G.st).toBe(ST.INTRO);
    expect(G.paused).toBe(false);
    expect(G.cleared).toEqual([false, false, false, false]);
    expect(SC.timeline().map((mark) => mark.name)).toEqual(["boot"]);
    expect(SC.pitchOdds("LAYUP")).toBe(0);

    expect(SC.key("p")).toBe("pause");
    expect(G.paused).toBe(true);
    SC.step(5);
    SC.click(0, 0);
    expect(G.time).toBe(0);
    expect(G.mode).toBe("title");
    expect(SC.key("Enter")).toBe("paused");
    expect(SC.key("m")).toBe("paused");
    expect(G.mode).toBe("title");

    expect(SC.key("P")).toBe("pause");
    expect(G.paused).toBe(false);
    SC.key("p");
    expect(SC.key("Escape")).toBe("pause");
    expect(G.paused).toBe(false);
    expect(G.mode).toBe("title");
  });

  it("opens the ladder from enter or a click inside the screen, and ignores a click outside it", () => {
    SC.click(481, 0);
    SC.click(0, 271);
    expect(G.mode).toBe("title");
    SC.click(0, 0);
    expect(G.mode).toBe("ladder");
    expect(SC.timeline().map((mark) => mark.name)).toEqual(["boot", "to_ladder"]);

    SC.newGame();
    SC.press("Enter");
    expect(G.mode).toBe("ladder");
    G.cleared = [true, true, true, true];
    SC.press("Enter");
    expect(G.mode).toBe("debrief");
    expect(G.debriefTarget).toBe("champion");
  });

  it("stores an unsigned seed and refuses zero", () => {
    SC.setSeed(0);
    expect(G.baseSeed).toBe(1);
    SC.setSeed(-1);
    expect(G.baseSeed).toBe(2 ** 32 - 1);
    SC.setSeed(1.9);
    expect(G.baseSeed).toBe(1);
    SC.setSeed(42);
    expect(G.baseSeed).toBe(42);
  });

  it("reaches a counter menu and holds it while the player thinks", () => {
    reachChoice();
    expect(G.mode).toBe("battle");
    expect(G.round).toBe(0);
    expect(G.enc.id).toBe("steve");
    expect(G.st).toBe(ST.CHOICE);
    expect(G.menuKind).toBe("counter");
    expect(G.enc.clock).toBe(BAL.PITCH_CLOCK - BAL.EXCHANGE_COST);
    expect(SC.clickables().map((target) => target.key)).toEqual(["1", "2", "3", "4"]);

    const clock = G.enc.clock;
    const trust = G.enc.trust;
    SC.step(30);
    SC.key("z");
    SC.click(10, 200);
    expect(G.st).toBe(ST.CHOICE);
    expect(G.arm).toBeNull();
    expect(G.enc.clock).toBe(clock);
    expect(G.enc.trust).toBe(trust);
  });

  it("arms, cancels, rearms, and applies trust only when the response fires", () => {
    reachChoice();
    expect(G.enc.trust).toBe(15);
    SC.click(125, 200);
    expect(G.st).toBe(ST.CHOICE);
    SC.click(126, 213);
    expect(G.st).toBe(ST.ARM);
    expect(G.arm.kind).toBe("response");
    expect(G.arm.responseObj).toBe(G.obj.responses[0]);
    expect(G.enc.trust).toBe(15);

    SC.press("Escape");
    expect(G.st).toBe(ST.CHOICE);
    expect(G.arm).toBeNull();
    expect(G.enc.trust).toBe(15);

    SC.press("1");
    SC.press("2");
    expect(G.st).toBe(ST.ARM);
    expect(G.arm.responseObj).toBe(G.obj.responses[1]);
    expect(G.enc.trust).toBe(15);

    SC.press("2");
    expect(G.st).toBe(ST.CUTIN);
    expect(G.cutin.res.result).toBe("adequate");
    expect(G.cutin.res.trustGain).toBe(4);
    expect(G.enc.trust).toBe(19);
    expect(G.enc.heat).toBe(0);

    SC.step(T.CUTIN);
    expect(G.st).toBe(ST.EVALUATE);
    SC.step(0.8);
    expect(G.st).toBe(ST.RESULT);
    expect(G.result.title).toBe("ADEQUATE");
    expect(G.cutaway).toBeNull();
  });

  it("fires an armed layup when the arm timer elapses, and seed 42 misses it", () => {
    reachChoice();
    const odds = SC.pitchOdds("LAYUP");
    expect(odds).toBeCloseTo(0.575, 12);
    SC.press("4");
    expect(G.menuKind).toBe("shot");
    expect(G.st).toBe(ST.CHOICE);
    SC.press("4");
    expect(G.menuKind).toBe("counter");
    SC.press("4");
    SC.press("1");
    expect(G.arm.kind).toBe("pitch");
    expect(G.arm.id).toBe("LAYUP");

    SC.step(1);
    expect(G.st).toBe(ST.ARM);
    SC.step(1);
    expect(G.st).toBe(ST.CUTIN);
    expect(G.cutin.res.made).toBe(false);
    expect(G.cutin.res.shot.id).toBe("LAYUP");
    expect(G.enc.doubt).toBe(3);
    expect(G.enc.goals).toBe(0);
    expect(G.enc.trust).toBe(15);
  });

  it("will not leave the shot menu from the choice screen once the clock is at zero", () => {
    reachChoice();
    SC.press("4");
    G.enc.clock = 0;
    expect(SC.clickables().map((target) => target.key)).toEqual(["1", "2", "3"]);
    SC.press("4");
    SC.press("Escape");
    SC.press("Backspace");
    expect(G.menuKind).toBe("shot");
    expect(G.st).toBe(ST.CHOICE);
    expect(G.arm).toBeNull();
  });

  it("keeps a zero clock on the shot menu when 4 is pressed during an armed pitch", () => {
    reachChoice();
    SC.press("4");
    SC.press("1");
    expect(G.st).toBe(ST.ARM);
    expect(G.arm).toMatchObject({ kind: "pitch", id: "LAYUP" });
    expect(G.menuKind).toBe("shot");

    // A live clock still lets 4 leave the shot menu.
    SC.press("4");
    expect(G.menuKind).toBe("counter");
    expect(G.st).toBe(ST.CHOICE);
    expect(G.arm).toBeNull();

    SC.press("4");
    SC.press("1");
    G.enc.clock = 0;
    const marks = SC.timeline().map((mark) => mark.name);
    SC.press("4");
    expect(G.enc.clock).toBe(0);
    expect(G.menuKind).toBe("shot");
    expect(G.st).toBe(ST.ARM);
    expect(G.arm).toMatchObject({ kind: "pitch", id: "LAYUP" });
    expect(SC.timeline().map((mark) => mark.name)).toEqual(marks);
    expect(SC.clickables().map((target) => target.key)).not.toContain("4");
  });

  it("waits out the end lock, then sends a win onward and a loss to continue or debrief", () => {
    G.mode = "battle";
    G.round = 0;
    G.st = ST.ENDWIN;
    G.stT = 0;
    SC.press("Enter");
    expect(G.mode).toBe("battle");
    expect(G.st).toBe(ST.ENDWIN);
    G.stT = T.END_LOCK;
    SC.press("Enter");
    expect(G.mode).toBe("ladder");

    SC.newGame();
    G.mode = "battle";
    G.round = 3;
    G.st = ST.ENDWIN;
    G.stT = T.END_LOCK;
    SC.press("1");
    expect(G.mode).toBe("debrief");
    expect(G.debriefTarget).toBe("champion");

    SC.newGame();
    G.mode = "battle";
    G.round = 1;
    G.st = ST.ENDLOSE;
    G.stT = 0;
    G.continues = 0;
    SC.press("1");
    expect(G.continues).toBe(0);
    expect(G.st).toBe(ST.ENDLOSE);
    G.stT = T.END_LOCK;
    SC.press("1");
    expect(G.continues).toBe(1);
    expect(G.mode).toBe("battle");
    expect(G.st).toBe(ST.INTRO);
    expect(G.round).toBe(1);
    expect(G.enc.id).toBe("carla");

    SC.newGame();
    G.mode = "battle";
    G.round = 1;
    G.st = ST.ENDLOSE;
    G.stT = T.END_LOCK;
    SC.press("2");
    expect(G.mode).toBe("debrief");
    expect(G.debriefTarget).toBe("gameover");
    expect(G.st).toBe(ST.DEBRIEF);
  });

  it("leaves the debrief on its own once eight seconds have passed", () => {
    G.mode = "debrief";
    G.debriefTarget = "gameover";
    G.stT = 0;
    SC.step(7);
    expect(G.mode).toBe("debrief");
    SC.step(1);
    expect(G.mode).toBe("gameover");
  });
});
