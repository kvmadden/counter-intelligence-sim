import { describe, expect, it } from "vitest";
import { CLAIMS } from "../../src/counter/claims.js";
import { CLAIM_STATUS } from "../../src/counter/claim-status.js";
import { TREES } from "../../src/counter/trees/index.js";
import { play, walk } from "./helpers/tree-walk.js";
import {
  MITI_THRESHOLDS,
  POST_REFUSAL_HARD_CAP,
  PRE_REFUSAL_PRESSURE_CAP,
  scoreMitiTranscript,
  codeBranchingRunToMiti,
  verifyCitationFreshness,
} from "../../src/mitiScoring.mjs";

describe("MITI 4.2 behavioral coding metrics and proficiency thresholds", () => {
  it("computes exact Reflection-to-Question ratio (R:Q), Complex-Reflection share (%CR), and MI-Adherent balance (%MIA)", () => {
    const goodSession = scoreMitiTranscript([
      { role: "patient", text: "I am in a rush today." },
      { role: "clinician", codes: ["SR", "SEEK"] },
      { role: "patient", text: "Last year my arm was sore." },
      { role: "clinician", codes: ["CR", "AF"] },
      { role: "clinician", codes: ["Q"] },
      { role: "patient", text: "Maybe next week works better." },
      { role: "clinician", codes: ["CR", "EA"] },
    ]);

    // 1 SR + 2 CR = 3 reflections, 1 question -> R:Q = 3.0, %CR = 2/3, MIA = 3 (SEEK, AF, EA), MINA = 0 -> %MIA = 1.0
    expect(goodSession.counts.questions).toBe(1);
    expect(goodSession.counts.simpleReflections).toBe(1);
    expect(goodSession.counts.complexReflections).toBe(2);
    expect(goodSession.counts.totalReflections).toBe(3);
    expect(goodSession.rqRatio).toBeCloseTo(3.0, 12);
    expect(goodSession.complexReflectionShare).toBeCloseTo(2 / 3, 12);
    expect(goodSession.miaShare).toBeCloseTo(1.0, 12);
    expect(goodSession.miaNetBalance).toBeCloseTo(1.0, 12);
    expect(goodSession.proficiency).toEqual({
      rqLevel: "good",
      crLevel: "good",
      miaLevel: "good",
    });
    expect(goodSession.autonomyRespectScore).toBeGreaterThanOrEqual(85);
  });

  it("classifies fair vs below_fair MITI 4.2 thresholds and handles zero-question or zero-reflection sessions cleanly", () => {
    expect(MITI_THRESHOLDS.rqFair).toBe(1.0);
    expect(MITI_THRESHOLDS.rqGood).toBe(2.0);
    expect(MITI_THRESHOLDS.crShareFair).toBe(0.4);
    expect(MITI_THRESHOLDS.crShareGood).toBe(0.5);

    const fairSession = scoreMitiTranscript([
      { role: "clinician", codes: ["Q"] },
      { role: "clinician", codes: ["Q"] },
      { role: "clinician", codes: ["SR"] },
      { role: "clinician", codes: ["CR"] },
      { role: "clinician", codes: ["AF", "SEEK", "EA", "SEEK", "PERSUADE"] },
    ]);
    // R = 2, Q = 2 -> R:Q = 1.0 (fair), %CR = 0.5 (good), MIA = 4, MINA = 1 -> %MIA = 0.8 (fair)
    expect(fairSession.rqRatio).toBe(1.0);
    expect(fairSession.complexReflectionShare).toBe(0.5);
    expect(fairSession.miaShare).toBeCloseTo(0.8, 12);
    expect(fairSession.proficiency).toEqual({
      rqLevel: "fair",
      crLevel: "good",
      miaLevel: "fair",
    });

    // Pure reflections with zero questions should not divide by zero to NaN
    const pureReflections = scoreMitiTranscript([
      { role: "clinician", codes: ["CR", "EA"] },
    ]);
    expect(pureReflections.rqRatio).toBe(Infinity);
    expect(pureReflections.reflectionShare).toBe(1.0);
    expect(pureReflections.proficiency.rqLevel).toBe("good");
  });
});

describe("post-refusal pressure penalty and autonomy-respect hierarchy", () => {
  it("applies hard cap when clinician pushes after explicit patient sustain-talk refusal, even after strong early rapport", () => {
    const respectfulRefusal = scoreMitiTranscript([
      { role: "clinician", codes: ["Q", "SEEK"] },
      { role: "patient", sustainTalkRefusal: true },
      { role: "clinician", codes: ["CR", "EA"] },
    ]);

    const preRefusalPushOnly = scoreMitiTranscript([
      { role: "clinician", codes: ["PERSUADE"], push: true },
      { role: "patient", sustainTalkRefusal: true },
      { role: "clinician", codes: ["SR", "EA"] },
    ]);

    const postRefusalPushAfterRapport = scoreMitiTranscript([
      { role: "clinician", codes: ["CR", "AF"] },
      { role: "clinician", codes: ["CR", "SEEK"] },
      { role: "patient", sustainTalkRefusal: true },
      { role: "clinician", codes: ["CONFRONT"], push: true },
    ]);

    expect(respectfulRefusal.postRefusalPenaltyApplied).toBe(false);
    expect(respectfulRefusal.autonomyRespectScore).toBeGreaterThan(PRE_REFUSAL_PRESSURE_CAP);

    expect(preRefusalPushOnly.postRefusalPenaltyApplied).toBe(false);
    expect(preRefusalPushOnly.counts.preRefusalPushes).toBe(1);
    expect(preRefusalPushOnly.autonomyRespectScore).toBeLessThanOrEqual(PRE_REFUSAL_PRESSURE_CAP);
    expect(preRefusalPushOnly.autonomyRespectScore).toBeGreaterThan(POST_REFUSAL_HARD_CAP);

    expect(postRefusalPushAfterRapport.postRefusalPenaltyApplied).toBe(true);
    expect(postRefusalPushAfterRapport.counts.postRefusalPushes).toBe(1);
    expect(postRefusalPushAfterRapport.autonomyRespectScore).toBeLessThanOrEqual(POST_REFUSAL_HARD_CAP);
  });

  it("preserves the strict autonomy ordering across all 37,452 finished paths of all five patient trees", () => {
    const gracefulClose = play("jordan", "counter.offer-shot", "hesitant.ask-skip", "declined.close-graceful");
    const pushedPastNo = play("jordan", "counter.offer-shot", "hesitant.ask-skip", "declined.push-again");

    const gracefulMiti = scoreMitiTranscript(codeBranchingRunToMiti(gracefulClose, TREES.jordan));
    const pushedMiti = scoreMitiTranscript(codeBranchingRunToMiti(pushedPastNo, TREES.jordan));

    expect(gracefulMiti.postRefusalPenaltyApplied).toBe(false);
    expect(pushedMiti.postRefusalPenaltyApplied).toBe(true);
    expect(pushedMiti.autonomyRespectScore).toBeLessThanOrEqual(POST_REFUSAL_HARD_CAP);
    expect(gracefulMiti.autonomyRespectScore).toBeGreaterThan(PRE_REFUSAL_PRESSURE_CAP);

    let totalPathsChecked = 0;
    for (const [treeId, tree] of Object.entries(TREES)) {
      const finishedRuns = walk(treeId).finished;
      expect(finishedRuns.length).toBeGreaterThan(20);
      for (const run of finishedRuns) {
        totalPathsChecked += 1;
        const scored = scoreMitiTranscript(codeBranchingRunToMiti(run, tree));
        if (run.pushedAfterNo) {
          expect(scored.postRefusalPenaltyApplied).toBe(true);
          expect(scored.autonomyRespectScore).toBeLessThanOrEqual(POST_REFUSAL_HARD_CAP);
        } else if (run.pushes > 0) {
          expect(scored.autonomyRespectScore).toBeLessThanOrEqual(PRE_REFUSAL_PRESSURE_CAP);
        } else {
          expect(scored.autonomyRespectScore).toBeGreaterThan(PRE_REFUSAL_PRESSURE_CAP);
        }
      }
    }
    expect(totalPathsChecked).toBe(37452);
  });
});

describe("citation recency and volatility-tiered expiry window verifier", () => {
  it("verifies the shipped CLAIMS ledger at its 2026-11-15 window and flags volatile seasonal claims first as time advances", () => {
    const rawLedger = verifyCitationFreshness(CLAIMS, { asOfDate: "2026-11-15" });
    expect(rawLedger.pendingReviewCount).toBe(7);

    const inSeason = verifyCitationFreshness(CLAIMS, { asOfDate: "2026-11-15", statuses: CLAIM_STATUS });
    expect(inSeason.totalClaims).toBe(24);
    expect(inSeason.expiredCount).toBe(0);
    expect(inSeason.invalidCount).toBe(0);
    expect(inSeason.allWithinWindow).toBe(true);
    expect(inSeason.pendingReviewCount).toBe(9);

    // 200 days after 2026-09-15 (around 2027-04-05): volatile seasonal claims (180d window) expire while 365d claims stay fresh
    const springNextYear = verifyCitationFreshness(CLAIMS, { asOfDate: "2027-04-05", statuses: CLAIM_STATUS });
    expect(springNextYear.allWithinWindow).toBe(false);
    expect(springNextYear.expiredCount).toBe(3); // the 3 volatile claims in CLAIMS
    const expiredIds = springNextYear.results.filter((r) => r.status === "expired").map((r) => r.id);
    expect(expiredIds).toContain("ve-good-match");
  });

  it("rejects unknown MITI behavior codes and invalid asOfDate strings", () => {
    expect(() => scoreMitiTranscript([{ role: "clinician", codes: ["NOT_A_MITI_CODE"] }])).toThrow(/Unknown MITI/i);
    expect(() => verifyCitationFreshness(CLAIMS, { asOfDate: "2026-02-29" })).toThrow(/Invalid asOfDate/i);
  });

  it("detects impossible calendar dates, future access dates, expiring_soon warnings, and review-predates-access anomalies", () => {
    const syntheticClaims = {
      "bad-calendar": {
        source: { accessed: "2026-02-30" },
        reviewedOn: "2026-03-01",
      },
      "future-stamp": {
        source: { accessed: "2026-12-20" },
        reviewedOn: "2026-12-20",
      },
      "time-travel-review": {
        source: { accessed: "2026-10-10" },
        reviewedOn: "2026-10-01",
      },
      "nearly-due": {
        volatile: true,
        source: { accessed: "2026-06-01" },
        reviewedOn: "2026-06-02",
      },
    };

    // From 2026-06-01 to 2026-11-15 is 167 days, within 30 days of the 180-day volatile window (13 days left)
    const check = verifyCitationFreshness(syntheticClaims, {
      asOfDate: "2026-11-15",
      warnWithinDays: 30,
    });

    const byId = Object.fromEntries(check.results.map((r) => [r.id, r]));
    expect(byId["bad-calendar"].status).toBe("invalid");
    expect(byId["bad-calendar"].anomalies).toContain("invalid_accessed_date");

    expect(byId["future-stamp"].status).toBe("invalid");
    expect(byId["future-stamp"].anomalies).toContain("future_accessed_date");

    expect(byId["time-travel-review"].status).toBe("invalid");
    expect(byId["time-travel-review"].anomalies).toContain("review_predates_access");

    expect(byId["nearly-due"].status).toBe("expiring_soon");
    expect(byId["nearly-due"].daysRemaining).toBe(13);
  });
});
