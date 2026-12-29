"use client";

import { useReducedMotion } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";

import { calmly } from "../calm";
import css from "./about-crowd.module.css";
import { filmAt, HEIGHT, WORDS } from "./engine/film";
import { type Part, PARTS } from "./parts";

const FILES = "/crowd/";

/** How often the film starts again after the browser took the graphics card away. Phones do that. */
const AGAIN = 3;

/** The film waits for the stills, but no longer than this many milliseconds: a download can get stuck. */
const PATIENCE = 4000;

/** Upright windows have stills of their own. The styles draw the line at the same place. */
const UPRIGHT = "(max-aspect-ratio: 4/5)";

const address = ({ id }: Part, upright: boolean) => `${FILES}still/${id}${upright ? "-tall" : ""}.avif`;

const names = (...list: (string | false | undefined)[]) => list.filter(Boolean).join(" ");

/**
 * About: a square full of people, with me at the red computer in the middle. Scrolling is the camera,
 * and the crowd forms what the words say. The drawing is done in engine/; here are the words, and the
 * stills for whoever does not get the film.
 */
export function AboutCrowd() {
  const still = useReducedMotion();
  const [failed, setFailed] = useState(false);
  const film = !still && !failed;
  const fail = useCallback(() => setFailed(true), []);

  return (
    <section id="about" className={css.about} data-show={film ? "film" : "tale"} aria-label="About me">
      <header className={css.name}>
        <h2>
          About <em>me</em>
        </h2>
      </header>
      {film && <Film onFail={fail} />}
      <Tale />
      {/* Without scripts there is no film, and its room must not stay empty. */}
      <noscript>
        <style>{`[data-crowd-film]{display:none!important}[data-crowd-tale]{position:static!important;width:auto!important;height:auto!important;clip-path:none!important}[data-crowd-tale] [data-scene]{display:block!important}`}</style>
      </noscript>
    </section>
  );
}

/**
 * Gets the stills while the visitor is still on the way here, those of the first scenes first. The page itself asks for
 * each one only when its words come up. On a slow line it then stood behind the files of the film, which are several
 * times as large, and the words were on an empty page for seconds. Whoever holds on to the pictures can show them
 * without asking the server again.
 */
async function getStills() {
  const upright = matchMedia(UPRIGHT).matches;
  const get = (part: Part) =>
    new Promise<HTMLImageElement>((resolve) => {
      const image = new Image();
      image.onload = image.onerror = () => resolve(image);
      image.fetchPriority = "high";
      image.src = address(part, upright);
    });
  const first = await Promise.all(PARTS.slice(0, 3).map(get));
  return [...first, ...(await Promise.all(PARTS.slice(3).map(get)))];
}

/** The film. All of it is for the eye: the same words are in the tale, for whoever listens. */
function Film({ onFail }: { onFail: () => void }) {
  const [round, setRound] = useState(0);
  const [ready, setReady] = useState(false);
  const [standIn, setStandIn] = useState<number>();

  const track = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const stills = useRef<Promise<HTMLImageElement[]>>(null);

  useEffect(() => {
    const ending = new AbortController();
    const { signal } = ending;
    let stop = () => {};

    const begin = async () => {
      const { connection } = navigator as { connection?: { saveData?: boolean } };
      if (connection?.saveData) throw new Error("the visitor wants to save data");
      await calmly(signal);
      stills.current ??= getStills();
      await Promise.race([stills.current, new Promise((resolve) => setTimeout(resolve, PATIENCE))]);
      const { start } = await import("./engine/main");
      if (signal.aborted || !track.current || !stage.current) return;
      const film = await start({
        track: track.current,
        stage: stage.current,
        from: FILES,
        font: getComputedStyle(stage.current).getPropertyValue("--font-archivo"),
        pause: () => calmly(signal),
        lost: () => {
          setReady(false);
          if (round < AGAIN) setRound(round + 1);
          else onFail();
        },
      });
      if (signal.aborted) return film.stop();
      stop = film.stop;
      setReady(true);
    };

    begin().catch((why) => {
      if (signal.aborted) return;
      console.info("About shows its stills:", why.message);
      onFail();
    });
    return () => {
      ending.abort();
      stop();
    };
  }, [onFail, round]);

  // Until the film is ready, the words follow the scroll all the same, each with its still.
  useEffect(() => {
    if (ready) return;
    const look = () => {
      if (!track.current || !stage.current) return;
      const { top, bottom, height } = track.current.getBoundingClientRect();
      const share = -top / Math.max(1, height - stage.current.offsetHeight);
      const s = filmAt(Math.min(1, Math.max(0, share)));
      const now = WORDS.findLastIndex(([from]) => s >= from);
      stage.current.querySelectorAll<HTMLElement>("[data-words]").forEach((words, i) => {
        words.dataset.on = String(i === now);
      });
      if (top < innerHeight && bottom > 0) setStandIn(now);
    };
    look();
    addEventListener("scroll", look, { passive: true });
    return () => removeEventListener("scroll", look);
  }, [ready]);

  return (
    <div
      ref={track}
      className={css.film}
      style={{ height: `calc(100lvh + ${HEIGHT - 100}svh)` }}
      data-crowd-film
      aria-hidden
    >
      <div ref={stage} className={css.stage} data-ready={ready}>
        {standIn !== undefined && <StandIn key={standIn} part={PARTS[standIn]} />}
        <div className={css.picture} data-picture />
        {PARTS.map((part) => (
          <Words key={part.id} part={part} />
        ))}
        <div className={names(css.tag, css.me)} data-tag="me">
          <b>me</b>
        </div>
        <div className={names(css.tag, css.you)} data-tag="you">
          <b>you</b>
        </div>
      </div>
    </div>
  );
}

/** The same in stills, one below the other. While there is a film, only the words are here, for screen readers. */
function Tale() {
  return (
    <div className={css.tale} data-crowd-tale>
      {PARTS.map((part) => (
        <div key={part.id} className={css.part}>
          <div className={css.scene} data-scene data-fades={part.fades}>
            <Still part={part} />
            {part.flag && <Flag {...part.flag} />}
          </div>
          <Words part={part} inTale />
        </div>
      ))}
    </div>
  );
}

function Words({ part, inTale }: { part: Part; inTale?: boolean }) {
  const Headline = inTale ? "h3" : "p";
  return (
    <div
      className={names(css.words, css[part.place], part.beside && css.beside)}
      data-words={inTale ? undefined : ""}
      data-on={inTale}
    >
      <Headline className={css.headline}>
        {[...part.lines, part.turn].map((line, i, { length }) => (
          <span key={line} className={css.line}>
            {i < length - 1 ? <span>{line} </span> : <em>{line}</em>}
          </span>
        ))}
      </Headline>
      {part.small && <p className={css.small}>{part.small}</p>}
    </div>
  );
}

/** A still in the place where the film will be. */
function StandIn({ part }: { part: Part }) {
  const place = { "--top": `${part.upright.top}%`, "--share": `${part.upright.share}%` };
  return (
    <div className={css.standIn} style={place as React.CSSProperties}>
      <Still part={part} />
    </div>
  );
}

function Still({ part }: { part: Part }) {
  return (
    <picture className={css.still}>
      <source
        media={UPRIGHT}
        srcSet={address(part, true)}
        width={1080}
        height={part.upright.height}
      />
      <img
        src={address(part, false)}
        width={2400}
        height={1200}
        alt={part.alt}
        loading="lazy"
        decoding="async"
      />
    </picture>
  );
}

function Flag({ wide, tall, light }: NonNullable<Part["flag"]>) {
  const place = {
    "--x": `${wide[0]}%`,
    "--y": `${wide[1]}%`,
    "--tall-x": `${tall[0]}%`,
    "--tall-y": `${tall[1]}%`,
  };
  return (
    <span
      className={names(css.tag, css.me)}
      style={place as React.CSSProperties}
      data-on
      data-flip={light}
      aria-hidden
    >
      <b>me</b>
    </span>
  );
}
