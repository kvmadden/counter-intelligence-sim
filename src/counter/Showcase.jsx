import { useEffect, useMemo, useRef, useState } from "react";
import { ExchangeArcs } from "./ExchangeArcs.jsx";
import { exchangeSegments } from "./hud.js";
import N64Scene from "./N64Scene.jsx";
import { TIER_LADDER } from "./tiers.js";
import { SHARED, TAKES, atFork, offersFor, other, startShowcase, step, summaryOf, takeOf, takeOfMove } from "./showcase.js";

// The public field demo (2026-12-01): one short run of Jordan's file with one fork,
// for visitors who cannot open the full game. The scene, the line, the move cards
// and the outcome ladder are the game's own. What is new is the frame: a branch map
// that lights the path taken, and the ladder showing where each take lands.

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

function Pips({ rank, of, tone }) {
  return <span className={`sc-pips sc-pips--${tone}`} aria-hidden="true">
    {Array.from({ length: of }, (_, index) => <i key={index} className={index < rank ? "is-lit" : undefined} />)}
  </span>;
}

// The tape: the shared moves, then two lanes. A lane shows its lines only once it has
// been played, so the fork never spoils its own endings.
function BranchMap({ live, liveTake, done }) {
  const beats = (run) => run.transcript.filter((beat) => beat.speaker === "You");
  const shared = beats(live).slice(0, SHARED.length);
  const sharedFallback = done.listen ?? done.push;
  const sharedRows = shared.length ? shared : [];
  const lane = (takeId) => {
    const take = TAKES[takeId];
    const finished = done[takeId];
    const playing = liveTake === takeId ? live : null;
    const run = playing ?? finished?.run ?? null;
    const said = run ? beats(run).slice(SHARED.length) : [];
    const total = take.moves.length;
    return <div className={`sc-lane sc-lane--${takeId}${said.length ? " is-open" : ""}`} data-take={takeId}>
      <p className="sc-lane-head"><span className="sc-lane-glyph" aria-hidden="true">{take.glyph}</span>{take.label}</p>
      <ol className="sc-lane-steps">
        {Array.from({ length: total }, (_, index) => {
          const beat = said[index];
          return <li key={index} className={beat ? "is-said" : undefined}>
            {beat ? <span>{beat.text}</span> : <span className="sc-redacted" aria-label="Not played yet" />}
          </li>;
        })}
      </ol>
      <div className={`sc-lane-end${finished ? " is-found" : ""}`}>
        {finished
          ? <><strong>{finished.summary.ending.name}</strong><span className="sc-lane-rank">Rank {finished.summary.tier.rank} / {finished.summary.tier.of}</span></>
          : <><strong className="sc-locked">Ending locked</strong><span className="sc-lane-rank">Play this take</span></>}
      </div>
    </div>;
  };
  return <section className="sc-map" aria-label="Branch map">
    <p className="sc-eyebrow">Branch map</p>
    <ol className="sc-shared">
      {SHARED.map((id, index) => {
        const beat = sharedRows[index] ?? (sharedFallback ? beats(sharedFallback.run)[index] : null);
        return <li key={id} className={beat ? "is-said" : undefined}>{beat ? beat.text : <span className="sc-redacted" aria-label="Not played yet" />}</li>;
      })}
    </ol>
    <div className={`sc-fork${atFork(live, liveTake) ? " is-now" : ""}`}><span>The fork</span></div>
    <div className="sc-lanes">{lane("listen")}{lane("push")}</div>
  </section>;
}

function Ladder({ done, liveTake, live }) {
  const marks = (rank) => Object.entries(done).filter(([, value]) => value?.summary.tier.rank === rank).map(([takeId]) => takeId);
  return <section className="sc-ladder" aria-label="How Jordan would describe it">
    <p className="sc-eyebrow">How Jordan tells it on the way out</p>
    <ol>
      {[...TIER_LADDER].map((tier, index) => ({ tier, rank: index + 1 })).reverse().map(({ tier, rank }) => {
        const here = marks(rank);
        const label = Object.entries(done).find(([, value]) => value?.summary.tier.rank === rank)?.[1]?.summary.tier.label ?? tier.label;
        return <li key={tier.id} className={here.length ? "is-hit" : undefined} data-rank={rank}>
          <span className="sc-rung">{rank}</span>
          <span className="sc-rung-text"><q>{label.replace(/\.$/, "")}</q><small>{tier.means}</small></span>
          <span className="sc-rung-marks">{here.map((takeId) => <b key={takeId} className={`sc-mark sc-mark--${takeId}`}>{TAKES[takeId].label}</b>)}</span>
        </li>;
      })}
    </ol>
    {!Object.keys(done).length && <p className="sc-ladder-hint">{live.turns ? "Both takes start the same. The fork decides the rung." : "Six rungs, in the patient's own words. Pressure caps the climb."}</p>}
  </section>;
}

function Outcome({ takeId, summary, done, onOther, onReplay, cardRef }) {
  const otherId = other(takeId);
  const otherDone = done[otherId]?.summary;
  return <section className={`sc-outcome sc-outcome--${takeId}`} aria-labelledby="sc-outcome-title" tabIndex="-1" ref={cardRef} data-testid="showcase-outcome">
    <div className="sc-outcome-top">
      <p className="sc-stamp">{summary.ending.name}</p>
      <p className="sc-outcome-rank"><Pips rank={summary.tier.rank} of={summary.tier.of} tone={takeId} /> Rank {summary.tier.rank} / {summary.tier.of}</p>
    </div>
    <h2 id="sc-outcome-title" className="sc-outcome-quote"><q>{summary.tier.label.replace(/\.$/, "")}</q></h2>
    <p className="sc-outcome-happened">{summary.happened}</p>
    <p className="sc-outcome-pivot"><span className="sc-eyebrow">What the fork did</span>{summary.pivot}</p>
    {summary.method && <p className="sc-outcome-note">{summary.method}</p>}
    {summary.sources.length > 0 && <p className="sc-outcome-sources">{summary.sources.length} facts used, each from a CDC page · {summary.sources.every((source) => source.label === summary.sources[0].label) ? summary.sources[0].label : "review status on each"}</p>}
    {otherDone && <p className="sc-outcome-compare">
      <span className={`sc-mark sc-mark--${otherId}`}>{TAKES[otherId].label}</span> {otherDone.ending.name} · Rank {otherDone.tier.rank} / {otherDone.tier.of}
    </p>}
    <div className="sc-outcome-actions">
      <button type="button" className="sc-btn sc-btn--primary" onClick={onOther}>{otherDone ? `Watch the ${TAKES[otherId].label.toLowerCase()} take again` : `Play the ${TAKES[otherId].label.toLowerCase()} take`}</button>
      <button type="button" className="sc-btn" onClick={onReplay}>Start over</button>
    </div>
  </section>;
}

export default function Showcase() {
  const [run, setRun] = useState(startShowcase);
  const [take, setTake] = useState(null);
  const [done, setDone] = useState({});
  const [round, setRound] = useState(0);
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
  const restart = (takeId = null) => { setRun(startShowcase()); setTake(takeId); setRound((value) => value + 1); };
  const playOther = () => {
    const next = other(take);
    if (done[next]) { setRun(done[next].run); setTake(next); return; }
    restart(null);
  };
  const replay = () => { setDone({}); restart(null); };

  return <main className="enc-encounter sc" data-testid="showcase" data-take={take ?? "none"} data-phase={ended ? "ended" : fork ? "fork" : "playing"}>
    <header className="sc-bar">
      <p className="sc-title">Counter Intelligence</p>
      <p className="sc-sub"><span>Field demo</span><span aria-hidden="true">·</span><span>Fictional patient</span><span aria-hidden="true" className="sc-hide-narrow">·</span><span className="sc-hide-narrow">Every line from the game's script</span></p>
    </header>
    <div className="sc-stage">
      <div className="sc-counter">
        <section className="enc-viewport" aria-label="The counter">
          <N64Scene key={`jordan-${round}`} patientId="jordan" beat={run.turns} label="First-person view across a pharmacy counter. Jordan waits on the other side, and your hand holds a pen." />
          <ExchangeArcs {...segments} />
          <div className="enc-hud-top">
            <p className="enc-readout">Exchange {Math.min(run.turns + 1, run.maxTurns)} / {run.maxTurns}</p>
            {take && <p className={`sc-hud-take sc-hud-take--${take}`}>{TAKES[take].label} take</p>}
          </div>
          {fork && finished && <p className="sc-fork-banner" aria-hidden="true">The fork</p>}
        </section>
        <article className="enc-dialogue sc-dialogue" aria-live="polite" onClick={finish}>
          {youBeat?.speaker === "You" && <p className={`sc-you${youBeat.push ? " is-push" : ""}`}><span>You</span>{youBeat.text}</p>}
          <p className="enc-speaker">{patientBeat.speaker}</p>
          <p className="enc-line">{typed}<span className="sc-caret" aria-hidden="true">{finished ? "" : "▌"}</span></p>
        </article>
        <section className={`enc-deck sc-deck${ended ? " is-ended" : ""}`} aria-label={ended ? "Outcome" : "Choose a line"} ref={deckRef}>
          {ended && summary && <Outcome takeId={take} summary={summary} done={done} onOther={playOther} onReplay={replay} cardRef={cardRef} />}
          {!ended && <div className="enc-choices sc-choices" tabIndex="-1" data-count={offers.length} role="group" aria-label={fork ? "The fork: choose a line" : "Your line"} data-ready={finished ? "yes" : "no"}>
            <div className="enc-choices-head"><p className="enc-choices-title">{fork ? "The fork · choose a line" : "Your line"}</p>{!finished && <button type="button" className="enc-back" onClick={finish}>Skip</button>}</div>
            {offers.map((offer) => {
              const family = FAMILY[offer.family];
              return <button type="button" key={offer.id} className="enc-choice sc-choice" disabled={!finished} onClick={() => say(offer.id)} data-move={offer.id}>
                <span className="sc-choice-family" aria-hidden="true"><i>{family.mark}</i>{family.label}</span>
                <span className="sc-choice-line">{offer.label}</span>
              </button>;
            })}
          </div>}
        </section>
      </div>
      <aside className="sc-panel" aria-label="How the fork plays out">
        <div className="sc-panel-intro">
          <p className="sc-eyebrow">One fork, two endings</p>
          <h1 className="sc-headline">Same patient. Same opening. One choice decides how she leaves.</h1>
          <p className="sc-lede">Jordan has a bus in ten minutes and a bad memory of last year's shot. You play the pharmacist. The game ranks the result by what happened <em>and</em> how you got there.</p>
        </div>
        <BranchMap live={run} liveTake={take} done={done} />
        <Ladder done={done} liveTake={take} live={run} />
        <p className="sc-fine">Fictional prototype for practicing conversations. Not medical advice.</p>
      </aside>
    </div>
  </main>;
}
