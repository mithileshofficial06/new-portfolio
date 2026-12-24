"use client";

import { type AnimationPlaybackControls, animate, useReducedMotion } from "motion/react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

import { setCalm } from "../calm";
import { useIntroReady, useOpenDoor } from "../intro-context";
import css from "./desk-hero.module.css";
import { Home } from "./home";
import { Photo } from "./photo";
import { Pieces } from "./pieces";
import { SceneType } from "./scene-type";
import { openingShot } from "./shot";

/**
 * empty:  the bare studio, while the pictures load
 * build:  the camera starts on my mug and draws back until it has me at the desk
 * desk:   everything is there, and there is one thing to do: click the computer
 * swing:  the camera travels round behind me
 * own:    you are in my seat, with the site on the monitor, until you click again
 * dive:   you go into the monitor
 * inside: the site. It opens on the same desk, and scrolls like any other page
 */
type Phase = "empty" | "build" | "desk" | "swing" | "own" | "dive" | "inside";

/** Seconds into the clip after which the monitor no longer moves. */
const MONITOR_STILL = 2.67;

/** Windows taller than the clip need a moment longer, see `follow`. */
const TALL_STILL = 2.9;

/** How far you lean in with the pointer on the monitor: a share of the whole dive. */
const LEAN = 0.014;

/** The size of the side view with the pointer on the computer, see .lean. */
const LEANT = 1.014;

const SETTLE = [0.16, 1, 0.3, 1] as const;

/** Where the glass of the monitor is, relative to the stage, in CSS pixels. */
type Box = {
  W: number;
  H: number;
  x: number;
  y: number;
  w: number;
  h: number;
  plateX: number;
  plateY: number;
  /** The width of the page: the stage without the scrollbar that is still to come. */
  page: number;
  /** Where I start on the page. An upright window shows that part on the monitor. */
  meY: number;
};

/**
 * Downloads the clip. It is kept whole in memory, so that it never has to wait
 * for the network halfway through the swing. Phones get the smaller one.
 */
async function download() {
  const small = window.matchMedia("(max-width: 900px)").matches;
  const response = await fetch(small ? "/desk/swing-small.mp4" : "/desk/swing.mp4", {
    priority: "low",
  });
  if (!response.ok) throw new Error("no clip");
  return URL.createObjectURL(await response.blob());
}

/** True once the clip is running, false if it cannot play or takes too long. */
function start(open: () => Promise<HTMLVideoElement>) {
  const tooLong = new Promise<boolean>((resolve) => {
    window.setTimeout(resolve, 4000, false);
  });
  const playing = open()
    .then((video) => video.play())
    .then(
      () => true,
      () => false,
    );
  return Promise.race([playing, tooLong]);
}

/** Calls back when the browser has really painted a frame of the clip. */
function onFirstFrame(video: HTMLVideoElement, callback: () => void) {
  if ("requestVideoFrameCallback" in video) {
    video.requestVideoFrameCallback(callback);
  } else {
    requestAnimationFrame(() => requestAnimationFrame(callback));
  }
}

/**
 * Resolves once the browser draws steadily. The first time it draws a kind of
 * thing it stops to prepare the graphics card, for up to a third of a second in
 * all, and that belongs on the empty studio and not in the middle of a flight.
 */
function calm() {
  return new Promise<void>((resolve) => {
    const began = performance.now();
    let last = began;
    let steady = -2; // the first two frames say nothing yet
    const look = () => {
      const now = performance.now();
      steady = now - last < 30 ? steady + 1 : Math.min(steady, 0);
      last = now;
      if (steady > 5 || now - began > 1200) resolve();
      else requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
}

/** The width a scrollbar takes from the page: 0 on phones and on most Macs. */
function scrollbarWidth() {
  const probe = document.createElement("div");
  probe.style.cssText = "position:absolute;visibility:hidden;width:50px;height:50px;overflow:scroll";
  document.body.append(probe);
  const width = probe.offsetWidth - probe.clientWidth;
  probe.remove();
  return width;
}

export function DeskHero() {
  const inside = useIntroReady();
  const openDoor = useOpenDoor();
  const reduceMotion = useReducedMotion();

  const [step, setStep] = useState<Exclude<Phase, "inside">>("empty");
  const phase: Phase = inside ? "inside" : step;
  const [clipState, setClipState] = useState<"idle" | "playing" | "done">("idle");
  const [gone, setGone] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [over, setOver] = useState(false);

  const stage = useRef<HTMLDivElement>(null);
  const own = useRef<HTMLDivElement>(null);
  const seat = useRef<HTMLDivElement>(null);
  const glass = useRef<HTMLDivElement>(null);
  const screen = useRef<HTMLButtonElement>(null);
  const aperture = useRef<HTMLDivElement>(null);
  const home = useRef<HTMLDivElement>(null);
  const picture = useRef<HTMLDivElement>(null);
  const cue = useRef<HTMLAnchorElement>(null);
  const lean = useRef<HTMLDivElement>(null);
  const sign = useRef<HTMLSpanElement>(null);
  const clip = useRef<HTMLVideoElement>(null);
  const camera = useRef<HTMLDivElement>(null);
  const file = useRef<Promise<string>>(null);
  const rehearsal = useRef<(Animation | undefined)[]>([]);
  const busy = useRef(false);
  const byKeyboard = useRef(false);

  /** How deep in the monitor you are, from 0 to 1, and what is changing that. */
  const depth = useRef(0);
  const moving = useRef<AnimationPlaybackControls>(null);
  const rest = useRef<Box>(null);

  /** Puts the clip into the page, once it is there. */
  const openClip = useCallback(async () => {
    const video = clip.current;
    if (!video) throw new Error("no video");
    file.current ??= download();
    const url = await file.current;
    if (!video.src) video.src = url;
    return video;
  }, []);

  /**
   * Puts the site on the monitor (p = 0), at full size (p = 1), or anywhere on
   * the way. There is only one page: it shrinks into the glass rather than
   * being copied there, so when the dive ends nothing has to be swapped. Every
   * value is linear in p, which keeps the page and the monitor locked together.
   */
  const place = useCallback((p: number, box: Box) => {
    const { W, H, x, y, w, h, plateX, plateY, page, meY } = box;
    if (!own.current || !seat.current || !aperture.current || !home.current) return;

    // The monitor grows until its glass is just larger than the stage.
    const end = Math.max(W / w, H / h) * 1.01;
    const zoom = 1 + (end - 1) * p;
    const dx = (W / 2 - end * (x + w / 2)) * p;
    const dy = (H / 2 - end * (y + h / 2)) * p;
    const seen = `translate(${dx + (zoom - 1) * plateX}px, ${
      dy + (zoom - 1) * plateY
    }px) scale(${zoom})`;
    own.current.style.transform = seen;
    seat.current.style.transform = seen;

    const left = zoom * x + dx;
    const top = zoom * y + dy;
    aperture.current.style.clipPath = `inset(${top}px ${W - left - zoom * w}px ${
      H - top - zoom * h
    }px ${left}px)`;

    // Wide windows match the glass closely. What does not fit is cut off on the
    // left, where there is only wall: my name reaches almost to the right edge.
    // An upright phone does not match at all, so there the monitor shows the part
    // of the page with me and the computer.
    const small = Math.max(w / page, h / H);
    const fromX = (page - w / small) * 0.9;
    const fromY = W < H ? Math.min(meY, H - h / small) : (H - h / small) * 0.35;
    home.current.style.transform = `translate(${(x - small * fromX) * (1 - p)}px, ${
      (y - small * fromY) * (1 - p)
    }px) scale(${small + (1 - small) * p})`;
  }, []);

  /** Measures the monitor where it is at rest, and puts the site on it. */
  const settle = useCallback(() => {
    if (!stage.current || !own.current || !glass.current || !home.current || !picture.current) return;
    own.current.style.transform = "none";
    const s = stage.current.getBoundingClientRect();
    const g = glass.current.getBoundingClientRect();
    const o = own.current.getBoundingClientRect();
    rest.current = {
      W: s.width,
      H: s.height,
      x: g.left - s.left,
      y: g.top - s.top,
      w: g.width,
      h: g.height,
      plateX: o.left - s.left,
      plateY: o.top - s.top,
      page: home.current.offsetWidth,
      meY: picture.current.offsetTop + 0.05 * picture.current.offsetHeight,
    };
    place(depth.current, rest.current);
  }, [place]);

  const goTo = useCallback(
    (to: number, seconds: number, ease: readonly [number, number, number, number], done?: () => void) => {
      moving.current?.stop();
      moving.current = animate(depth.current, to, {
        duration: seconds,
        ease: [...ease],
        onUpdate: (p) => {
          depth.current = p;
          if (rest.current) place(p, rest.current);
        },
        onComplete: done,
      });
    },
    [place],
  );

  /**
   * The clip starts where the photo stands, with me in the middle of the window,
   * and has to end where the own view stands, with the monitor in the middle.
   *
   * On windows taller than the clip its top edge would also cut through my head
   * as the camera passes. So there the picture pushes in until it fills the
   * window, and settles back in time. Returns the move, and the second of the
   * clip at which the monitor is still.
   */
  const follow = useCallback((): [Animation | null, number] => {
    const plate = camera.current;
    const s = stage.current;
    const o = own.current;
    if (!plate || !s || !o) return [null, MONITOR_STILL];
    rehearsal.current.forEach((move) => move?.cancel());
    const { width: W, height: H, left: stageX, top: stageY } = s.getBoundingClientRect();
    const from = plate.getBoundingClientRect();
    const to = o.getBoundingClientRect();
    // Browsers draw pictures on whole screen pixels, and round each on its own.
    const drawn = (at: number) => Math.round(at * devicePixelRatio) / devicePixelRatio;
    const { width: w, height: h } = from;
    const u = w / 2496;
    const left = from.left - stageX;
    const top = from.top - stageY;
    // Photo pixel 0 is 384 into the clip and 192 into the own view.
    const toX = drawn(to.left) + 192 * u - (drawn(from.left) + 384 * u);
    const toY = drawn(to.top) - drawn(from.top);

    if (top < 1) {
      const move = plate.animate(
        [{ transform: "none" }, { transform: `translate(${toX}px, ${toY}px)` }],
        { duration: 1300, easing: "cubic-bezier(0.45, 0, 0.35, 1)", fill: "forwards" },
      );
      return [move, MONITOR_STILL];
    }

    const fill = H / (0.95 * h); // its first 4% fades into the wall
    const framed = (photoX: number) => {
      const x = W / 2 - left - fill * (photoX + 384) * u;
      const covered = Math.min(-left, Math.max(W - left - fill * w, x));
      return `translate(${covered}px, ${-top - 0.045 * fill * h}px) scale(${fill})`;
    };
    const move = plate.animate(
      [
        { transform: "none", easing: "cubic-bezier(0.45, 0, 0.5, 1)" },
        { transform: framed(845), offset: 1.45 / TALL_STILL, easing: "linear" },
        { transform: framed(960), offset: 2.2 / TALL_STILL, easing: "cubic-bezier(0.4, 0, 0.2, 1)" },
        { transform: `translate(${toX}px, ${toY}px) scale(1)` },
      ],
      { duration: TALL_STILL * 1000, fill: "forwards" },
    );
    return [move, TALL_STILL];
  }, []);

  /**
   * With the pointer on the computer the picture leans in a little. The clip
   * takes over at that size, and settles back the way the picture does.
   */
  const leanBack = useCallback((size: number) => {
    return clip.current?.animate([{ transform: `scale(${size})` }, { transform: "none" }], {
      duration: 900,
      easing: `cubic-bezier(${SETTLE})`,
    });
  }, []);

  /** The first click: round to my seat, and no further. */
  const sit = useCallback(
    async (event: React.MouseEvent) => {
      if (busy.current || phase !== "desk") return;
      busy.current = true;
      byKeyboard.current = event.detail === 0;

      const video = clip.current;
      const arrive = () => {
        busy.current = false;
        setGone(true);
        setStep("own");
      };
      // Without the clip the two photos simply change places.
      const cut = () => {
        video?.pause();
        setClipState("done");
        openDoor("ready");
        arrive();
      };

      if (reduceMotion || !video) return cut();

      setWaiting(video.readyState < HTMLMediaElement.HAVE_FUTURE_DATA);
      const running = await start(openClip);
      setWaiting(false);
      if (!running) return cut();

      setStep("swing");
      onFirstFrame(video, () => setClipState("playing"));
      const [, still] = follow();
      // For whoever clicked before the site was ready: the clip plays on by itself
      // while the browser prepares it, and nothing is left to do at the landing.
      window.setTimeout(openDoor, 500, "ready");

      const started = performance.now();
      const watch = () => {
        const passed = performance.now() - started;
        if (passed > 420) setGone(true);
        if (video.currentTime >= still || video.ended) arrive();
        else if (passed > 9000) cut();
        else requestAnimationFrame(watch);
      };
      requestAnimationFrame(watch);
    },
    [follow, openClip, openDoor, phase, reduceMotion],
  );

  /** The second click: into the monitor. When it lands, the page on the glass is simply the page. */
  const enter = useCallback(
    (event: React.MouseEvent) => {
      if (busy.current || phase !== "own") return;
      busy.current = true;
      byKeyboard.current = event.detail === 0;

      const land = () => {
        home.current?.style.removeProperty("transform");
        aperture.current?.style.removeProperty("clip-path");
        openDoor("open");
      };
      const dive = () => {
        if (reduceMotion || !rest.current) return land();
        setStep("dive");
        goTo(1, 1.2, [0.66, 0, 0.16, 1], land);
      };
      // The hands may still be settling, in the clip's last half second.
      const video = clip.current;
      if (clipState === "playing" && video && !video.ended) {
        video.addEventListener("ended", dive, { once: true });
      } else {
        dive();
      }
    },
    [clipState, goTo, openDoor, phase, reduceMotion],
  );

  // The shot starts once all the pictures are ready to be drawn. The clip downloads
  // after them, so that nothing holds up the opening. Visitors who save data only
  // load it when they click.
  useEffect(() => {
    const node = stage.current;
    if (!node || inside) return;
    node.style.setProperty("--bar", `${scrollbarWidth()}px`);

    let current = true;
    const pictures = [...node.querySelectorAll<HTMLImageElement>("[data-opening] img")];
    const ready = Promise.all([
      document.fonts.ready,
      ...pictures.map((picture) => picture.decode().catch(() => {})),
    ]);
    const patience = new Promise((resolve) => window.setTimeout(resolve, 8000));
    Promise.race([ready, patience]).then(calm).then(() => {
      if (!current) return;
      setStep(reduceMotion ? "desk" : "build");
      const { connection } = navigator as { connection?: { saveData?: boolean } };
      if (reduceMotion || connection?.saveData) return;
      file.current = download();
      file.current.catch(() => {}); // the click finds out, and does without
    });
    return () => {
      current = false;
    };
  }, [inside, reduceMotion]);

  // The opening shot. Should the window change meanwhile, everything is simply in its place.
  useLayoutEffect(() => {
    if (phase !== "build" || !lean.current || !camera.current) return;
    const moves = openingShot(lean.current, camera.current);
    const stop = () => moves.forEach((move) => move.cancel());
    window.addEventListener("resize", stop);
    return () => {
      window.removeEventListener("resize", stop);
      stop();
    };
  }, [phase]);

  // What holds up the browser for a moment waits until the sign has come up:
  // opening the video, making its moves once (too faintly to be seen, so that it
  // has been drawn at every size), and preparing the rest of the site.
  useEffect(() => {
    if (phase !== "desk") return;
    const timers = [
      window.setTimeout(() => {
        if (file.current) openClip().catch(() => {});
        openDoor("ready");
      }, 400),
      window.setTimeout(() => {
        const [move] = follow();
        if (!move) return;
        rehearsal.current = [move, leanBack(LEANT)];
        move.currentTime = 1200;
        move.playbackRate = 3;
        move.onfinish = () => move.cancel();
      }, 900),
    ];
    return () => timers.forEach(window.clearTimeout);
  }, [follow, leanBack, openClip, openDoor, phase]);

  // Whenever everything has come to rest there is time for what the site needs later.
  useEffect(() => {
    const settled = { desk: 2000, own: 1500, inside: 700 }[phase as string];
    if (!settled) return;
    const timer = window.setTimeout(setCalm, settled, true);
    return () => {
      window.clearTimeout(timer);
      setCalm(false);
    };
  }, [phase]);

  useEffect(() => {
    if (!inside) return;
    file.current?.then(URL.revokeObjectURL, () => {});
  }, [inside]);

  // Whoever skips the intro has not gone through the monitor, so the page is still as small as its glass.
  useLayoutEffect(() => {
    if (!inside) return;
    moving.current?.stop();
    home.current?.style.removeProperty("transform");
    aperture.current?.style.removeProperty("clip-path");
  }, [inside]);

  // There is nothing to scroll here yet. Whoever tries is shown the way in.
  useEffect(() => {
    if (phase !== "desk" && phase !== "own") return;
    let last = 0;
    const nudge = () => {
      const now = performance.now();
      if (now - last < 900 || reduceMotion) return;
      last = now;
      sign.current?.animate(
        [
          { transform: "none" },
          { transform: "translateY(-0.9em)", offset: 0.25 },
          { transform: "none", offset: 0.5 },
          { transform: "translateY(-0.35em)", offset: 0.7 },
          { transform: "none" },
        ],
        { duration: 700, easing: "ease-out" },
      );
    };
    const onKey = (event: KeyboardEvent) => {
      if (["ArrowDown", "PageDown", "End"].includes(event.key)) nudge();
    };
    window.addEventListener("wheel", nudge, { passive: true });
    window.addEventListener("touchmove", nudge, { passive: true });
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("wheel", nudge);
      window.removeEventListener("touchmove", nudge);
      window.removeEventListener("keydown", onKey);
    };
  }, [phase, reduceMotion]);

  useLayoutEffect(() => {
    if (phase !== "swing" || !lean.current) return;
    const size = new DOMMatrix(getComputedStyle(lean.current).transform).a;
    if (size !== 1) leanBack(size);
  }, [leanBack, phase]);

  // The page waits on the glass from the start, and stays there if the window
  // changes. (The observer also calls once right away.)
  const onGlass = phase === "desk" || phase === "swing" || phase === "own";
  useEffect(() => {
    if (!onGlass || !stage.current) return;
    const observer = new ResizeObserver(settle);
    observer.observe(stage.current);
    return () => observer.disconnect();
  }, [onGlass, settle]);

  // Whoever came by keyboard finds the next thing to press under their fingers.
  useEffect(() => {
    if (!byKeyboard.current) return;
    if (phase === "own") screen.current?.focus();
    if (phase === "inside") cue.current?.focus();
  }, [phase]);

  const point = (on: boolean) => (event: React.PointerEvent) => {
    if (event.pointerType !== "mouse") return;
    if (phase === "own" && !reduceMotion) goTo(on ? LEAN : 0, 0.9, SETTLE);
    else setOver(on);
  };

  return (
    <section id="top" className={css.top} data-phase={phase}>
      <div
        ref={stage}
        className={css.stage}
        data-phase={phase}
        data-clip={clipState}
        data-gone={gone}
        data-over={over}
      >
        {phase !== "inside" && (
          <div className={css.room}>
            <div ref={own} className={`${css.plate} ${css.own}`}>
              <Photo view="own" alt="" />
              <div ref={glass} className={css.glass} />
            </div>

            <div ref={camera} className={`${css.plate} ${css.side} ${css.clip}`}>
              <video
                ref={clip}
                muted
                playsInline
                preload="auto"
                disablePictureInPicture
                width={2496}
                height={1080}
                aria-hidden
                tabIndex={-1}
                onEnded={() => setClipState("done")}
              />
            </div>

            <div className={css.scene} data-opening inert={phase !== "build" && phase !== "desk"}>
              <div ref={lean} className={css.lean}>
                <Pieces onWhole={() => setStep((now) => (now === "build" ? "desk" : now))} />
                <SceneType live={phase === "desk"} />
                <button
                  type="button"
                  className={css.computer}
                  onClick={sit}
                  onPointerEnter={point(true)}
                  onPointerLeave={point(false)}
                >
                  <span className={css.hint}>
                    <span ref={phase === "own" ? undefined : sign} className={css.label}>
                      {waiting ? (
                        "One second"
                      ) : (
                        <>
                          <Verb /> the computer
                        </>
                      )}
                    </span>
                  </span>
                  <span className="sr-only"> to take my seat in front of it</span>
                </button>
              </div>
            </div>

            <div ref={seat} className={`${css.plate} ${css.seat}`} inert={phase !== "own"}>
              <button
                ref={screen}
                type="button"
                className={css.screen}
                onClick={enter}
                onPointerEnter={point(true)}
                onPointerLeave={point(false)}
              >
                <span className={`${css.hint} ${css.again}`}>
                  <span ref={phase === "own" ? sign : undefined} className={css.label}>
                    <Verb /> again to enter
                  </span>
                </span>
              </button>
            </div>
          </div>
        )}

        <div ref={aperture} className={css.aperture} inert={phase !== "inside"}>
          <div ref={home} className={css.home}>
            <Home picture={picture} cue={cue} live={phase === "inside"} />
          </div>
        </div>

        {/* A plain link, so that it works before the scripts are there. Entry does the rest. */}
        {phase !== "inside" && (
          <a href="#about" className={css.skip}>
            Skip intro
          </a>
        )}
      </div>
    </section>
  );
}

/** Mice click, fingers tap. */
function Verb() {
  return (
    <>
      <span className={css.mouse}>Click</span>
      <span className={css.touch}>Tap</span>
    </>
  );
}
