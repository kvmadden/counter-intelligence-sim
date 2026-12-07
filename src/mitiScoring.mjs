// Motivational Interviewing (MITI 4.2.1-aligned) behavioral coding, autonomy-respect
// scoring, and clinical citation expiry window verification. Zero dependencies.

export const MITI_THRESHOLDS = Object.freeze({
  rqFair: 1.0,
  rqGood: 2.0,
  crShareFair: 0.4,
  crShareGood: 0.5,
  miaShareFair: 0.8,
  miaShareGood: 0.9,
});

export const POST_REFUSAL_HARD_CAP = 20;
export const PRE_REFUSAL_PRESSURE_CAP = 49;
export const RESPECTFUL_AUTONOMY_FLOOR = 55;

export const DEFAULT_EXPIRY_WINDOWS = Object.freeze({
  volatileDays: 180,
  recommendationDays: 270,
  standardDays: 365,
});

const QUESTION_CODES = new Set(["Q", "OQ", "CQ"]);
const MIA_CODES = new Set(["AF", "SEEK", "EA"]);
const MINA_CODES = new Set(["PERSUADE", "CONFRONT"]);
const KNOWN_CODES = new Set([
  "Q", "OQ", "CQ",
  "SR", "CR",
  "AF", "SEEK", "EA",
  "PERSUADE", "CONFRONT",
  "GI", "PERSUADE_WITH_PERMISSION", "STRUCT",
]);

const clamp = (value, lo, hi) => Math.min(hi, Math.max(lo, value));

function extractTurnCodes(turn) {
  const rawList = Array.isArray(turn.codes)
    ? turn.codes
    : typeof turn.code === "string"
      ? [turn.code]
      : [];
  const normalized = rawList.map((c) => String(c).trim().toUpperCase()).filter(Boolean);
  for (const code of normalized) {
    if (!KNOWN_CODES.has(code)) {
      throw new RangeError(`Unknown MITI behavior code "${code}"`);
    }
  }
  return normalized;
}

export function scoreMitiTranscript(turns = []) {
  if (!Array.isArray(turns)) {
    throw new TypeError("scoreMitiTranscript expects an array of dialogue turns");
  }

  let questions = 0;
  let simpleReflections = 0;
  let complexReflections = 0;
  let mia = 0;
  let mina = 0;
  let preRefusalPushes = 0;
  let postRefusalPushes = 0;
  let refusalActive = false;

  for (const turn of turns) {
    if (!turn || typeof turn !== "object") continue;
    if (turn.role === "patient") {
      if (turn.sustainTalkRefusal === true || turn.declined === true) {
        refusalActive = true;
      }
      continue;
    }
    if (turn.role !== "clinician") continue;

    const codes = extractTurnCodes(turn);
    let turnHasMina = false;
    for (const code of codes) {
      if (QUESTION_CODES.has(code)) questions += 1;
      else if (code === "SR") simpleReflections += 1;
      else if (code === "CR") complexReflections += 1;
      else if (MIA_CODES.has(code)) mia += 1;
      else if (MINA_CODES.has(code)) {
        mina += 1;
        turnHasMina = true;
      }
    }

    const isPushMove = turn.push === true || (turn.push !== false && turnHasMina);
    if (isPushMove) {
      if (refusalActive) postRefusalPushes += 1;
      else preRefusalPushes += 1;
    }
  }

  const totalReflections = simpleReflections + complexReflections;
  const rqRatio = questions === 0
    ? (totalReflections > 0 ? Infinity : 0)
    : totalReflections / questions;
  const reflectionShare = totalReflections + questions === 0
    ? 0
    : totalReflections / (totalReflections + questions);
  const complexReflectionShare = totalReflections === 0
    ? 0
    : complexReflections / totalReflections;

  const adherenceTotal = mia + mina;
  const miaShare = adherenceTotal === 0 ? null : mia / adherenceTotal;
  const miaNetBalance = adherenceTotal === 0 ? 0 : (mia - mina) / adherenceTotal;

  const rqLevel = rqRatio >= MITI_THRESHOLDS.rqGood
    ? "good"
    : rqRatio >= MITI_THRESHOLDS.rqFair
      ? "fair"
      : "below_fair";

  const crLevel = totalReflections > 0 && complexReflectionShare >= MITI_THRESHOLDS.crShareGood
    ? "good"
    : totalReflections > 0 && complexReflectionShare >= MITI_THRESHOLDS.crShareFair
      ? "fair"
      : "below_fair";

  const miaLevel = miaShare === null
    ? "unobserved"
    : miaShare >= MITI_THRESHOLDS.miaShareGood
      ? "good"
      : miaShare >= MITI_THRESHOLDS.miaShareFair
        ? "fair"
        : "below_fair";

  // Composite autonomy-respect score in [0, 100] with strict pressure caps.
  const rqContribution = clamp(
    questions === 0
      ? (totalReflections > 0 ? 1 : 0)
      : totalReflections / (2 * questions),
    0,
    1,
  ) * 15;
  const crContribution = complexReflectionShare * 10;
  const miaContribution = clamp(mia / 2, 0, 1) * 20;
  const unpressuredScore = clamp(
    RESPECTFUL_AUTONOMY_FLOOR + rqContribution + crContribution + miaContribution,
    RESPECTFUL_AUTONOMY_FLOOR,
    100,
  );

  const postRefusalPenaltyApplied = postRefusalPushes > 0;
  let autonomyRespectScore;
  if (postRefusalPenaltyApplied) {
    autonomyRespectScore = clamp(POST_REFUSAL_HARD_CAP - 5 * (postRefusalPushes - 1), 0, POST_REFUSAL_HARD_CAP);
  } else if (preRefusalPushes > 0) {
    autonomyRespectScore = clamp(
      unpressuredScore - 20 * preRefusalPushes,
      POST_REFUSAL_HARD_CAP + 1,
      PRE_REFUSAL_PRESSURE_CAP,
    );
  } else {
    autonomyRespectScore = unpressuredScore;
  }

  return {
    counts: {
      questions,
      simpleReflections,
      complexReflections,
      totalReflections,
      mia,
      mina,
      preRefusalPushes,
      postRefusalPushes,
    },
    rqRatio,
    reflectionShare,
    complexReflectionShare,
    miaShare,
    miaNetBalance,
    postRefusalPenaltyApplied,
    autonomyRespectScore,
    proficiency: {
      rqLevel,
      crLevel,
      miaLevel,
    },
  };
}

export function codeBranchingRunToMiti(run, tree) {
  if (!run || !tree || !Array.isArray(run.taken)) {
    throw new TypeError("codeBranchingRunToMiti requires a run with taken choices and its conversation tree");
  }

  const turns = [{ role: "patient", optionId: "opener", sustainTalkRefusal: false }];
  let currentNode = tree.start;
  const flags = [];

  for (const optionId of run.taken) {
    const candidates = [
      ...(tree.nodes[currentNode]?.choices ?? []),
      ...(tree.closes ?? []),
    ];
    const choice = candidates.find((c) => c.id === optionId);
    if (!choice) continue;

    const wasDeclined = flags.includes("declined");
    const addedFlags = choice.set ?? [];
    const setsPermission = addedFlags.includes("permission");
    const setsHeard = addedFlags.includes("heard");
    const setsDeclined = addedFlags.includes("declined");
    const isPush = Boolean(choice.push);

    let codes;
    if (isPush) {
      codes = [wasDeclined ? "CONFRONT" : "PERSUADE"];
    } else if (choice.family === "sit") {
      codes = setsHeard ? ["CR", "AF"] : ["CR"];
    } else if (choice.family === "close") {
      codes = wasDeclined ? ["SR", "EA"] : ["STRUCT"];
    } else if (choice.family === "ask") {
      if (setsPermission) codes = ["Q", "SEEK"];
      else if (setsHeard) codes = ["OQ", "SEEK"];
      else codes = ["Q"];
    } else {
      codes = setsHeard ? ["SR", "GI"] : ["GI"];
    }

    turns.push({
      role: "clinician",
      optionId: choice.id,
      codes,
      push: isPush,
    });

    for (const f of addedFlags) {
      if (!flags.includes(f)) flags.push(f);
    }

    turns.push({
      role: "patient",
      optionId: choice.id,
      sustainTalkRefusal: setsDeclined,
    });

    if (!choice.end && choice.next) {
      currentNode = choice.next;
    }
  }

  return turns;
}

const MS_PER_DAY = 86_400_000;

function parseStrictUtcDays(isoDate) {
  if (typeof isoDate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) {
    return null;
  }
  const [yearStr, monthStr, dayStr] = isoDate.split("-");
  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);
  const utcMs = Date.UTC(year, month - 1, day);
  const check = new Date(utcMs);
  if (
    check.getUTCFullYear() !== year
    || check.getUTCMonth() + 1 !== month
    || check.getUTCDate() !== day
  ) {
    return null;
  }
  return Math.floor(utcMs / MS_PER_DAY);
}

export function verifyCitationFreshness(claims, options = {}) {
  const asOfDate = options.asOfDate ?? new Date().toISOString().slice(0, 10);
  const asOfDays = parseStrictUtcDays(asOfDate);
  if (asOfDays === null) {
    throw new RangeError(`Invalid asOfDate "${String(asOfDate)}", expected strict YYYY-MM-DD`);
  }

  const windows = {
    ...DEFAULT_EXPIRY_WINDOWS,
    ...(options.windows ?? {}),
  };
  const warnWithinDays = options.warnWithinDays ?? 30;

  const entries = Array.isArray(claims)
    ? claims.map((c, idx) => [String(c?.id ?? idx), c])
    : Object.entries(claims ?? {});

  let freshCount = 0;
  let expiringSoonCount = 0;
  let expiredCount = 0;
  let invalidCount = 0;
  let pendingReviewCount = 0;
  const results = [];

  for (const [id, claim] of entries) {
    const accessedOn = claim?.accessedOn ?? claim?.source?.accessed ?? null;
    const boundStatus = options.statuses?.[id];
    const reviewedOn = boundStatus !== undefined
      ? (boundStatus.status === "approved" ? (boundStatus.reviewedOn ?? claim?.reviewedOn ?? null) : null)
      : (claim?.reviewedOn ?? null);
    const volatilityTier = claim?.volatile === true || claim?.volatility === "volatile" || claim?.volatility === "seasonal"
      ? "volatile"
      : claim?.volatility === "recommendation"
        ? "recommendation"
        : "standard";

    const windowDays = typeof claim?.maxAgeDays === "number"
      ? claim.maxAgeDays
      : volatilityTier === "volatile"
        ? windows.volatileDays
        : volatilityTier === "recommendation"
          ? windows.recommendationDays
          : windows.standardDays;

    const anomalies = [];
    const accessedDays = accessedOn === null ? null : parseStrictUtcDays(accessedOn);
    if (accessedOn === null) {
      anomalies.push("missing_accessed_date");
    } else if (accessedDays === null) {
      anomalies.push("invalid_accessed_date");
    } else if (accessedDays > asOfDays) {
      anomalies.push("future_accessed_date");
    }

    let reviewStatus = "pending_review";
    if (reviewedOn !== null && reviewedOn !== undefined && String(reviewedOn).trim() !== "") {
      const reviewedDays = parseStrictUtcDays(String(reviewedOn));
      if (reviewedDays === null) {
        anomalies.push("invalid_reviewed_date");
      } else {
        reviewStatus = "reviewed";
        if (accessedDays !== null && reviewedDays < accessedDays) {
          anomalies.push("review_predates_access");
        }
      }
    } else {
      pendingReviewCount += 1;
    }

    let status;
    let ageDays = null;
    let daysRemaining = null;

    if (anomalies.length > 0 || accessedDays === null) {
      status = "invalid";
      invalidCount += 1;
    } else {
      ageDays = asOfDays - accessedDays;
      daysRemaining = windowDays - ageDays;
      if (ageDays > windowDays) {
        status = "expired";
        expiredCount += 1;
      } else if (daysRemaining <= warnWithinDays) {
        status = "expiring_soon";
        expiringSoonCount += 1;
      } else {
        status = "fresh";
        freshCount += 1;
      }
    }

    results.push({
      id,
      volatilityTier,
      windowDays,
      accessedOn,
      reviewedOn,
      reviewStatus,
      ageDays,
      daysRemaining,
      status,
      anomalies,
    });
  }

  return {
    asOfDate,
    totalClaims: entries.length,
    freshCount,
    expiringSoonCount,
    expiredCount,
    invalidCount,
    pendingReviewCount,
    allWithinWindow: entries.length > 0 && expiredCount === 0 && invalidCount === 0,
    results,
  };
}
