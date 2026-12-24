// Puts the pieces together: loads, listens, and draws while the section can be seen.
import { clamp, follow } from "./math.js";
import { unpack, picture } from "./gl.js";
import { motionTable, peopleMeshes } from "./people.js";
import { makeCrowd } from "./crowd.js";
import { makeShapes } from "./shapes.js";
import { LEVELS, levelFor, makeRenderer } from "./render.js";
import { WORDS, actAt, filmAt, ground, makeFilm, project, shareAt, wantAt } from "./film.js";

/** The line around all these points of the floor. */
function outline(points) {
  const turn = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]),
    all = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (list) => {
    const h = [];
    for (const p of list) {
      while (h.length > 1 && turn(h[h.length - 2], h[h.length - 1], p) <= 0) h.pop();
      h.push(p);
    }
    h.pop();
    return h;
  };
  return [...half(all), ...half(all.reverse())];
}

/**
 * track: the tall element that is scrolled through. stage: the part of it that stays on the screen, with [data-picture], [data-words], [data-tag] in it.
 * --nav, a length in the styles of the stage: how high the menu is that lies over it.
 * from: where the files are. font: the name of the letters the crowd forms, ready to use in CSS. pause: waits for a calm moment between two pieces of work, and may end the start with an error.
 * lost: is called when the browser takes the graphics card away. Everything has been cleaned up by then, and one can start again.
 * level: one of LEVELS in render.js instead of a guess, and hold: the clock stands still until test.go() moves it. Both are for tests.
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
    font = '"Archivo"',
    level,
    pause = () => new Promise((r) => setTimeout(r)),
    lost = () => {},
    hold = false,
  },
  undo,
  stop,
) {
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
  const gone = () => {
    stop();
    lost();
  };
  canvas.addEventListener("webglcontextlost", gone);
  undo.push(() => {
    canvas.removeEventListener("webglcontextlost", gone);
    gl.getExtension("WEBGL_lose_context")?.loseContext();
  });
  const began = performance.now(),
    times = {},
    note = (name) => (times[name] = Math.round(performance.now() - began)); // for measuring only
  const phone = matchMedia("(max-width: 767px), (pointer: coarse)").matches;
  level ??= levelFor(gl, phone);
  if (!level) throw new Error("no graphics card");
  const [folk, props, crowd] = await Promise.all([
    unpack(from + "people.bin.gz", pause),
    unpack(from + "props.bin.gz", pause),
    unpack(from + "portrait.bin.gz", pause),
    Promise.race([
      // if it does not come at all, the crowd forms its words in the next font of the list
      document.fonts.load(`800 100px ${font}`, "2028?!").catch(() => {}),
      new Promise((r) => setTimeout(r, 6000)),
    ]),
  ]);
  note("files");
  await pause();
  const motion = await motionTable(gl, folk, pause);
  const meshes = peopleMeshes(gl, folk);
  await pause();
  const which = level === "low" ? "small" : "big";
  const dots = { raw: crowd.arrays[which], count: crowd.arrays[which].length / 3, ...crowd.meta[which] };
  const cast = folk.meta.cast,
    shapes = await makeShapes({ N: dots.count, dots, font }, pause);
  await pause();
  let W = 0,
    H = 0,
    film = null,
    boxes = null,
    ahead = {},
    cam = null,
    s = 0, // where in the film the scroll is, and where the camera is
    soft = 0;
  const words = [...stage.querySelectorAll("[data-words]")],
    CENTRE = { x: 0, y: 0, z: 0 };
  layout();
  soft = scrolled(); // the visitor may be somewhere in the middle already
  cam = film(soft, 0, CENTRE, [0, 0]);
  const first = actAt(soft),
    clear = room(first);
  const opening = {
    want: { ...wantAt(soft), clear },
    camera: cam,
    settle: first === 1 ? clear : null,
    moments: first === 1 ? 40 : 110,
  };
  note("shapes");
  await pause();
  const coming = makeCrowd({ dots, motions: motion.moves, cast, shapes }, opening, hold, pause);

  // clothes, a few at a time, and smaller ones where they are drawn small
  const size = LEVELS[level].skin,
    art = from + (size < 1024 ? "small/" : "");
  const skins = cast.map(async (_, k) => {
    let b = await picture(`${art}person-${String(k).padStart(2, "0")}.avif`);
    if (b.width !== size) {
      const s = await createImageBitmap(b, {
        resizeWidth: size,
        resizeHeight: size,
        resizeQuality: "high",
        premultiplyAlpha: "none",
        colorSpaceConversion: "none",
      });
      b.close();
      b = s;
    }
    return b;
  });
  const wood = picture(art + "props.avif");
  const sim = await coming;
  note("crowd");
  undo.push(() => sim.stop?.());
  const renderer = makeRenderer(gl, { level, meta: folk.meta, motion, meshes, props, sim });
  await renderer.rested(); // otherwise the page itself has to wait until there is room for the pictures
  {
    const b = await wood;
    await pause();
    renderer.woods(b);
    b.close();
  }
  for (let k = 0; k < cast.length; k++) {
    const b = await skins[k];
    await pause();
    renderer.skin(k, b);
    b.close();
  }
  await pause();
  renderer.ready();
  note("clothes");

  // ---------------------------------------------------------------- the page
  let dense = 1,
    plain = false; // how fine the picture is, compared to the best for this machine
  function fit() {
    const { dpr, most } = renderer.set,
      d = Math.min(devicePixelRatio || 1, dpr, Math.sqrt((most * 1e6) / (W * H))) * dense;
    canvas.width = Math.round(W * d);
    canvas.height = Math.round(H * d);
    renderer.size(canvas.width, canvas.height);
  }
  /** Where the words are, and with that where the camera and the crowd have to be. */
  function layout() {
    W = stage.clientWidth || innerWidth;
    H = stage.clientHeight || innerHeight;
    film = makeFilm(shapes, W, H, parseFloat(getComputedStyle(stage).getPropertyValue("--nav")) || 0);
    const o = stage.getBoundingClientRect();
    boxes = words.map((w) => {
      const r = w.getBoundingClientRect();
      return { left: r.left - o.left, right: r.right - o.left, top: r.top - o.top, bottom: r.bottom - o.top };
    });
    const seen = (i, at) => under(i, film(at, 0, CENTRE, [0, 0]));
    ahead = Object.fromEntries(
      [
        [2, 2, 2.45],
        [4, 4, 4.9],
        [6, 6, 7.2],
        [7, 7, 7.95],
      ].map(([act, i, at]) => [act, seen(i, at)]),
    );
    const near = [1.18, 1.4, 1.64].map((at) => seen(1, at)); // here the camera goes round while the words are on
    ahead[1] = near.every(Boolean)
      ? { points: outline(near.flatMap((a) => a.points)), way: near[1].way }
      : null;
  }
  const tagMe = stage.querySelector("[data-tag=me]"),
    tagYou = stage.querySelector("[data-tag=you]");
  const pointer = { on: false, x: 0, y: 0, place: null },
    lean = [0, 0];
  let pace = 0,
    last = 0,
    time = 0,
    going = false,
    frame = 0;
  const grip = ((j) => {
    const h = j["m.umbrella"],
      a = [27, 28, 29].map((k) => h[k]),
      b = [39, 40, 41].map((k) => h[k]);
    return a[1] > b[1] ? a : b;
  })(motion.joints);
  function scrolled() {
    const r = track.getBoundingClientRect();
    return filmAt(clamp(-r.top / Math.max(1, r.height - H)));
  }
  /** Whoever comes in at another place than they left finds the camera there already. */
  function catchUp() {
    s = scrolled();
    if (Math.abs(s - soft) < 0.3) return;
    soft = s;
    pace = 0;
  }

  function step(dt) {
    time += dt;
    {
      // the camera is heavy: it starts gently and comes to rest gently
      const w = 7.2,
        x = w * dt,
        e = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x),
        d = soft - s,
        t = (pace + w * d) * dt;
      pace = (pace - w * t) * e;
      soft = s + (d + t) * e;
      if (Math.abs(s - soft) < 1e-4 && Math.abs(pace) < 1e-3) {
        soft = s;
        pace = 0;
      }
    }
    const want = wantAt(soft);
    const lx = pointer.on ? pointer.x / W - 0.5 : 0,
      ly = pointer.on ? pointer.y / H - 0.5 : 0,
      k = follow(dt, 0.5);
    lean[0] += (lx - lean[0]) * k;
    lean[1] += (ly - lean[1]) * k;
    cam = film(soft, time, sim.dais, lean);
    pointer.place = pointer.on ? ground(cam, pointer.x, pointer.y, W, H) : null;
    want.clear = room(want.act);
    sim.step(dt, want, cam, pointer);
  }
  /** The floor under words number i, as this camera sees them, so that people can keep off it. */
  function under(i, c1) {
    const b = boxes?.[i];
    if (!b) return null;
    const low = c1.eye[1] < 6,
      m = H * 0.035,
      left = b.left - W * 0.3,
      top = b.top < H * 0.2 && !low ? -H * 0.02 : b.top - m * (low ? 2.4 : 1),
      right = b.right + m * 1.4,
      end = b.bottom + m * 2.4;
    const c = [
      [left, top],
      [right, top],
      [right, end],
      [left, end],
    ].map(([x, y]) => ground(c1, x, y, W, H));
    // close to the floor, whoever stands between the camera and the words is in the way as well
    if (low) {
      const [x, , z] = c1.eye,
        r = c1.right,
        b = c1.back;
      c[2] = [x + r[0] * 0.4 + b[0], z + r[2] * 0.4 + b[2]];
      c[3] = [x - r[0] * 5 + b[0], z - r[2] * 5 + b[2]];
      c.way = [-r[0] - b[0] * 0.25, -r[2] - b[2] * 0.25];
    }
    return c.every((g) => g && Math.abs(g[0]) < 900 && Math.abs(g[1]) < 900)
      ? { points: c, way: c.way ?? null }
      : null;
  }
  /** While they stroll the camera moves close to the words. In the shapes everybody knows from the start where the words are going to be. */
  function room(act) {
    if (act === 1) return soft < 0.62 ? under(0, cam) : soft < 0.72 ? null : ahead[1];
    return ahead[act] ?? null;
  }
  let shown = -2,
    asked = -2,
    since = 0;
  function overlay() {
    let i = WORDS.findIndex(([a, b]) => soft >= a && soft < b);
    if (i !== asked) {
      asked = i;
      since = time;
    }
    if (
      i >= 0 &&
      i < WORDS.length - 1 && // the last ones have an empty corner from the start
      i !== shown &&
      shown > -2 &&
      time - since < 2.4 &&
      (sim.act !== actAt(soft) || sim.covered > (sim.act === 2 ? 40 : 8))
    )
      i = -1; // the words wait until hardly anybody is in their place any more
    if (i !== shown) {
      shown = i;
      words.forEach((w, k) => (w.dataset.on = String(k === i)));
    }
    const d = sim.dais,
      high = sim.act === 6 ? 2.2 : 1.62,
      a = project(cam.view, [d.x + (sim.act === 6 ? 0 : 0.36), d.y + high, d.z], W, H),
      close = cam.away;
    place(tagMe, a, sim.act === 6 ? 0 : (close > 15 ? 1 : 0) * (soft > 0.02 ? 1 : 0.999));
    if (tagMe) tagMe.dataset.flip = String(sim.spot.r > 2.4);
    place(
      tagYou,
      project(cam.view, [sim.you.x, 1.95, sim.you.z], W, H),
      sim.you.seen > 0.5 && !phone ? 1 : 0,
    );
  }
  function place(el, [x, y, w], on) {
    if (!el) return;
    const there = on && w > 0 && x > -40 && x < W + 40 && y > 0 && y < H + 40;
    el.dataset.on = String(Boolean(there));
    if (there) el.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0)`;
  }

  let outUntil = 0;
  const umbrellasOut = () => {
    if (sim.act === 6) outUntil = sim.clock + 1.2;
    return sim.clock < outUntil;
  };
  function paint(all = false, by = renderer.draw) {
    const d = canvas.height / H;
    frame++;
    return by({
      ...cam,
      blur: plain ? 0 : cam.blur * d,
      height: canvas.height,
      grip,
      brollies: all || sim.act === 6 || umbrellasOut(),
      mine: true,
      fresh: hold || all,
      mirror: cam.away < 14 && frame % 2 === 0,
    });
  }

  // the picture gets coarser when the machine cannot keep up, and finer again once, if that was only a bad moment
  let mean = 16,
    count = -40,
    raised = 0;
  function keepUp(ms) {
    if (hold || !(ms > 0) || ms > 150) return;
    mean += (ms - mean) * 0.06;
    if (++count < 45) return;
    if (mean > 23.5) {
      if (dense > renderer.set.least + 0.01) {
        dense = Math.max(renderer.set.least, dense * clamp(Math.sqrt(17 / mean), 0.78, 0.93));
        fit();
      } else if (mean > 34) plain = true;
      count = 0;
      mean = 18;
    } else if (count > 400 && mean < 17.4 && dense < 1 && raised < 2) {
      raised++;
      dense = Math.min(1, dense * 1.12);
      fit();
      count = 0;
    }
  }

  function tick(now) {
    if (!going) return;
    requestAnimationFrame(tick);
    const dt = Math.min(0.05, (now - last) / 1000 || 1 / 60);
    keepUp(now - last);
    last = now;
    s = scrolled();
    umbrellasOut();
    step(dt);
    paint();
    overlay();
  }
  fit();
  await renderer.rested();
  note("loaded");
  await renderer.warm(pause);
  note("programs");
  // every kind of scene is drawn once before anybody sees it, in small pieces, so that the rest of the page can breathe
  const kinds = [7.2, 3.6, 1.4];
  for (const at of kinds) {
    cam = film(at, 0, CENTRE, lean);
    for (let more = true; more;) {
      await pause();
      more = paint(true, renderer.rehearse);
      await renderer.rested();
    }
  }
  note("pieces");
  for (const at of kinds) {
    cam = film(at, 0, CENTRE, lean);
    await pause();
    paint(true);
    await renderer.rested();
  }
  await pause();
  catchUp();
  cam = film(soft, 0, CENTRE, lean);
  paint();
  await renderer.rested();
  note("ready");

  const point = (e) => {
    const r = stage.getBoundingClientRect();
    pointer.x = e.clientX - r.left;
    pointer.y = e.clientY - r.top;
    pointer.on = e.pointerType !== "touch";
  };
  const away = () => (pointer.on = false);
  const click = (e) => {
    const r = stage.getBoundingClientRect(),
      g = ground(cam, e.clientX - r.left, e.clientY - r.top, W, H);
    if (g) sim.cheer(g[0], g[1]);
  };
  const resized = () => {
    if (stage.clientWidth && (stage.clientWidth !== W || stage.clientHeight !== H)) {
      layout();
      fit();
    }
  };
  let left = false;
  undo.push(() => {
    going = false;
    left = true;
  });
  document.fonts.ready.then(() => left || layout()); // the words are only as wide as their letters
  if (!hold) {
    stage.addEventListener("pointermove", point);
    stage.addEventListener("pointerleave", away);
    stage.addEventListener("click", click);
    const sized = new ResizeObserver(resized);
    sized.observe(stage);
    const seen = new IntersectionObserver(
      (all) => {
        const e = all[all.length - 1],
          on = e.isIntersecting && e.intersectionRatio > 0.0002;
        if (on && !going) {
          going = true;
          catchUp();
          last = performance.now();
          requestAnimationFrame(tick);
        } else if (!on) going = false;
      },
      { rootMargin: "1%", threshold: [0, 0.0005] },
    ); // a section that is folded up touches the window too, but shows nothing of itself
    seen.observe(track);
    undo.push(() => {
      seen.disconnect();
      sized.disconnect();
      stage.removeEventListener("pointermove", point);
      stage.removeEventListener("pointerleave", away);
      stage.removeEventListener("click", click);
    });
  }

  const test = {
    stop,
    times,
    sim,
    renderer,
    gl,
    pointer,
    words,
    moves: motion.moves,
    cast,
    /** For test pictures: goes to a point of the scroll and lets some seconds pass there. */
    go(to, seconds = 0, rate = 60) {
      s = to;
      const n = Math.max(1, Math.round(seconds * rate));
      for (let i = 0; i < n; i++) {
        umbrellasOut();
        step(1 / rate);
      }
      paint();
      overlay();
    },
    move: step,
    room,
    over: overlay,
    roll(to, dt) {
      s = to;
      umbrellasOut();
      step(dt);
    },
    /** For test pictures: a camera of one's own. */
    look(k, extra = {}) {
      cam = film(1.4, sim.clock, sim.dais, [0, 0], {
        x: 0,
        y: 1,
        z: 0,
        yaw: 0,
        pitch: 5,
        fov: 30,
        sx: 0,
        sy: 0,
        blur: 0,
        sharp: 0,
        round: -112,
        high: 38,
        ...k,
        far: Math.log(k.far),
      });
      Object.assign(cam, extra);
      paint();
      overlay();
    },
    jump(to) {
      soft = s = to;
      pace = 0;
    },
    where: shareAt,
    film: filmAt,
    layout,
    fit,
    draw: () => {
      paint();
      overlay();
    },
    get cam() {
      return cam;
    },
    get soft() {
      return soft;
    },
    get dense() {
      return dense;
    },
    get mean() {
      return mean;
    },
    get plain() {
      return plain;
    },
    level,
  };
  return { stop, test };
}
