// The public field demo: one short run of Jordan's file, played through the real
// engine, with one fork. Every line comes from trees/jordan.js as written and
// reviewed, so the demo invents no dialogue and no health fact. Only the order of
// moves is chosen here: two shared moves, then the fork, where four of the game's own
// answers lead to the endings the game itself computes.
import { createRun, debriefFor, outcomeOf, takeTurn, textOf, treeFor } from "./engine.js";

export const SHOWCASE_PATIENT = "jordan";

// The moves before the fork, the same for both takes.
export const SHARED = Object.freeze(["counter.ask-permission", "permission.offer-shot"]);

// Four of the six lines the game offers at this moment (Kevin, 2026-12-01: two
// options read as a toy). Each gets its own reply and ends somewhere different. Order
// is the deck's, not a ranking, so the listening answer is not always first.
export const TAKES = Object.freeze({
  explain: Object.freeze({ id: "explain", label: "Explain", moves: Object.freeze(["hesitant.offer-next-bus", "hesitant.offer-book", "booking.close"]) }),
  ask: Object.freeze({ id: "ask", label: "Ask", moves: Object.freeze(["hesitant.ask-pause", "concern.offer-facts", "open.book", "booking.ask-anyone"]) }),
  push: Object.freeze({ id: "push", label: "Push", moves: Object.freeze(["hesitant.push-quick"]) }),
  wait: Object.freeze({ id: "wait", label: "Wait", moves: Object.freeze(["hesitant.sit", "concern.offer-facts", "open.next-bus", "today.close-seat"]) }),
});

export const TAKE_IDS = Object.freeze(Object.keys(TAKES));

// The label the player sees for a move, read from the tree with the run's flags.
function choiceOf(run, optionId) {
  const tree = treeFor(run);
  return [...(tree.nodes[run.node]?.choices ?? []), ...(tree.closes ?? [])].find((choice) => choice.id === optionId);
}

export function labelFor(run, optionId) {
  const choice = choiceOf(run, optionId);
  if (!choice) throw new Error(`Showcase move "${optionId}" is not live at node "${run.node}"`);
  return { id: optionId, family: choice.family, push: Boolean(choice.push), label: textOf(choice.label, run.flags) };
}

// The scripted moves for a take, in order: the shared ones, then the take's own.
export const scriptFor = (takeId) => [...SHARED, ...TAKES[takeId].moves];

// The move the player is offered next. At the fork every take's first move is
// offered; elsewhere only the scripted one.
export function offersFor(run, takeId) {
  if (!run || run.phase !== "encounter") return [];
  if (run.turns < SHARED.length) return [labelFor(run, SHARED[run.turns])];
  if (run.turns === SHARED.length && !takeId) return TAKE_IDS.map((id) => labelFor(run, TAKES[id].moves[0]));
  const move = TAKES[takeId]?.moves[run.turns - SHARED.length];
  return move ? [labelFor(run, move)] : [];
}

export const takeOfMove = (optionId) => Object.values(TAKES).find((take) => take.moves[0] === optionId)?.id ?? null;
export const atFork = (run, takeId) => Boolean(run) && run.phase === "encounter" && run.turns === SHARED.length && !takeId;

// Which take a run is on, from the move it made at the fork.
export const takeOf = (run) => takeOfMove(run?.taken?.[SHARED.length]);

export const startShowcase = () => createRun(SHOWCASE_PATIENT);

// A fresh run already at the fork, for "try another answer".
export const atForkRun = () => SHARED.reduce((run, move) => step(run, move), startShowcase());

export function step(run, optionId) {
  return takeTurn(run, optionId, run.revision);
}

// A whole take, played to its ending, for the side that has not been played yet.
export function playThrough(takeId) {
  let run = startShowcase();
  for (const move of scriptFor(takeId)) run = step(run, move);
  return run;
}

// The note the tree attaches to a move: what that move did for the conversation.
export function noteOf(optionId) {
  const tree = treeFor({ patientId: SHOWCASE_PATIENT });
  for (const node of Object.values(tree.nodes)) {
    const found = node.choices.find((choice) => choice.id === optionId);
    if (found) return found.note ?? null;
  }
  return null;
}

// What the demo shows once a take ends: the ending, its tier in the patient's own
// words, what moved her, and the sources of any fact used, with their review status.
export function summaryOf(run) {
  const outcome = outcomeOf(run);
  if (!outcome) return null;
  const debrief = debriefFor(run);
  return {
    ending: outcome.ending,
    tier: outcome.tier,
    happened: debrief.happened,
    moved: debrief.moved,
    method: debrief.method,
    sources: debrief.sources.map(({ id, org, title, url, review }) => ({ id, org, title, url, label: review.label })),
    turns: run.turns,
    // What the answer did: the fork move's own note, or the first note on its path.
    pivot: (TAKES[takeOf(run)]?.moves ?? []).map(noteOf).find(Boolean) ?? null,
  };
}
