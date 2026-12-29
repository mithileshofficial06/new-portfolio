// Puts the film on the page: follows the scroll, draws while the section can be seen, and shows the words at their time.
import { clamp, mix } from "./math.js";
import { openReel } from "./reel.js";
import { makePainter } from "./paint.js";
import { END, PACE, UPRIGHT, WORDS, ends, frame, upright, way, when } from "./film.js";

/** Another picture than the right one may be shown if it is so close to it. If not, the light film stands in. */
const NEAR = 6;

/** So many seconds the light film takes to go over into the sharp one. */
const CLEAR = 0.25;

/** At these moments the flag on the marble says that one can turn it. */
const FLAG = [12.95, 14.25];

/**
 * track: the tall element that is scrolled through. stage: the part of it that stays on the screen, with [data-picture], [data-words], [data-grip] and [data-flag] in it.
 * The styles of the stage say how high the menu is that lies over it, --nav, and with their background the colour of the page.
 * from: where the films are, in the folders wide/ and tall/. pause: waits for a calm moment between two pieces of work, and may end the start with an error.
 * lost: is called when the film has to start again: the browser took the graphics card away, the window was turned, or something broke (then it gets an error).
 * ran: is told when the film begins to run by itself and when it stops. behind: is told when the visitor is further than the
 * film, because they jumped or the line is slow, and when it is there again. end: the last moment of the film, for a shorter one.
 * Returns stop(), run(on) to let it run by itself, and sound(on). The sound has to be turned on in a click the first time.
 */
export async function start(options) {
  const undo = [];
  const stop = () => {
    while (undo.length) undo.pop()();
  };
  try {
    return await run(options, undo, stop);
  } catch (e) {
    stop();
    throw e;
  }
}

async function run(
  {
    track,
    stage,
    from,
    pause = () => new Promise((r) => setTimeout(r)),
    lost = () => {},
    ran = () => {},
    behind = () => {},
    end = END,
  },
  undo,
  stop,
) {
  if (!("VideoDecoder" in window)) throw new Error("this browser has no VideoDecoder");
  // a canvas of its own each time, because one that was given back cannot be used again
  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  stage.querySelector("[data-picture]").append(canvas);
  undo.push(() => canvas.remove());
  const gl = canvas.getContext("webgl2", {
    antialias: false,
    alpha: false,
    depth: false,
    stencil: false,
    powerPreference: "high-performance",
  });
  if (!gl) throw new Error("no WebGL2");
  const again = (why) => {
    stop();
    lost(why);
  };
  const gone = () => again();
  canvas.addEventListener("webglcontextlost", gone);
  undo.push(() => {
    canvas.removeEventListener("webglcontextlost", gone);
    gl.getExtension("WEBGL_lose_context")?.loseContext();
  });

  const closing = new AbortController();
  undo.push(() => closing.abort());

  const words = [...stage.querySelectorAll("[data-words]")],
    phone = matchMedia("(pointer: coarse)").matches;
  let W = 0,
    H = 0,
    nav = 0;
  measure();
  const tall = W / H < UPRIGHT;

  // The film is large, and most lines are slower than somebody who scrolls. So a light one with the same pictures comes
  // first, a tenth of its size, and is shown wherever the sharp one has not arrived. Without it, it works, too.
  const both = {
      gl,
      room: phone ? 14 : 22,
      able: phone ? 200 : 330,
      place: scrolled(),
      signal: closing.signal,
    },
    folder = `${from}${tall ? "tall" : "wide"}/`,
    noDraft = () => {
      draft?.close();
      draft = null;
      go();
    };
  let draft = null,
    go;
  const drafted = new Promise((resolve) => (go = resolve));
  undo.push(() => draft?.close());
  draft = await openReel({ ...both, from: `${folder}draft/`, broken: noDraft }).catch(() => null);
  if (draft) draft.all.then(go);
  else go();
  const reel = await openReel({
    ...both,
    from: folder,
    broken: (why) => draft || again(why), // the light film goes on alone
    after: drafted,
  });
  undo.push(() => reel.close());
  await pause();
  const { film } = reel,
    { width: w, height: h, count } = film,
    paper = getComputedStyle(stage)
      .backgroundColor.match(/[\d.]+/g)
      .slice(0, 3)
      .map((x) => x / 255);
  const paint = await makePainter(gl, film, { paper, light: phone }, pause);
  await pause();
  rehearse(paper);

  /**
   * The first time a browser draws letters as large as a name in the middle of the film, it stops for a tenth of a second.
   * So it draws them once in this calm moment, as good as invisible.
   */
  function rehearse(colour) {
    const large = stage.querySelector("[data-banner] p span span");
    if (!large) return;
    const { fontFamily, fontSize, fontWeight, fontStretch, letterSpacing } = getComputedStyle(large),
      once = document.createElement("div");
    once.textContent = large.textContent;
    once.setAttribute("aria-hidden", "true");
    Object.assign(once.style, { fontFamily, fontSize, fontWeight, fontStretch, letterSpacing });
    Object.assign(once.style, { position: "fixed", top: "0", left: "0", zIndex: "99", lineHeight: "1" });
    Object.assign(once.style, { pointerEvents: "none", willChange: "transform" });
    once.style.color = `rgb(${colour.map((x) => Math.round(x * 255)).join(" ")} / 0.02)`;
    document.body.append(once);
    const away = () => once.remove();
    undo.push(away);
    setTimeout(away, 500);
  }

  // ---------------------------------------------------------------- the page
  function measure() {
    W = stage.clientWidth || innerWidth;
    H = stage.clientHeight || innerHeight;
    nav = parseFloat(getComputedStyle(stage).getPropertyValue("--nav")) || 0;
  }
  let size = 0, // how large an upright picture is
    drawn = "", // what the last picture showed
    dense = 1; // how fine the picture is, compared to the best for this screen
  /** The canvas has the points of the screen, but not many more than the picture has. */
  function fit() {
    size = tall ? upright({ w, h, W, H, ends: ends(stage) }) : 0;
    const wide = frame({ w, h, W, H, nav, T: 0, size })[2],
      d = Math.min(devicePixelRatio || 1, (1.35 * wide) / W) * dense;
    canvas.width = Math.round(W * d);
    canvas.height = Math.round(H * d);
    drawn = "";
  }
  // The picture gets coarser when the machine cannot keep up. Where that does not help, it is something else that holds
  // the page back, for example a phone that saves its battery, and the picture becomes as fine again as it was.
  let mean = 16,
    counted = -60,
    slower = 0, // how long a picture took before the last change
    settled = false;
  function keepUp(ms) {
    if (ms > 150 || settled) return;
    mean += (ms - mean) * 0.06;
    if (++counted < 45) return;
    if (slower && mean > slower * 0.9) {
      settled = true;
      dense /= 0.82;
      return fit();
    }
    slower = 0;
    if (mean < 24) return;
    if (dense > 0.65) {
      slower = mean;
      dense *= 0.82;
      fit();
    } else settled = true;
    counted = 0;
    mean = 18;
  }

  /** What part of the picture is on the screen. */
  const seen = () => frame({ w, h, W, H, nav, T: soft / PACE, size });

  /** The picture the scroll is at. */
  function scrolled() {
    const r = track.getBoundingClientRect();
    return when(clamp(-r.top / Math.max(1, r.height - H)) * way(end)) * PACE;
  }

  let s = 0, // which picture the scroll is at, and which one is shown
    soft = 0,
    pace = 0,
    calm = 0, // how long the scroll has been still
    last = 0,
    going = false,
    shown = -2;
  function step(dt) {
    const now = Math.min(clock >= 0 ? when(clock) * PACE : scrolled(), count - 1);
    calm = Math.abs(now - s) < 0.01 ? calm + dt : 0;
    s = now;
    // At rest there is always a rendered picture, never one from in between.
    const goal = calm > 0.12 ? Math.min(Math.round(s / film.every) * film.every, count - 1) : s;
    const pull = held ? 30 : 20,
      x = pull * dt,
      e = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x),
      d = soft - goal,
      t = (pace + pull * d) * dt;
    pace = (pace - pull * t) * e;
    soft = clamp(goal + (d + t) * e, 0, count - 1);
    if (Math.abs(soft - goal) < 0.004 && Math.abs(pace) < 0.05) {
      soft = goal;
      pace = 0;
    }
  }

  /** Whoever comes in at another place than they left finds the picture there already. */
  function catchUp() {
    s = Math.min(scrolled(), count - 1);
    if (Math.abs(s - soft) > 80) {
      soft = s;
      pace = 0;
    }
  }

  let lag = 0, // how many pictures away the shown one is from the right one
    late = 0, // and for how long it has been too many
    left = false; // whether the page has been told so
  function tell(dt) {
    late = lag > 160 ? late + dt : 0;
    // Where no file has arrived yet, for either film, waiting brings nothing: the still takes over at once, and the
    // picture does not stand still under a scrolling hand.
    const none = lag >= 8 && !reel.has(soft) && !draft?.has(soft);
    if (left ? lag < 8 : none || late > 0.2) behind((left = !left));
  }

  /**
   * Which pictures show a moment, and how much of the second one. Where little moves, one goes over into the other; where
   * much moves that would show things twice, so there it is a quick change.
   */
  function show(at) {
    const a = Math.min(Math.floor(at + 1e-4), count - 1),
      moves = film.moves[Math.min(Math.floor(a / film.every), film.moves.length - 1)],
      part = clamp((at - a - 0.5) * Math.max(1, moves / 1.6) + 0.5);
    if (part <= 0.02) return [a, a, 0];
    if (part >= 0.98) return [a + 1, a + 1, 0];
    return [a, a + 1, part];
  }

  /** What a film has for this moment. */
  function look(from) {
    const [a, b, part] = show(soft);
    if (from.picture(a) && from.picture(b))
      return { one: from.picture(a), two: part ? from.picture(b) : null, part, off: 0, name: a + part.toFixed(3) };
    // not unpacked yet: the closest one there is
    const i = from.nearest(soft);
    return i < 0 ? null : { one: from.picture(i), two: null, part: 0, off: Math.abs(i - soft), name: `${i}` };
  }

  let clear = 1; // 0: the light film is shown, 1: the sharp one
  function choose(dt) {
    const sharp = look(reel);
    if (!draft) return sharp;
    const light = !sharp || sharp.off > (clear < 1 ? 1 : NEAR) || clear < 1 ? look(draft) : null;
    if (light && (!sharp || (sharp.off > (clear < 1 ? 1 : NEAR) && light.off < sharp.off))) {
      clear = 0;
      return { ...light, name: `light ${light.name}` };
    }
    if (clear < 1) clear = Math.min(1, clear + dt / CLEAR);
    if (clear === 1 || !light || light.off > NEAR) return sharp;
    return { ...sharp, one: light.one, two: sharp.one, part: clear, name: `${sharp.name} ${clear}` };
  }

  let set = null; // only for tests: a moment that stays as it is
  function draw(dt = 1) {
    if (set !== null) soft = set;
    const box = track.getBoundingClientRect(),
      now = choose(dt);
    if (!now) return false;
    lag = now.off;
    const enter = clamp(box.top / (H * 0.4)),
      leave = clamp((H - box.bottom) / (H * 0.4)),
      key = [now.name, enter, leave, canvas.width, canvas.height, seen()[0].toFixed(2)].join();
    if (key === drawn) return true;
    drawn = key;
    paint({
      one: now.one,
      two: now.two,
      part: now.part,
      view: seen(),
      fade: [enter, leave],
    });
    return true;
  }

  function overlay() {
    const T = soft / PACE,
      i = WORDS.findIndex(([a, b]) => T >= a && T < b);
    if (i === shown) return;
    shown = i;
    words.forEach((e, k) => (e.dataset.on = String(k === i)));
  }

  // ---------------------------------------------------------------- by itself, and by hand
  function scrollTo(T) {
    const r = track.getBoundingClientRect();
    window.scrollTo({
      top: window.scrollY + r.top + clamp(way(T) / way(end)) * (r.height - H),
      behavior: "instant",
    });
  }

  let clock = -1; // how far the film is, in seconds, while it runs by itself, or -1
  function run(on) {
    if (on === clock >= 0) return;
    const T = scrolled() / PACE;
    clock = on ? way(T > end - 0.4 ? 0 : T) : -1;
    ran(on);
  }
  /** Whoever scrolls takes over. */
  const takeOver = (e) => {
    if (clock < 0 || e.target?.closest?.("button")) return;
    if (e.type !== "keydown" || /^(Arrow|Page|Home|End|Tab| )/.test(e.key)) run(false);
  };
  const HANDS = ["wheel", "touchstart", "pointerdown", "keydown"];
  HANDS.forEach((name) => addEventListener(name, takeOver, { passive: true, capture: true }));

  const grip = stage.querySelector("[data-grip]"),
    flag = stage.querySelector("[data-flag]"),
    { first, every, rows } = film.crank;
  let held = null, // a hand on the crank: its angle and that of the marble
    turned = false;
  /** The crank on the picture: its middle, its two directions and the angle of the marble. */
  const crank = () => {
    const x = clamp((soft - first) / every, 0, rows.length - 1.001),
      i = Math.floor(x);
    return rows[i].map((v, k) => mix(v, rows[i + 1][k], x - i));
  };
  const angle = (e) => {
    const r = stage.getBoundingClientRect(),
      [left, top, wide, high] = seen(),
      [cx, cy, ax, ay, bx, by] = crank(),
      x = left + ((e.clientX - r.left) / W) * wide - cx,
      y = top + ((e.clientY - r.top) / H) * high - cy,
      d = ax * by - ay * bx;
    return Math.atan2((ax * y - ay * x) / d, (x * by - y * bx) / d);
  };
  const take = (e) => {
    if (e.button) return;
    e.preventDefault();
    run(false);
    grip.setPointerCapture(e.pointerId);
    held = { last: angle(e), at: crank()[6] };
    turned = true;
    grip.dataset.held = "true";
  };
  const turnIt = (e) => {
    if (!held) return;
    const now = angle(e),
      d = now - held.last;
    held.last = now;
    held.at = clamp(held.at + Math.atan2(Math.sin(d), Math.cos(d)), rows.at(-1)[6], rows[0][6]);
    let i = 0;
    while (i < rows.length - 2 && rows[i + 1][6] > held.at) i++;
    const k = clamp((rows[i][6] - held.at) / Math.max(1e-6, rows[i][6] - rows[i + 1][6]));
    scrollTo((first + (i + k) * every) / PACE);
  };
  const leave = () => {
    held = null;
    grip.dataset.held = "false";
  };
  /** The place where one can take hold, and the flag, go with the marble. */
  function handle() {
    if (!grip) return;
    const on = soft >= first && soft <= first + every * (rows.length - 1);
    if (on) {
      const [cx, cy, ax, ay, bx, by, a] = crank(),
        [left, top, wide, high] = seen(),
        x = ((cx + Math.cos(a) * ax + Math.sin(a) * bx - left) / wide) * W,
        y = ((cy + Math.cos(a) * ay + Math.sin(a) * by - top) / high) * H;
      grip.style.transform = flag.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
    }
    grip.dataset.on = String(on);
    const T = soft / PACE;
    flag.dataset.on = String(on && !turned && clock < 0 && T > FLAG[0] && T < FLAG[1]);
  }

  function tick(now) {
    if (!going) return;
    requestAnimationFrame(tick);
    const dt = clamp((now - last) / 1000, 0.001, 0.05),
      before = soft;
    keepUp(now - last);
    last = now;
    if (clock >= 0) {
      clock = Math.min(clock + dt, way(end));
      scrollTo(when(clock));
      if (clock >= way(end)) run(false);
    }
    step(dt);
    const speed = (soft - before) / dt;
    reel.at(soft, speed);
    if (draft && (clear < 1 || lag > NEAR || !reel.near(soft))) draft.at(soft, speed);
    sound?.at(soft / PACE, dt);
    draw(dt);
    tell(dt);
    overlay();
    handle();
  }

  fit();
  catchUp();
  soft = Math.round(s / film.every) * film.every;
  reel.at(soft, 0);
  draft?.at(soft, 0);
  for (let since = performance.now(); !draw();) {
    // On a slow line the first file takes a while. That is no reason to give up: the stills stand in.
    if (document.hidden || !(reel.state().files || draft?.state().files)) since = performance.now();
    if (performance.now() - since > 40000) throw new Error("no picture came");
    await pause();
    reel.at(soft, 0);
    draft?.at(soft, 0);
  }
  gl.flush();

  grip?.addEventListener("pointerdown", take);
  grip?.addEventListener("pointermove", turnIt);
  grip?.addEventListener("lostpointercapture", leave);
  const sized = new ResizeObserver(() => {
    if (!stage.clientWidth || (stage.clientWidth === W && stage.clientHeight === H)) return;
    measure();
    if (W / H < UPRIGHT !== tall) return again();
    fit();
    draw();
  });
  sized.observe(stage);
  const near = new IntersectionObserver(
    (all) => {
      const e = all[all.length - 1],
        on = e.isIntersecting && e.intersectionRatio > 0.0002;
      if (on && !going) {
        going = true;
        catchUp();
        last = performance.now();
        requestAnimationFrame(tick);
      } else if (!on && going) {
        going = false;
        run(false);
        sound?.at(-1, 0);
      }
    },
    { rootMargin: "1%", threshold: [0, 0.0005] },
  ); // a section that is folded up touches the window too, but shows nothing of itself
  near.observe(track);
  undo.push(() => {
    going = false;
    near.disconnect();
    sized.disconnect();
    HANDS.forEach((name) => removeEventListener(name, takeOver, { capture: true }));
    grip?.removeEventListener("pointerdown", take);
    grip?.removeEventListener("pointermove", turnIt);
    grip?.removeEventListener("lostpointercapture", leave);
  });

  // ---------------------------------------------------------------- the sounds
  let audio = null,
    sound = null,
    loud = false;
  async function turn(on) {
    loud = on;
    if (on && !audio) {
      audio = new AudioContext(); // here already, because it may only start in a click
      const coming = Promise.all([import("./sound.js"), fetch(`${from}score.json`).then((r) => r.json())]);
      const [{ makeSound }, score] = await coming;
      if (closing.signal.aborted) return;
      sound = makeSound(audio, score);
    }
    if (on) audio.resume();
    sound?.turn(loud);
  }
  const hidden = () => audio && (document.hidden ? audio.suspend() : audio.resume());
  document.addEventListener("visibilitychange", hidden);
  undo.push(() => {
    document.removeEventListener("visibilitychange", hidden);
    audio?.close();
  });

  // Once all of the sharp film is here, the light one is of no more use.
  reel.all.then(() => {
    const away = () => {
      if (closing.signal.aborted || !draft) return;
      if (clear < 1 || !reel.near(soft)) return setTimeout(away, 1000);
      draft.close();
      draft = null;
    };
    away();
  });

  const test = {
    reel,
    gl,
    canvas,
    tall,
    get dense() {
      return dense;
    },
    get held() {
      return held;
    },
    view: seen,
    where: (T) => clamp(way(T) / way(end)),
    get soft() {
      return soft;
    },
    get pace() {
      return pace;
    },
    get at() {
      return s;
    },
    /** The picture that is shown. */
    get now() {
      return parseInt(drawn);
    },
    /** For test pictures: this place in the film. Without one, the scroll goes on. */
    hold(at) {
      set = at ?? null;
    },
  };
  return { stop, run, sound: turn, test };
}
