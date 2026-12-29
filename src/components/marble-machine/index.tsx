"use client";

import { useReducedMotion } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";

import { calmly } from "../calm";
import { END, HEIGHT, SKILLS, TALL, WIDE, WORDS, lay, way, when } from "./engine/film";
import css from "./marble-machine.module.css";
import { type Part, PARTS } from "./parts";

const FILES = "/marble/";

/** How often in a row the film starts again after the browser took the graphics card away, or the line broke. */
const AGAIN = 3;

/** After so many milliseconds without trouble, what went wrong before no longer counts. */
const FINE = 30000;

const names = (...list: (string | false | undefined)[]) => list.filter(Boolean).join(" ");

/**
 * Hackathons, leadership and skills: one red marble runs through one big machine, and each stop moves the way that
 * project works. Scrolling plays the film, forwards and backwards. The picture is drawn in engine/; here are the words,
 * and the stills for whoever does not get the film.
 */
export function MarbleMachine() {
  const still = useReducedMotion();
  const [failed, setFailed] = useState(false);
  const film = !still && !failed;
  const fail = useCallback(() => setFailed(true), []);

  return (
    <section
      id="hackathons"
      className={css.machine}
      data-show={film ? "film" : "tale"}
      aria-label="Hackathons, leadership and skills"
    >
      <header className={css.name}>
        <h2>
          Hackathons <em>&amp; leadership</em>
        </h2>
        <p>Every stop on this track is a hackathon I built at, or something I led.</p>
      </header>
      {film && <Film onFail={fail} />}
      <Tale film={film} />
      {/* Without scripts there is no film, and its room must not stay empty. */}
      <noscript>
        <style>{`[data-marble-film]{display:none!important}[data-marble-tale]{position:static!important;width:auto!important;height:auto!important;clip-path:none!important}[data-marble-tale] [data-scene]{display:block!important}`}</style>
      </noscript>
    </section>
  );
}

/** The film. All of it but the switch is for the eye: the same words are in the tale, for whoever listens. */
function Film({ onFail }: { onFail: () => void }) {
  const [round, setRound] = useState(0);
  const [ready, setReady] = useState(false);
  const [behind, setBehind] = useState(false);
  const [standIn, setStandIn] = useState<number>();
  const [at, setAt] = useState(0); // the part the scroll is at
  const [arrived, setArrived] = useState<ReadonlySet<number>>(() => new Set()); // the parts whose stills are here
  const [running, setRunning] = useState(false);
  const [loud, setLoud] = useState(false);
  const [inSkills, setInSkills] = useState(false);

  const track = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const film = useRef<{ run: (on: boolean) => void; sound: (on: boolean) => Promise<void> }>(undefined);
  const trouble = useRef(0); // how often in a row it had to start again
  const over = useRef<number>(undefined); // the still the film last handed over to
  const here = useCallback((i: number) => setArrived((had) => (had.has(i) ? had : new Set(had).add(i))), []);

  useEffect(() => {
    const ending = new AbortController();
    const { signal } = ending;
    let stop = () => {};
    let since = Infinity; // when the film was ready

    const again = (why?: Error) => {
      if (why) console.info("The marble starts again:", why.message);
      if (performance.now() - since > FINE) trouble.current = 0;
      setReady(false);
      setBehind(false);
      setRunning(false);
      setLoud(false);
      if (++trouble.current <= AGAIN) setRound(round + 1);
      else onFail();
    };

    const begin = async () => {
      // How fast the line is does not matter: until the film is there, the stills go with the scroll. And Chrome calls
      // a good line "2g" when its answers take long for a moment.
      const { connection } = navigator as { connection?: { saveData?: boolean } };
      if (connection?.saveData) throw new Error("the visitor wants to save data");
      await closeBy(track.current, signal);
      await calmly(signal);
      const { start } = await import("./engine/main");
      if (signal.aborted || !track.current || !stage.current) return;
      const made = await start({
        track: track.current,
        stage: stage.current,
        from: FILES,
        pause: () => calmly(signal),
        ran: setRunning,
        behind: setBehind,
        lost: again,
      });
      if (signal.aborted) return made.stop();
      stop = made.stop;
      film.current = made;
      since = performance.now();
      setReady(true);
    };

    begin().catch((why) => {
      if (signal.aborted) return;
      if (why instanceof TypeError) return again(why); // that is what fetch says when the line broke
      console.info("The marble shows its stills:", why.message);
      onFail();
    });
    return () => {
      ending.abort();
      film.current = undefined;
      stop();
    };
  }, [onFail, round]);

  // Until the film is ready, the words follow the scroll all the same, each with its still. The still also stands in when
  // the visitor jumped ahead of the film, and there the engine has the words.
  useEffect(() => {
    const look = () => {
      if (!track.current || !stage.current) return;
      const { top, bottom, height } = track.current.getBoundingClientRect();
      const share = -top / Math.max(1, height - stage.current.offsetHeight);
      const T = when(Math.min(1, Math.max(0, share)) * way(END));
      setInSkills(T >= SKILLS);
      const now = WORDS.findLastIndex(([from]) => T >= from);
      setAt(now);
      if (ready && !behind) {
        over.current = undefined;
        return;
      }
      if (!ready)
        stage.current.querySelectorAll<HTMLElement>("[data-words]").forEach((words, i) => {
          words.dataset.on = String(i === now);
        });
      if (top > innerHeight || bottom < 0) return;
      // Once the film is up, a still takes its place only when it has arrived. Until then what is there stays: the last
      // picture of the film, or the still before.
      if (ready && arrived.has(now)) over.current = now;
      const part = over.current ?? now;
      setStandIn(part);
      lay(stage.current, part);
    };
    look();
    addEventListener("scroll", look, { passive: true });
    return () => removeEventListener("scroll", look);
  }, [ready, behind, arrived]);

  const turn = () => {
    setLoud(!loud);
    film.current?.sound(!loud).catch(() => setLoud(false));
  };

  return (
    <div
      ref={track}
      className={css.film}
      style={{ height: `calc(100lvh + ${HEIGHT - 100}svh)` }}
      data-marble-film
    >
      <div
        id="skills"
        className={css.anchor}
        style={{ top: `${(way(SKILLS) / way(END)) * (HEIGHT - 100)}svh` }}
      />
      <div
        ref={stage}
        className={css.stage}
        data-ready={ready}
        data-late={behind && standIn !== undefined && arrived.has(standIn)}
      >
        {standIn !== undefined && <StandIn key={standIn} part={PARTS[standIn]} onLoad={() => here(standIn)} />}
        {/* The stills around this place are fetched ahead of time: the film can fall behind at any moment. */}
        {ready && (
          <div hidden>
            {PARTS.map(
              (part, i) =>
                i >= at - 1 && i <= at + 2 && <Still key={part.id} part={part} soon onLoad={() => here(i)} />,
            )}
          </div>
        )}
        <div className={css.picture} data-picture aria-hidden />
        {PARTS.map((part) => (
          <Words key={part.id} part={part} />
        ))}
        <div className={css.grip} data-grip aria-hidden />
        <div className={css.flag} data-flag aria-hidden>
          <b>turn me</b>
        </div>
        <div className={css.controls}>
          <button type="button" className={css.control} onClick={() => film.current?.run(!running)}>
            <svg viewBox="0 0 12 12" aria-hidden>
              <path d={running ? "M1 1H11V11H1Z" : "M1 0 12 6 1 12Z"} />
            </svg>
            <span>{running ? "Stop" : "Let it run"}</span>
          </button>
          <button
            type="button"
            className={css.control}
            onClick={turn}
            data-on={loud}
            data-call={inSkills && !loud}
          >
            <svg viewBox="0 0 12 12" aria-hidden>
              {[2, 6, 10].map((x) => (
                <line key={x} x1={x} x2={x} y1="0" y2="12" />
              ))}
            </svg>
            <span>Turn sound {loud ? "off" : "on"}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

/** Waits until the visitor is six windows away or closer: the film is large, and not everybody comes this far. */
function closeBy(element: Element | null, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (!element) return resolve();
    const watch = new IntersectionObserver(
      ([{ isIntersecting }]) => {
        if (!isIntersecting) return;
        watch.disconnect();
        resolve();
      },
      { rootMargin: "600% 0px" },
    );
    watch.observe(element);
    signal.addEventListener("abort", () => {
      watch.disconnect();
      reject(signal.reason);
    });
  });
}

/** The same in stills, one below the other. While there is a film, only the words are here, for screen readers. */
function Tale({ film }: { film: boolean }) {
  return (
    <div className={css.tale} data-marble-tale>
      {PARTS.map((part) => (
        <div key={part.id} id={part.banner && !film ? "skills" : undefined} className={css.part}>
          <div className={css.scene} data-scene>
            <Still part={part} />
          </div>
          <Words part={part} inTale />
          {film && <p>{part.alt}</p>}
        </div>
      ))}
    </div>
  );
}

function Words({ part, inTale }: { part: Part; inTale?: boolean }) {
  const Headline = !inTale ? "p" : part.banner ? "h2" : "h3";
  return (
    <div
      className={names(
        css.words,
        css[part.place],
        part.event && css.event,
        part.banner && css.banner,
        part.caption && css.caption,
      )}
      data-words={inTale ? undefined : ""}
      data-banner={part.banner && !inTale ? "" : undefined}
      data-on={inTale}
      aria-hidden={!inTale}
    >
      {part.lines.length > 0 && (
        <Headline className={css.headline}>
          {part.lines.map((line) => (
            <span key={line} className={css.line}>
              <span>{line} </span>
            </span>
          ))}
          {part.turn && (
            <span className={css.line}>
              <em>{part.turn}</em>
            </span>
          )}
        </Headline>
      )}
      {(part.small || (!inTale && part.hint)) && (
        <p className={css.small}>{[part.small, !inTale && part.hint].filter(Boolean).join(" ")}</p>
      )}
    </div>
  );
}

/** A still in the place where the film will be. */
function StandIn({ part, onLoad }: { part: Part; onLoad: () => void }) {
  return (
    <div className={css.standIn} aria-hidden>
      <Still part={part} soon onLoad={onLoad} />
    </div>
  );
}

/** Browsers that cannot show AVIF get a JPEG: many of those that do not get the film are old. */
function Still({ part, soon, onLoad }: { part: Part; soon?: boolean; onLoad?: () => void }) {
  const file = `${FILES}still/${part.id}`;
  const tall = { media: "(max-aspect-ratio: 5/6)", width: TALL.w, height: TALL.h };
  return (
    <picture className={css.still}>
      <source type="image/avif" srcSet={`${file}-tall.avif`} {...tall} />
      <source type="image/avif" srcSet={`${file}.avif`} />
      <source srcSet={`${file}-tall.jpg`} {...tall} />
      <img
        src={`${file}.jpg`}
        width={WIDE.w}
        height={WIDE.h}
        alt={part.alt}
        loading={soon ? "eager" : "lazy"}
        fetchPriority={soon ? "high" : "auto"}
        decoding="async"
        onLoad={onLoad}
      />
    </picture>
  );
}
