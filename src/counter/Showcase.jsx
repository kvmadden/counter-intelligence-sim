import { useEffect, useMemo, useRef, useState } from "react";
import { ExchangeArcs } from "./ExchangeArcs.jsx";
import { exchangeSegments } from "./hud.js";
import N64Scene from "./N64Scene.jsx";
import { TIER_LADDER } from "./tiers.js";
import { TAKES, TAKE_IDS, atFork, atForkRun, offersFor, startShowcase, step, summaryOf, takeOf, takeOfMove } from "./showcase.js";

// The public field demo (2026-12-01): one short run of Jordan's file with one fork,
// for visitors who cannot open the full game. The scene, the line and the move cards
// are the game's own. Kevin, 2026-12-01: everything fits one screen with no
// scrolling and one focal thing at a time, so the frame is only the counter and, on
// wide screens, the outcome ladder.

const FAMILY = { ask: { label: "Ask", mark: "?" }, offer: { label: "Offer", mark: "+" }, sit: { label: "Sit with it", mark: "·" }, close: { label: "Close", mark: "×" } };
const reduced = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

// The patient's line types out, as the dialogue box would on the console. A tap
// finishes it. Reduced motion shows it whole.
function useTyped(text) {
  const [shown, setShown] = useState(reduced() ? text.length : 0);
  useEffect(() => {
    if (reduced()) { setShown(text.length); return undefined; }
    setShown(0);
    let count = 0;
    const timer = setInterval(() => {
      count += 1;
      setShown(count);
      if (count >= text.length) clearInterval(timer);
    }, 22);
    return () => clearInterval(timer);
  }, [text]);
  return [text.slice(0, shown), shown >= text.length, () => setShown(text.length)];
}

function Pips({ rank, of }) {
  return <span className="sc-pips" aria-hidden="true">
    {Array.from({ length: of }, (_, index) => <i key={index} className={index < rank ? "is-lit" : undefined} />)}
  </span>;
}

// Wide screens only: the six rungs in the patient's words, with every answer tried so
// far marked where it landed.
function Ladder({ done, current }) {
  return <section className="sc-ladder" aria-label="How Jordan tells it on the way out">
    <p className="sc-eyebrow">How Jordan tells it on the way out</p>
    <ol>
      {TIER_LADDER.map((tier, index) => ({ tier, rank: index + 1 })).reverse().map(({ tier, rank }) => {
        const here = TAKE_IDS.filter((id) => done[id]?.summary.tier.rank === rank);
        // A rung says it in the patient's words. When two answers landed there with
        // different wording (a booked yes and a yes today), fall back to the rung's own.
        const labels = [...new Set(here.map((id) => done[id].summary.tier.label))];
        const label = labels.length === 1 ? labels[0] : tier.label;
        return <li key={tier.id} className={`${here.length ? "is-hit" : ""}${here.includes(current) ? " is-now" : ""}`} data-rank={rank}>
          <span className="sc-rung">{rank}</span>
          <span className="sc-rung-text"><q>{label.replace(/\.$/, "")}</q></span>
          <span className="sc-rung-marks">{here.map((id) => <b key={id} className={`sc-mark${id === current ? " is-now" : ""}`}>{TAKES[id].label}</b>)}</span>
        </li>;
      })}
    </ol>
  </section>;
}

function Outcome({ takeId, summary, done, onAnother, onReplay, cardRef }) {
  const tried = TAKE_IDS.filter((id) => done[id] && id !== takeId);
  const left = TAKE_IDS.length - Object.keys(done).length;
  return <section className={`sc-outcome${summary.tier.rank >= 5 ? " is-good" : summary.tier.rank <= 2 ? " is-bad" : ""}`} aria-labelledby="sc-outcome-title" tabIndex="-1" ref={cardRef} data-testid="showcase-outcome">
    <div className="sc-outcome-top">
      <p className="sc-stamp">{summary.ending.name}</p>
      <p className="sc-outcome-rank"><Pips rank={summary.tier.rank} of={summary.tier.of} /> Rank {summary.tier.rank} / {summary.tier.of}</p>
    </div>
    <h2 id="sc-outcome-title" className="sc-outcome-quote"><q>{summary.tier.label.replace(/\.$/, "")}</q></h2>
    <p className="sc-outcome-pivot">{summary.pivot}</p>
    {tried.length > 0 && <p className="sc-outcome-compare">
      {tried.map((id) => <span key={id}><b className="sc-mark">{TAKES[id].label}</b> {done[id].summary.tier.rank} / {done[id].summary.tier.of}</span>)}
    </p>}
    <div className="sc-outcome-actions">
      <button type="button" className="sc-btn sc-btn--primary" onClick={onAnother}>{left > 0 ? `Another answer · ${left} left` : "Another answer"}</button>
      <button type="button" className="sc-btn" onClick={onReplay}>Restart</button>
    </div>
  </section>;
}

export default function Showcase() {
  const [run, setRun] = useState(startShowcase);
  const [take, setTake] = useState(null);
  const [done, setDone] = useState({});
  const cardRef = useRef(null);
  const deckRef = useRef(null);

  const patientBeat = run.transcript.at(-1);
  const youBeat = run.transcript.length > 1 ? run.transcript.at(-2) : null;
  const [typed, finished, finish] = useTyped(patientBeat.text);
  const offers = offersFor(run, take);
  const fork = atFork(run, take);
  const ended = run.phase === "ended";
  const summary = useMemo(() => (ended ? summaryOf(run) : null), [run, ended]);
  const segments = exchangeSegments(run);

  useEffect(() => {
    if (!ended) return;
    const takeId = takeOf(run);
    setDone((current) => ({ ...current, [takeId]: { run, summary: summaryOf(run) } }));
  }, [ended, run]);

  useEffect(() => {
    if (ended) cardRef.current?.focus({ preventScroll: true });
    else if (finished && run.turns > 0) deckRef.current?.querySelector("[role=group]")?.focus({ preventScroll: true });
  }, [ended, finished, run.turns]);

  const say = (optionId) => {
    const chosen = takeOfMove(optionId);
    if (chosen && !take) setTake(chosen);
    setRun((current) => step(current, optionId));
  };
  // Another answer goes straight back to the fork: the opening is the same every time.
  const another = () => { setTake(null); setRun(atForkRun()); };
  const replay = () => { setDone({}); setTake(null); setRun(startShowcase()); };

  return <main className="enc-encounter sc" data-testid="showcase" data-take={take ?? "none"} data-phase={ended ? "ended" : fork ? "fork" : "playing"}>
    <header className="sc-bar">
      <p className="sc-title">Vaccine Conversation Practice</p>
      <p className="sc-sub"><span>Fictional demo</span><span className="sc-wide" aria-hidden="true">·</span><span className="sc-wide">Lines from the reviewed script</span><span className="sc-wide" aria-hidden="true">·</span><span className="sc-wide">Not medical advice</span></p>
    </header>
    {/* Kevin, 12/1 (second look): use the space. Wide screens give the scene the left
        side at full height, and the line, the answers and the ladder share the right
        column. Phones stack the scene, the line and the answers. */}
    <div className="sc-stage">
      <section className="enc-viewport sc-scene" aria-label="The counter">
        {/* The scene mounts once per page: a new answer replays the same patient. */}
        <N64Scene patientId="jordan" beat={run.turns} label="First-person view across a pharmacy counter. Jordan waits on the other side, and your hand holds a pen." />
        <ExchangeArcs {...segments} />
        <div className="enc-hud-top">
          <p className="enc-readout">Exchange {Math.min(run.turns + 1, run.maxTurns)} / {run.maxTurns}</p>
          {take && <p className="sc-hud-take">{TAKES[take].label}</p>}
        </div>
      </section>
      <div className="sc-side">
        <div className="sc-panel-intro">
          <p className="sc-eyebrow">One patient, four answers</p>
          <h1 className="sc-headline">Jordan has a bus in ten minutes. What you say next decides how she leaves.</h1>
        </div>
        <article className="enc-dialogue sc-dialogue" aria-live="polite" onClick={finish}>
          {youBeat?.speaker === "You" && <p className="sc-you"><span>You</span>{youBeat.text}</p>}
          <p className="enc-speaker">{patientBeat.speaker}</p>
          <p className="enc-line">{typed}<span className="sc-caret" aria-hidden="true">{finished ? "" : "▌"}</span></p>
        </article>
        <section className={`enc-deck sc-deck${ended ? " is-ended" : ""}`} aria-label={ended ? "Outcome" : "Choose a line"} ref={deckRef}>
          {ended && summary && <Outcome takeId={take} summary={summary} done={done} onAnother={another} onReplay={replay} cardRef={cardRef} />}
          {!ended && <div className="enc-choices sc-choices" tabIndex="-1" data-count={offers.length} role="group" aria-label={fork ? "Four ways to answer" : "Your line"} data-ready={finished ? "yes" : "no"}>
            <p className="enc-choices-title">{fork ? "Four ways to answer · pick one" : "Your line"}</p>
            {offers.map((offer) => {
              const family = FAMILY[offer.family];
              return <button type="button" key={offer.id} className="enc-choice sc-choice" disabled={!finished} onClick={() => say(offer.id)} data-move={offer.id}>
                <span className="sc-choice-family" aria-hidden="true"><i>{family.mark}</i>{family.label}</span>
                <span className="sc-choice-line">{offer.label}</span>
              </button>;
            })}
          </div>}
        </section>
        <Ladder done={done} current={ended ? take : null} />
      </div>
    </div>
  </main>;
}
