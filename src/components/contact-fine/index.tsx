"use client";

import { useReducedMotion } from "motion/react";
import { Fragment, type MouseEvent as Click, useCallback, useEffect, useRef, useState } from "react";

import { PROFILE, SOCIALS } from "@/lib/content";

import { calmly } from "../calm";
import css from "./contact-fine.module.css";
import type { Cable, CableEvents } from "./engine";

const social = (label: string) => SOCIALS.find((each) => each.label === label)!.href;

/** In the order of the sockets. The names are also on the plates: see hero-concepts/contact/cable/letters.html. */
const LINES = [
  { label: "Email", href: social("Email"), says: PROFILE.email },
  { label: "LinkedIn", href: social("LinkedIn"), says: social("LinkedIn").replace(/^https:\/\//, "") },
  { label: "GitHub", href: social("GitHub"), says: social("GitHub").replace(/^https:\/\//, "") },
  { label: "Résumé", href: PROFILE.resume, says: "Open my résumé" },
];

const here = (href: string) => href.startsWith("mailto:");

/**
 * Nobody sees the cable for a while, so it gets ready after the film in About, the heaviest thing on the page, and
 * only while nothing moves, or the film would stop for it. But whoever is nearly here does not have to wait for that.
 */
async function getReady(section: Element, canvas: HTMLCanvasElement, events: CableEvents, signal: AbortSignal) {
  let [near, moved] = [false, -1000];
  addEventListener("scroll", () => void (moved = performance.now()), { passive: true, signal });
  const watch = new IntersectionObserver((seen) => void (near = seen[seen.length - 1].isIntersecting), { rootMargin: "200% 0px" });
  watch.observe(section);
  signal.addEventListener("abort", () => watch.disconnect());
  const moment = (ms = 0) => new Promise<void>((resolve) => setTimeout(resolve, ms));
  do {
    await moment(200);
    signal.throwIfAborted();
  } while (!near && document.querySelector("#about [data-ready='false']"));

  const pause = async () => {
    while (!near && performance.now() - moved < 300) await moment(100);
    await (near ? moment() : calmly(signal));
  };
  await pause();
  const { createCable } = await import("./engine");
  signal.throwIfAborted();
  return createCable(canvas, events, signal, pause);
}

/**
 * The visitor is through: the mail program or a new tab opens. A browser that does not let a page open a tab
 * (Safari, more than a second after the click, or the ones inside other apps) goes there in this one.
 */
function connect(line: number) {
  const { href } = LINES[line];
  const tab = here(href) ? null : open(href, "_blank");
  if (tab) tab.opener = null;
  else location.href = href;
}

/** Not everybody has a mail program that opens. */
function Copy({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (!done) return;
    const timer = setTimeout(() => setDone(false), 1800);
    return () => clearTimeout(timer);
  }, [done]);
  return (
    <button type="button" className={css.copy} onClick={() => navigator.clipboard.writeText(text).then(() => setDone(true), () => {})}>
      {done ? "Copied" : "Copy"}
    </button>
  );
}

/**
 * The last section: a red cable and a board with four sockets. Whoever plugs it in is connected. The drawing
 * is done in engine.ts; here are the hand that holds the plug and the links, which are real ones that lie on
 * the sockets, so that a click, a finger and the keyboard work, too.
 */
export function Contact() {
  const still = useReducedMotion();
  const [failed, setFailed] = useState(false);
  const [through, setThrough] = useState<number | null>(null);
  const track = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const board = useRef<HTMLUListElement>(null);
  const cable = useRef<Cable>(null);
  /** Opens the line that somebody has just asked for. */
  const timer = useRef(0);
  /** The hand has moved the plug, so what the browser takes for a click is none. */
  const dragged = useRef(false);

  /**
   * The line opens in a moment, when the plug is in. The clock starts right at the click, or when the hand lets go, and
   * stays below a second: Safari takes a tab that opens later, or because the plug has arrived, for an advert.
   */
  const dial = useCallback((n: number, moment: number) => {
    clearTimeout(timer.current);
    timer.current = window.setTimeout(connect, moment, n);
  }, []);

  useEffect(() => {
    const [way, box, picture, links] = [track.current, stage.current, canvas.current, board.current];
    if (!way || !box || !picture || !links || failed) return;
    const ending = new AbortController();
    const { signal } = ending;

    const follow = (now?: boolean) => {
      const { top, bottom, height } = way.getBoundingClientRect();
      cable.current?.go(still ? 1 : -top / Math.max(1, height - box.offsetHeight), now);
      cable.current?.look(bottom > 0 && top < innerHeight);
    };

    getReady(
      way,
      picture,
      {
        onFit: (sockets, line) => {
          sockets.forEach((place, n) => Object.entries(place).forEach(([side, size]) => box.style.setProperty(`--${side}-${n}`, `${size.toFixed(1)}px`)));
          Object.entries(line).forEach(([side, size]) => box.style.setProperty(`--line-${side}`, `${size.toFixed(1)}px`));
        },
        onMove: (x, y, size, arrived) => {
          links.style.transform = `translate(${x}px, ${y}px) scale(${size})`;
          if (arrived !== box.hasAttribute("data-arrived")) box.toggleAttribute("data-arrived", arrived);
        },
        onSeat: setThrough,
        onLost: () => setFailed(true),
      },
      signal,
    ).then(
      (made) => {
        if (signal.aborted) return;
        cable.current = made;
        follow(true);
        box.dataset.ready = "";
      },
      (problem: unknown) => {
        if (signal.aborted) return;
        console.info("Contact shows plain links:", problem);
        setFailed(true);
      },
    );

    const place = ({ clientX, clientY }: { clientX: number; clientY: number }) => {
      const { left, top } = box.getBoundingClientRect();
      return [clientX - left, clientY - top] as const;
    };
    let from: readonly [number, number] | null = null;

    addEventListener("scroll", () => follow(), { passive: true, signal });
    addEventListener("resize", () => follow(), { signal });
    // A finger on the plug moves the plug and not the page.
    box.addEventListener(
      "touchstart",
      (event) => {
        if (event.touches.length === 1 && cable.current?.over(...place(event.touches[0]), true)) event.preventDefault();
      },
      { passive: false, signal },
    );
    box.addEventListener(
      "pointerdown",
      (event) => {
        const at = place(event);
        dragged.current = false;
        if (event.button || !cable.current?.over(...at, event.pointerType === "touch")) return;
        from = at;
        clearTimeout(timer.current);
        box.setPointerCapture(event.pointerId);
        box.dataset.hand = "holds";
        cable.current.take(...at);
      },
      { capture: true, signal },
    );
    box.addEventListener(
      "pointermove",
      (event) => {
        const at = place(event);
        if (from) {
          if (Math.hypot(at[0] - from[0], at[1] - from[1]) > 5) dragged.current = true;
          return cable.current?.drag(...at);
        }
        if (event.pointerType !== "mouse") return;
        cable.current?.lean((at[0] / box.offsetWidth) * 2 - 1, 1 - (at[1] / box.offsetHeight) * 2);
        const near = cable.current?.over(...at);
        if (near !== (box.dataset.hand === "near")) box.dataset.hand = near ? "near" : "";
      },
      { signal },
    );
    const release = (event: PointerEvent) => {
      if (!from) return;
      from = null;
      box.dataset.hand = "";
      const n = cable.current?.drop() ?? null;
      if (n === null || event.type === "pointercancel") return;
      if (dragged.current) dial(n, 600);
      else if (event.pointerType !== "mouse" || box.hasPointerCapture(event.pointerId)) connect(n);
    };
    box.addEventListener("pointerup", release, { signal });
    box.addEventListener("pointercancel", release, { signal });
    return () => {
      ending.abort();
      clearTimeout(timer.current);
      links.style.transform = "";
      cable.current = null;
    };
  }, [dial, failed, still]);

  /** A click on a socket: the plug goes there by itself, and then the line opens. */
  const call = (n: number) => (event: Click) => {
    if (failed || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || !cable.current) return;
    event.preventDefault();
    if (dragged.current) return void (dragged.current = false);
    if (through === n) return connect(n);
    dial(n, still ? 380 : 800);
    cable.current.plug(n, Boolean(still));
  };

  /** Whoever comes here with the keyboard gets to the board at once. */
  const arrive = () => {
    const [way, box] = [track.current, stage.current];
    if (!way || !box || box.hasAttribute("data-arrived") || failed) return;
    scrollTo({ top: scrollY + way.getBoundingClientRect().bottom - box.offsetHeight, behavior: "instant" });
  };

  return (
    <section id="contact" className={css.contact} aria-labelledby="contact-title" data-plain={failed || undefined}>
      <div ref={track} className={css.track}>
        <div ref={stage} className={css.stage} data-through={through ?? undefined}>
          <canvas ref={canvas} className={css.canvas} aria-hidden />
          <h2 id="contact-title" className={css.title}>
            Let’s <em>connect.</em>
          </h2>
          <ul ref={board} className={css.board} onFocus={arrive}>
            {LINES.map(({ label, href, says }, n) => (
              <li key={label}>
                <a
                  href={href}
                  target={here(href) ? undefined : "_blank"}
                  rel="noreferrer"
                  draggable={false}
                  style={{ left: `var(--left-${n})`, top: `var(--top-${n})`, width: `var(--width-${n})`, height: `var(--height-${n})` }}
                  onClick={call(n)}
                  onPointerEnter={() => cable.current?.greet(n)}
                  onPointerLeave={() => cable.current?.greet(null)}
                  onFocus={() => cable.current?.greet(n)}
                  onBlur={() => cable.current?.greet(null)}
                >
                  <b>{label}</b> <span>{says}</span>
                </a>
              </li>
            ))}
          </ul>
          <p className={css.line} aria-live="polite">
            {through === null ? (
              <>
                Drag the plug into a socket, or <span className={css.mouse}>click</span>
                <span className={css.finger}>tap</span> one.
              </>
            ) : (
              <>
                <a href={LINES[through].href} target={here(LINES[through].href) ? undefined : "_blank"} rel="noreferrer">
                  {/* On a phone there is a cable next to it, so it may break before the name. */}
                  {LINES[through].says.split(/(?=@)|(?<=\/)(?=mithilesh)/).map((piece, i) => (
                    <Fragment key={piece}>
                      {i > 0 && <wbr />}
                      {piece}
                    </Fragment>
                  ))}
                </a>
                {here(LINES[through].href) && <Copy text={LINES[through].says} />}
              </>
            )}
          </p>
        </div>
      </div>
      {/* Without scripts nothing is drawn, so the words and the links have to be seen themselves. */}
      <noscript>
        <style>{`#contact{scroll-margin-top:0!important}#contact :is(canvas,p){display:none!important}#contact :is(div,h2,ul,a,b,span){position:static!important;width:auto!important;height:auto!important;clip-path:none!important;opacity:1!important;color:inherit!important}#contact>div>div{padding:6rem 1.5rem!important}#contact h2{font-size:3.5rem;font-weight:850;line-height:1.1}#contact li{padding-top:1rem}`}</style>
      </noscript>
    </section>
  );
}
