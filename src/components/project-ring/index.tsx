"use client";

import { useReducedMotion } from "motion/react";
import { memo, useCallback, useEffect, useRef, useState } from "react";

import { type Project, PROJECTS } from "@/lib/projects";

import css from "./project-ring.module.css";
import { type Act, createRing, type Ring } from "./ring";

/** How far a whole turn of the ring reaches down the page, in screens. */
const TURN = 3;

const two = (number: number) => String(number).padStart(2, "0");

/** The pictures that suit this screen. They are made by the hero-concepts/tools/ring-*.mjs tools. */
function pictures() {
  const small = window.matchMedia("(max-width: 900px)").matches;
  const upright = window.matchMedia("(orientation: portrait)").matches ? "-tall" : "";
  return {
    cards: PROJECTS.map((project) => `/ring/${small ? "small/" : ""}${project.id}.webp`),
    width: small ? 360 : 576,
    height: small ? 640 : 1024,
    sky: `/ring/sky${upright}.webp`,
    clouds: `/ring/clouds${upright}.webp`,
  };
}

/**
 * The projects: a ring of cards that builds itself, and that you then fly into. The drawing is done in
 * ring.ts; here is all the text around it, and the plain list for whoever does not get the ring.
 */
export function ProjectRing() {
  const still = useReducedMotion();
  const [failed, setFailed] = useState(false);
  const [asked, setAsked] = useState(false);
  const list = Boolean(still) || failed || asked;

  const section = useRef<HTMLElement>(null);

  const change = (toList: boolean) => {
    setAsked(toList);
    requestAnimationFrame(() => section.current?.scrollIntoView({ behavior: "instant" }));
  };

  return (
    <section ref={section} id="work" className={css.work} data-list={list}>
      <Show hidden={list} onList={() => change(true)} onFail={() => setFailed(true)} />
      <List onRing={asked && !failed && !still ? () => change(false) : undefined} />
    </section>
  );
}

function Show({ hidden, onList, onFail }: {
  hidden: boolean;
  onList: () => void;
  onFail: () => void;
}) {
  const still = useReducedMotion();
  const [act, setAct] = useState<Act>("wait");
  const [count, setCount] = useState(0);
  const [front, setFront] = useState(0);
  const [paused, setPaused] = useState(false);
  const [reading, setReading] = useState(false);
  const [stepped, setStepped] = useState(false);

  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const ring = useRef<Ring>(null);
  const fail = useRef(onFail);
  useEffect(() => {
    fail.current = onFail;
  }, [onFail]);

  /** Tells the ring how much of it can be seen. */
  const look = useCallback(() => {
    const box = stage.current?.getBoundingClientRect();
    if (!box) return;
    const seen = Math.min(innerHeight, box.bottom) - Math.max(0, box.top);
    const pinned = Math.abs(box.top) < 1;
    ring.current?.look(seen > 0, seen > 0.55 * box.height);
    // Its picture reaches up behind the menu, which then has to let it through.
    const menu = document.documentElement;
    if (seen > 0) menu.dataset.sky = pinned ? "on" : "off";
    else delete menu.dataset.sky;
    return pinned;
  }, []);

  /** Tells the ring how much room the text needs, and the title where to go. */
  const fit = useCallback(() => {
    const box = stage.current;
    const mark = document.querySelector<HTMLElement>("header a[href='#top']");
    if (!box || !strip.current || !title.current) return;
    ring.current?.frame(
      parseFloat(getComputedStyle(box).getPropertyValue("--nav")),
      box.offsetHeight - strip.current.offsetTop,
    );
    if (!mark) return;
    const size = (of: HTMLElement) => parseFloat(getComputedStyle(of).fontSize);
    const { style, offsetLeft, offsetTop } = title.current;
    const small = size(mark);
    style.setProperty("--to-x", `${mark.offsetLeft + mark.offsetWidth + 0.85 * small - offsetLeft}px`);
    style.setProperty("--to-y", `${mark.offsetTop - offsetTop}px`);
    style.setProperty("--to-size", `${small / size(title.current)}`);
  }, []);

  useEffect(() => {
    if (still || !canvas.current || !stage.current || !strip.current) return;
    const ending = new AbortController();
    const { signal } = ending;

    const resized = new ResizeObserver(() => {
      fit();
      look();
    });

    createRing(
      canvas.current,
      pictures(),
      {
        onAct: setAct,
        onCount: setCount,
        onFront: setFront,
        onOpen: (project) => {
          const { live, code } = PROJECTS[project];
          window.open(live ?? code, "_blank", "noopener");
        },
        onLost: () => fail.current(),
      },
      signal,
    ).then(
      (made) => {
        if (signal.aborted) return;
        ring.current = made;
        resized.observe(stage.current!);
        resized.observe(strip.current!);
      },
      () => {
        if (!signal.aborted) fail.current();
      },
    );

    // Scrolling through the section turns the ring once.
    let last = scrollY;
    const onScroll = () => {
      const by = scrollY - last;
      last = scrollY;
      if (look()) ring.current?.scroll((by / (TURN * innerHeight)) * PROJECTS.length);
    };
    addEventListener("scroll", onScroll, { passive: true, signal });

    return () => {
      ending.abort();
      resized.disconnect();
      ring.current = null;
      delete document.documentElement.dataset.sky;
    };
  }, [fit, look, still]);

  // Whoever reads or steps through the projects does not want them to move on.
  useEffect(() => ring.current?.hold(paused || reading), [act, paused, reading]);

  const step = (by: number) => {
    setStepped(true);
    ring.current?.step(by);
  };
  const open = act === "open";

  return (
    <div
      className={css.track}
      data-ring
      hidden={hidden}
      style={{ height: `calc(100lvh + ${TURN * 100}svh)` }}
    >
      <div ref={stage} className={css.stage} data-act={act}>
        <canvas ref={canvas} className={css.canvas} aria-hidden />

        <h2 ref={title} className={css.title}>
          <span className={css.slash} aria-hidden>
            /
          </span>
          Projects
        </h2>

        <p className={css.count} aria-hidden>
          <Digits value={count} />
          <span className={css.of}>of {PROJECTS.length}</span>
        </p>

        <div
          ref={strip}
          className={css.strip}
          inert={!open}
          onPointerEnter={(event) => event.pointerType === "mouse" && setReading(true)}
          onPointerLeave={() => setReading(false)}
          onFocus={(event) => event.target.matches(":focus-visible") && setReading(true)}
          onBlur={() => setReading(false)}
        >
          <Captions front={front} live={stepped} />

          <div className={css.controls}>
            <p className={css.place}>
              {two(front + 1)} <span>/ {PROJECTS.length}</span>
            </p>
            <button type="button" onClick={() => step(-1)} aria-label="Previous project">
              <Icon d="M14.5 5 7.5 12l7 7" />
            </button>
            <button
              type="button"
              onClick={() => setPaused(!paused)}
              aria-label={paused ? "Let the ring turn" : "Stop the ring"}
            >
              <Icon d={paused ? "M8.5 5.5v13l10-6.5z" : "M9 6v12M15 6v12"} />
            </button>
            <button type="button" onClick={() => step(1)} aria-label="Next project">
              <Icon d="m9.5 5 7 7-7 7" />
            </button>
            <button type="button" className={css.asList} onClick={onList}>
              List
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/** A number whose digits roll. */
const Digits = memo(function Digits({ value }: { value: number }) {
  return (
    <span className={css.digits}>
      {two(value)
        .split("")
        .map((digit, i) => (
          <span key={i} className={css.digit}>
            <span style={{ transform: `translateY(${-10 * Number(digit)}%)` }}>
              {Array.from({ length: 10 }, (_, n) => (
                <span key={n}>{n}</span>
              ))}
            </span>
          </span>
        ))}
    </span>
  );
});

/**
 * What there is to say about the project in front. The last one leaves upwards as the next comes in.
 * All of them are there from the start: writing one out when its turn comes takes a slow phone a
 * quarter of a second, and the ring would stand still for that long each time.
 */
function Captions({ front, live }: { front: number; live: boolean }) {
  const [shown, setShown] = useState({ now: front, before: -1 });
  if (shown.now !== front) setShown({ now: front, before: shown.now });

  return (
    <div className={css.captions} aria-live={live ? "polite" : "off"}>
      {PROJECTS.map((project, i) => (
        <Caption
          key={project.id}
          project={project}
          place={i === shown.now ? "front" : i === shown.before ? "leaving" : undefined}
          first={i === shown.now && shown.before < 0}
        />
      ))}
    </div>
  );
}

const Caption = memo(function Caption({ project, place, first }: {
  project: Project;
  place?: "front" | "leaving";
  first: boolean;
}) {
  return (
    <div className={css.caption} data-place={place} data-first={first} inert={place !== "front"}>
      <h3 className={css.name}>
        <span>{project.name}</span>
      </h3>
      <p className={css.kind}>
        <span>
          {project.kind}
          {project.at && <span className={css.at}>{project.at}</span>}
        </span>
      </p>
      <p className={css.line}>
        <span>{project.line}</span>
      </p>
      <p className={css.links}>
        <span>
          <Links project={project} />
        </span>
      </p>
    </div>
  );
});

function Links({ project }: { project: Project }) {
  return (
    <>
      {project.live && (
        <a href={project.live} target="_blank" rel="noreferrer">
          Live site
          <span className="sr-only"> of {project.name}</span>
          <Icon d="M7 17 17 7M8.5 7H17v8.5" />
        </a>
      )}
      <a href={project.code} target="_blank" rel="noreferrer">
        Code
        <span className="sr-only"> of {project.name}</span>
        <Icon d="M7 17 17 7M8.5 7H17v8.5" />
      </a>
    </>
  );
}

function Icon({ d }: { d: string }) {
  return (
    <svg className={css.icon} viewBox="0 0 24 24" aria-hidden>
      <path d={d} />
    </svg>
  );
}

/** The same projects without the ring: without scripts, with less motion, or for whoever prefers it. */
function List({ onRing }: { onRing?: () => void }) {
  return (
    <div className={css.list} data-list-of-projects>
      <div className={css.head}>
        <h2>Projects</h2>
        {onRing && (
          <button type="button" className={css.asRing} onClick={onRing}>
            Back to the ring
          </button>
        )}
      </div>
      <ol>
        {PROJECTS.map((project) => (
          <li key={project.id}>
            {/* eslint-disable-next-line @next/next/no-img-element -- made in its final size */}
            <img src={`/ring/small/${project.id}.webp`} width={360} height={640} alt="" loading="lazy" />
            <h3 className={css.name}>{project.name}</h3>
            <p className={css.kind}>
              {project.kind}
              {project.at && <span className={css.at}>{project.at}</span>}
            </p>
            <p className={css.line}>{project.line}</p>
            <p className={css.links}>
              <Links project={project} />
            </p>
          </li>
        ))}
      </ol>
    </div>
  );
}
