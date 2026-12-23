import { cubicBezier } from "motion";

import { calmly } from "../calm";

/**
 * The ring of projects, drawn with WebGL.
 *
 * The cards are laid out one after the other into a tilted ring, each sliding out from behind the last.
 * Day breaks behind them, and the camera flies over the nearest card into the middle of the ring, where
 * a very wide lens shows the far cards small and the near ones huge. From there the ring turns.
 *
 * Lengths are in radii of the ring, angles in radians, and positions on the screen in heights of the
 * stage. A turn of 1 moves every card on to the next one's place.
 */

export type Act = "wait" | "build" | "dawn" | "flight" | "open";

export type RingEvents = {
  onAct: (act: Act) => void;
  /** So many cards lie in the ring. */
  onCount: (count: number) => void;
  /** The project to talk about: the one under the pointer, or else the one in the middle. */
  onFront: (project: number) => void;
  /** The one in the middle was clicked. */
  onOpen: (project: number) => void;
  /** The graphics card has given up on us. */
  onLost: () => void;
};

export type Ring = {
  /** Draws only while someone can see it, and starts the first time it is `inFront` of them. */
  look: (visible: boolean, inFront: boolean) => void;
  /** The room that the menu bar and the text below take from the picture, in CSS pixels. */
  frame: (top: number, bottom: number) => void;
  /** Turns the ring by so many cards, as the page scrolls. */
  scroll: (cards: number) => void;
  /** Brings a neighbour of the card in the middle there instead. */
  step: (by: number) => void;
  /** Stops the ring from turning by itself. */
  hold: (still: boolean) => void;
};

export type Pictures = { cards: string[]; width: number; height: number; sky: string; clouds: string };

/* ---------- the choreography ---------- */

type Camera = {
  /** Where it is: above the middle of the ring, and in front of it. */
  y: number;
  z: number;
  pitch: number;
  roll: number;
  /** Focal length, in heights of the stage. */
  lens: number;
  /** The size of the cards: their height, and their width as a share of a card's place in the ring. */
  tall: number;
  wide: number;
};

const OUTSIDE: Camera = { y: 0.752, z: 1.99, pitch: 0.361, roll: -0.372, lens: 0.824, tall: 0.53, wide: 0.75 };
const INSIDE: Camera = { y: 0, z: 0.256, pitch: 0, roll: 0, lens: 0.325, tall: 0.595, wide: 0.88 };

const part = (from: number, to: number, at: number) =>
  Math.min(1, Math.max(0, (at - from) / (to - from)));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** Something that goes from 0 to 1 between these seconds. */
const way = (from: number, to: number, ...curve: [number, number, number, number]) => {
  const ease = cubicBezier(...curve);
  return (at: number) => ease(part(from, to, at));
};

/** Everything overlaps, so that it is one movement: the cards are laid, day breaks, the camera sets off. */
const LAID = 2.6;
const DAWN = 2.72;
const FLIGHT = 2.85;
const OPEN = 4.07;
const LANDED = 4.5;

const laying = way(0.15, LAID, 0.35, 0.25, 0.65, 0.8);
const dawning = way(DAWN, 3.4, 0.1, 0.55, 0.3, 1);

/* The flight: down to the height of the ring, into it, level again, and the lens opens. */
const sinking = way(2.28, 4.53, 0.82, 0, 0.11, 1);
const nearing = way(2.68, 3.96, 0.55, 0, 0.35, 1);
const levelling = way(2.87, 4.71, 0.47, 0, 0.01, 1);
const widening = way(3.07, 4.2, 0.42, 0, 0.29, 1);

/** The cards draw together while the camera passes between them. */
const drawnIn = (at: number) => 0.25 * Math.sin(Math.PI * part(2.75, 3.9, at)) ** 2;

/** The picture shrinks and makes room for the text. */
const opening = way(OPEN, 4.87, 0.22, 0.6, 0.36, 1);
const rising = way(3.3, 4.6, 0.3, 0, 0.1, 1);

/** Cards a second that pass the middle when nobody touches the ring. */
const DRIFT = 0.3;

/** The turn at which the first project is in the middle: soon after the landing. */
const FIRST = 2;

/** The ring turns slowly while it is laid, and swings round once the camera is on its way. */
function turnAt(clock: number) {
  const p = part(2.8, LANDED, clock);
  return FIRST - 0.35 + DRIFT * (clock - LANDED) + 0.67 * (p * p * (3 - 2 * p) - 1);
}

/** How much of the way to go in this frame, for something that covers 63% of it in `time` seconds. */
const share = (dt: number, time: number) => 1 - Math.exp(-dt / time);

/* ---------- the drawing programs ---------- */

const CARD_VERTEX = `#version 300 es
layout(location = 0) in vec2 at;    // on the card, from -1 to 1
layout(location = 1) in vec4 card;  // angle, layer, size, opacity
uniform vec4 shape;                 // half its width and height, its corners, a margin around it
uniform vec3 eye;
uniform vec4 look;                  // cosine and sine of the pitch, and of the roll
uniform vec4 lens;                  // focal length, the middle across and down, the stage's width
out vec2 spot;
flat out vec2 reach;
flat out vec2 what;
void main() {
  reach = shape.xy * card.z;
  what = card.yw;
  spot = at * (reach + shape.w);
  float angle = card.x + spot.x;
  vec3 p = vec3(sin(angle), spot.y, cos(angle)) - eye;
  float up = p.y * look.x - p.z * look.y;
  float away = -p.y * look.y - p.z * look.x;
  vec2 q = vec2(look.z * p.x + look.w * up, look.w * p.x - look.z * up) * lens.x;
  gl_Position = vec4(
    (2.0 * lens.y / lens.w - 1.0) * away + 2.0 * q.x / lens.w,
    (1.0 - 2.0 * lens.z) * away - 2.0 * q.y,
    away - 0.04,
    away
  );
}`;

const CARD_FRAGMENT = `#version 300 es
precision highp float;
precision highp sampler2DArray;
in vec2 spot;
flat in vec2 reach;
flat in vec2 what;
uniform sampler2DArray pictures;
uniform vec4 shape;
out vec4 colour;
void main() {
  vec2 corner = abs(spot) - reach + shape.z;
  float outside = length(max(corner, 0.0)) + min(max(corner.x, corner.y), 0.0) - shape.z;
  float covered = clamp(0.5 - outside / fwidth(outside), 0.0, 1.0) * what.y;
  vec2 uv = spot / (2.0 * reach) + 0.5;
  if (!gl_FrontFacing) uv.x = 1.0 - uv.x; // the picture is on both sides
  colour = vec4(texture(pictures, vec3(uv.x, 1.0 - uv.y, what.x)).rgb * covered, covered);
}`;

const PLATE_VERTEX = `#version 300 es
out vec2 at;
void main() {
  at = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(at * 2.0 - 1.0, 0.0, 1.0);
}`;

const PLATE_FRAGMENT = `#version 300 es
precision highp float;
in vec2 at;
uniform sampler2D picture;
uniform vec4 part;      // the part of the picture that fills the stage: left, top, width, height
uniform float strength;
out vec4 colour;
void main() {
  colour = texture(picture, part.xy + vec2(at.x, 1.0 - at.y) * part.zw) * strength;
}`;

/** Steps along the curve of a card. */
const BENDS = 20;

/** Clear space around a card, so that its smooth edge has somewhere to fade out. */
const MARGIN = 0.014;

const CORNER = 0.022;

function prepare(gl: WebGL2RenderingContext, vertex: string, fragment: string) {
  const program = gl.createProgram();
  for (const [kind, source] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(kind)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  return program;
}

/** Lets the browser prepare the programs in the background, instead of waiting for them here. */
async function prepared(gl: WebGL2RenderingContext, programs: WebGLProgram[]) {
  const parallel = gl.getExtension("KHR_parallel_shader_compile");
  if (parallel) {
    const done = () =>
      programs.every((one) => gl.getProgramParameter(one, parallel.COMPLETION_STATUS_KHR));
    while (!gl.isContextLost() && !done()) await new Promise((next) => setTimeout(next, 30));
  }
  for (const one of programs) {
    if (!gl.getProgramParameter(one, gl.LINK_STATUS)) {
      const reasons = gl.getAttachedShaders(one)?.map((shader) => gl.getShaderInfoLog(shader));
      throw new Error(`the ring cannot be drawn: ${gl.getProgramInfoLog(one)} ${reasons?.join(" ")}`);
    }
  }
}

async function decode(url: string, signal: AbortSignal, seeThrough = false) {
  const response = await fetch(url, { signal, priority: "low" });
  if (!response.ok) throw new Error(`no picture at ${url}`);
  return createImageBitmap(await response.blob(), {
    colorSpaceConversion: "none",
    premultiplyAlpha: seeThrough ? "premultiply" : "none",
  });
}

/**
 * Sets everything up a little at a time, each step in a moment when nothing else moves. Resolves as
 * soon as there is something to draw: pictures that are still on their way hold up only their own card.
 * Ends when the signal says so.
 */
export async function createRing(
  canvas: HTMLCanvasElement,
  pictures: Pictures,
  events: RingEvents,
  signal: AbortSignal,
): Promise<Ring> {
  const count = pictures.cards.length;
  const STEP = (2 * Math.PI) / count;

  await calmly(signal);
  const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false, stencil: false });
  if (!gl) throw new Error("no WebGL 2");

  const cardProgram = prepare(gl, CARD_VERTEX, CARD_FRAGMENT);
  const plateProgram = prepare(gl, PLATE_VERTEX, PLATE_FRAGMENT);
  await prepared(gl, [cardProgram, plateProgram]);
  await calmly(signal);

  const at = (program: WebGLProgram, name: string) => gl.getUniformLocation(program, name);
  const card = {
    shape: at(cardProgram, "shape"),
    eye: at(cardProgram, "eye"),
    look: at(cardProgram, "look"),
    lens: at(cardProgram, "lens"),
  };
  const plate = { part: at(plateProgram, "part"), strength: at(plateProgram, "strength") };

  // The bent card, and what is different about each of them.
  const bent = gl.createVertexArray();
  gl.bindVertexArray(bent);
  const outline = new Float32Array((BENDS + 1) * 4);
  for (let i = 0; i <= BENDS; i++) {
    const across = (2 * i) / BENDS - 1;
    outline.set([across, 1, across, -1], i * 4);
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, outline, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  const each = new Float32Array(count * 4);
  const eachBuffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, eachBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, each.byteLength, gl.DYNAMIC_DRAW);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 0, 0);
  gl.vertexAttribDivisor(1, 1);
  const nothing = gl.createVertexArray();

  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  const sharp = gl.getExtension("EXT_texture_filter_anisotropic");
  const smooth = (target: number) => {
    gl.texParameteri(target, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(target, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  };

  const cards = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, cards);
  const levels = Math.floor(Math.log2(Math.max(pictures.width, pictures.height))) + 1;
  gl.texStorage3D(gl.TEXTURE_2D_ARRAY, levels, gl.RGBA8, pictures.width, pictures.height, count);
  smooth(gl.TEXTURE_2D_ARRAY);
  if (sharp) {
    const most = gl.getParameter(sharp.MAX_TEXTURE_MAX_ANISOTROPY_EXT) as number;
    gl.texParameterf(gl.TEXTURE_2D_ARRAY, sharp.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, most));
  }

  /* ---------- where things are ---------- */

  let clock = 0;
  let act: Act = "wait";
  let going = false;
  let visible = false;
  let last = 0;
  let request = 0;

  /** The first cards that have their picture, in the order in which they are laid. */
  let loaded = 0;
  let laid = 0;
  let told = -1;

  // The middle is on the far side of the ring.
  const projectAt = (place: number) => (((count / 2 - FIRST - place) % count) + count) % count;
  let turn = turnAt(0);
  let aim = turn;
  let spin = 0;
  let goal: number | null = null;
  let push = 0;
  let drift = 1;
  let held = false;
  let front = -1;
  let frontSince = 0;

  const size = new Float32Array(count).fill(1);
  let mouse: { x: number; y: number; at: number } | null = null;
  let hovered = -1;
  /** The picture gives way a little to the pointer, the near things more than the far ones. */
  const lean = { x: 0, y: 0 };
  let grip: { id: number; x: number; aim: number; angle: number; moved: boolean; at: number } | null =
    null;

  let W = 1;
  let H = 1;
  let ratio = 1;
  let quality = 1;
  let room = { top: 0, bottom: 0 };
  const view = { ...OUTSIDE, across: 0.5, down: 0.45 };

  const plates: { sky?: Plate; clouds?: Plate } = {};
  type Plate = { texture: WebGLTexture; aspect: number };

  function resize() {
    const box = canvas.getBoundingClientRect();
    W = Math.max(1, box.width);
    H = Math.max(1, box.height);
    // Beyond this many pixels nobody sees the difference, but the graphics card feels it.
    ratio = Math.min(devicePixelRatio, 2, Math.sqrt(5e6 / (W * H))) * quality;
    canvas.width = Math.round(W * ratio);
    canvas.height = Math.round(H * ratio);
  }

  /** Where the camera is at this moment of the flight, for this shape of window. */
  function aimCamera() {
    const down = sinking(clock);
    const near = nearing(clock);
    const level = levelling(clock);
    const lens = widening(clock);
    const wide = W / H;
    const upright = Math.min(1, Math.max(0, (1.5 - wide) / 1.04));

    view.y = mix(OUTSIDE.y, INSIDE.y, down);
    view.z = mix(OUTSIDE.z, INSIDE.z, near);
    view.pitch = mix(OUTSIDE.pitch, INSIDE.pitch, level);
    view.roll = mix(OUTSIDE.roll, INSIDE.roll, level);
    view.tall = mix(OUTSIDE.tall, INSIDE.tall, lens) * (1 - drawnIn(clock));
    view.wide = mix(OUTSIDE.wide, INSIDE.wide, lens) * (1 - drawnIn(clock));

    // Lenses are compared by their angle of view: halfway looks like halfway.
    const outside = OUTSIDE.lens * Math.min(1, wide / 1.15);
    const inside = Math.max(mix(INSIDE.lens, 0.72, upright), wide / 6.1);
    view.lens = 0.5 / Math.tan(mix(Math.atan(0.5 / outside), Math.atan(0.5 / inside), lens));

    const open = opening(clock);
    const middle = mix(0.45, (H + room.top - room.bottom) / 2 / H, open);
    view.across = wide * mix(mix(0.476, 0.5, upright), 0.5, lens) - 0.03 * lean.x;
    view.down = mix(mix(0.45, 0.47, upright), middle, lens) - 0.02 * lean.y;
  }

  /** The place in the ring under a point of the stage, and how high on the ring that is. */
  function under(x: number, y: number, back = false) {
    const [cp, sp] = [Math.cos(view.pitch), Math.sin(view.pitch)];
    const [cr, sr] = [Math.cos(view.roll), Math.sin(view.roll)];
    const u = (x / H - view.across) / view.lens;
    const v = (y / H - view.down) / view.lens;
    const right = cr * u + sr * v;
    const up = sr * u - cr * v;
    const [dx, dy, dz] = [right, up * cp - sp, -up * sp - cp];
    const a = dx * dx + dz * dz;
    const b = view.z * dz;
    const root = b * b - a * (view.z * view.z - 1);
    if (root < 0) return null;
    const t = (-b + (back ? 1 : -1) * Math.sqrt(root)) / a;
    if (t <= 0) return null;
    return { angle: Math.atan2(t * dx, view.z + t * dz), y: view.y + t * dy };
  }

  function cardUnder(x: number, y: number) {
    for (const back of [false, true]) {
      const hit = under(x, y, back);
      if (!hit || Math.abs(hit.y) > view.tall / 2) continue;
      const place = hit.angle / STEP - turn;
      const near = Math.round(place);
      if (Math.abs(place - near) < view.wide / 2) return ((near % count) + count) % count;
    }
    return -1;
  }

  /* ---------- one frame ---------- */

  function advance(dt: number) {
    if (going) {
      // The cards are laid as fast as their pictures arrive, but no faster than this.
      const next = clock + dt;
      const waiting = next < LAID && loaded < count && laying(next) * (count - 1) > loaded - 1;
      clock = waiting ? clock + dt * 0.02 : next;
      laid = Math.min(laying(clock) * (count - 1), Math.max(0, loaded - 1));
    }

    if (clock < LANDED) {
      aim = turn = turnAt(clock);
    } else if (goal !== null) {
      // A spring that does not swing back.
      push += (70 * (goal - aim) - 16.5 * push) * dt;
      aim += push * dt;
      if (Math.abs(goal - aim) < 0.002 && Math.abs(push) < 0.01) goal = null;
    } else {
      // A mouse that has been left lying on a card does not want to hold it.
      const pointed = hovered >= 0 && mouse && last - mouse.at < 8000;
      const still = held || pointed || grip?.moved;
      drift += ((still ? 0 : 1) - drift) * share(dt, 0.45);
      aim += DRIFT * drift * dt;
      // What a pull has set going runs on once it is let go.
      if (!grip?.moved) {
        aim += spin * dt;
        spin *= Math.exp(-dt / 0.5);
      }
    }
    turn += (aim - turn) * share(dt, 0.07);

    const open = act === "open";
    lean.x += ((open && mouse ? mouse.x / W - 0.5 : 0) - lean.x) * share(dt, 0.35);
    lean.y += ((open && mouse ? mouse.y / H - 0.5 : 0) - lean.y) * share(dt, 0.35);
    aimCamera();

    const inside = mouse && mouse.y > room.top && mouse.y < H - room.bottom;
    hovered = open && mouse && inside && !grip?.moved ? cardUnder(mouse.x, mouse.y) : -1;
    canvas.style.cursor = !open || !inside ? "" : grip?.moved ? "grabbing" : hovered >= 0 ? "pointer" : "grab";
    for (let place = 0; place < count; place++) {
      // The one in the middle steps forward, and so does the one under the pointer.
      const off = Math.abs(((((place + turn) % count) + count) % count) - count / 2);
      const middle = Math.max(0, 1 - off) ** 2 * opening(clock);
      const wanted = 1 + Math.max(0.1 * middle, place === hovered ? 0.05 : 0);
      size[place] += (wanted - size[place]) * share(dt, 0.12);
    }
  }

  function announce() {
    const now: Act =
      clock >= OPEN ? "open" : clock >= FLIGHT ? "flight" : clock >= DAWN ? "dawn" : going ? "build" : "wait";
    if (now !== act) {
      act = now;
      events.onAct(act);
    }
    const lying = going && loaded > 0 ? Math.min(count, Math.floor(laid + 0.35) + 1) : 0;
    if (lying !== told) {
      told = lying;
      events.onCount(lying);
    }
    if (act === "open" || act === "flight") {
      // Until the landing it is the one that the camera is going to land in front of.
      const middle = clock < LANDED ? count / 2 - FIRST : Math.round(count / 2 - turn);
      const now = projectAt(hovered >= 0 ? hovered : middle);
      // While the ring spins there is no time to read what flies past.
      if (now !== front && last - frontSince > 200) {
        front = now;
        frontSince = last;
        events.onFront(front);
      }
    }
  }

  /** The sky covers the stage, and a little more, for the pointer to push it about. */
  const skyWidth = () => Math.max(W, H * (plates.sky?.aspect ?? 1)) * 1.03;

  /** Draws a picture as wide as the sky, standing on `foot` (in CSS pixels). */
  function drawPlate({ texture, aspect }: Plate, strength: number, foot: number, give: number) {
    const width = skyWidth();
    const height = width / aspect;
    gl!.bindTexture(gl!.TEXTURE_2D, texture);
    gl!.uniform4f(
      plate.part,
      ((width - W) / 2 + give * lean.x * H) / width,
      (height - foot) / height,
      W / width,
      H / height,
    );
    gl!.uniform1f(plate.strength, strength);
    gl!.drawArrays(gl!.TRIANGLES, 0, 3);
  }

  function draw() {
    if (gl!.isContextLost()) return;
    const open = opening(clock);
    const top = Math.round(room.top * open * ratio);
    const bottom = Math.round(room.bottom * open * ratio);
    const { width, height } = canvas;

    gl!.viewport(0, 0, width, height);
    gl!.disable(gl!.SCISSOR_TEST);
    gl!.clearColor(243 / 255, 241 / 255, 236 / 255, 1);
    gl!.clear(gl!.COLOR_BUFFER_BIT);
    gl!.enable(gl!.SCISSOR_TEST);
    gl!.scissor(0, bottom, width, height - top - bottom);

    const day = dawning(clock);
    if (day > 0 && plates.sky) {
      gl!.useProgram(plateProgram);
      gl!.bindVertexArray(nothing);
      drawPlate(plates.sky, day, H, 0.006);
    }

    // Far cards first. The one that is sliding out goes under the one it comes from.
    const lying = Math.floor(laid);
    const order: [place: number, slot: number, far: number][] = [];
    for (let place = 0; place < count; place++) {
      if (!going || place > lying + 1 || place >= loaded) break;
      const slot = Math.min(place, Math.max(place - 1, laid));
      const from = Math.min(slot, place === lying + 1 ? place - 1 : slot);
      const angle = (from + turn) * STEP;
      const far = (Math.cos(angle) - view.z) ** 2 + Math.sin(angle) ** 2;
      order.push([place, slot, far + (place === lying + 1 ? 1e-4 : 0)]);
    }
    order.sort((a, b) => b[2] - a[2]);
    order.forEach(([place, slot], i) => {
      const opacity = place === 0 ? Math.min(1, clock / 0.4) : 1;
      each.set([(slot + turn) * STEP, place, size[place], opacity], i * 4);
    });

    if (order.length) {
      gl!.useProgram(cardProgram);
      gl!.bindVertexArray(bent);
      gl!.bindBuffer(gl!.ARRAY_BUFFER, eachBuffer);
      gl!.bufferSubData(gl!.ARRAY_BUFFER, 0, each);
      gl!.bindTexture(gl!.TEXTURE_2D_ARRAY, cards);
      gl!.uniform4f(card.shape, (view.wide * STEP) / 2, view.tall / 2, CORNER, MARGIN);
      gl!.uniform3f(card.eye, 0, view.y, view.z);
      gl!.uniform4f(
        card.look,
        Math.cos(view.pitch),
        Math.sin(view.pitch),
        Math.cos(view.roll),
        Math.sin(view.roll),
      );
      gl!.uniform4f(card.lens, view.lens, view.across, view.down, W / H);
      gl!.drawArraysInstanced(gl!.TRIANGLE_STRIP, 0, (BENDS + 1) * 2, order.length);
    }

    // The clouds in front come up as the camera lands, so that the ring stands in the sky, not before it.
    const risen = rising(clock);
    if (risen > 0 && plates.clouds) {
      gl!.useProgram(plateProgram);
      gl!.bindVertexArray(nothing);
      const below = (1 - risen) * (skyWidth() / plates.clouds.aspect);
      drawPlate(plates.clouds, 1, H - room.bottom * open + below, 0.03);
    }
  }

  // Phones and old computers get fewer pixels instead of fewer pictures a second.
  let slow = 0;
  const watchPace = (ms: number) => {
    if (act === "wait" || ms > 200) return;
    slow = ms > 24 ? slow + 1 : Math.max(0, slow - 0.5);
    if (slow > 24 && ratio > 0.9) {
      quality *= 0.8;
      slow = 0;
      resize();
    }
  };

  const tick = (now: number) => {
    request = requestAnimationFrame(tick);
    const ms = now - last;
    last = now;
    watchPace(ms);
    advance(Math.min(ms / 1000, 0.05));
    draw();
    announce();
  };

  const run = () => {
    if (!visible || request || signal.aborted) return;
    last = performance.now();
    request = requestAnimationFrame(tick);
  };
  const rest = () => {
    cancelAnimationFrame(request);
    request = 0;
  };

  /* ---------- mouse and finger ---------- */

  const spot = (event: PointerEvent) => {
    const box = canvas.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
  };

  /** The angle on the far side of the ring under this point: what a finger there holds on to. */
  const holdOf = (x: number) => under(Math.min(W, Math.max(0, x)), view.down * H, true)?.angle ?? 0;

  /** The shortest way between two angles, in cards. */
  const between = (from: number, to: number) =>
    Math.atan2(Math.sin(to - from), Math.cos(to - from)) / STEP;

  const on = <K extends keyof HTMLElementEventMap>(
    name: K,
    react: (event: HTMLElementEventMap[K]) => void,
  ) => canvas.addEventListener(name, react as EventListener, { signal });

  let lastX = NaN;
  let lastY = NaN;
  on("pointerdown", (event) => {
    if (act !== "open" || event.button !== 0 || grip) return;
    const { x } = spot(event);
    grip = { id: event.pointerId, x, aim, angle: holdOf(x), moved: false, at: performance.now() };
    spin = 0;
  });
  on("pointermove", (event) => {
    // Browsers repeat where the mouse is, after scrolling and before a button goes up. That is no move.
    if (lastX === event.clientX && lastY === event.clientY) return;
    [lastX, lastY] = [event.clientX, event.clientY];
    const here = spot(event);
    if (event.pointerType === "mouse") mouse = { ...here, at: performance.now() };
    if (!grip || grip.id !== event.pointerId) return;
    if (!grip.moved && Math.abs(here.x - grip.x) > 6) {
      grip.moved = true;
      grip.aim = aim;
      goal = null;
      canvas.setPointerCapture(event.pointerId);
    }
    if (!grip.moved) return;
    const angle = holdOf(here.x);
    const by = between(grip.angle, angle);
    const now = performance.now();
    const speed = by / Math.max(0.004, (now - grip.at) / 1000);
    spin = mix(spin, Math.min(14, Math.max(-14, speed)), 0.35);
    aim += by;
    grip.angle = angle;
    grip.at = now;
  });
  const letGo = (event: PointerEvent, click: boolean) => {
    if (!grip || grip.id !== event.pointerId) return;
    const { moved, at } = grip;
    grip = null;
    if (moved) {
      if (performance.now() - at > 90) spin = 0; // it was held still before it was let go
      return;
    }
    if (!click) return;
    const { x, y } = spot(event);
    const place = cardUnder(x, y);
    if (place < 0) return;
    const off = between((place + turn) * STEP, Math.PI);
    if (Math.abs(off) < 0.5 && goal === null) events.onOpen(projectAt(place));
    else {
      goal = aim + off;
      push = 0;
    }
  };
  on("pointerup", (event) => letGo(event, true));
  on("pointercancel", (event) => letGo(event, false));
  on("pointerleave", () => (mouse = null));
  canvas.addEventListener(
    "webglcontextlost",
    () => {
      rest();
      events.onLost();
    },
    { signal },
  );

  const observer = new ResizeObserver(() => {
    resize();
    if (visible) draw();
  });
  observer.observe(canvas);
  resize();

  signal.addEventListener("abort", () => {
    rest();
    observer.disconnect();
    if (!canvas.isConnected) gl.getExtension("WEBGL_lose_context")?.loseContext();
  });

  /* ---------- the pictures ---------- */

  const loadPlate = async (name: "sky" | "clouds") => {
    const picture = await decode(pictures[name], signal, true);
    await calmly(signal);
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture);
    smooth(gl.TEXTURE_2D);
    gl.generateMipmap(gl.TEXTURE_2D);
    plates[name] = { texture, aspect: picture.width / picture.height };
    picture.close();
  };

  const loadCards = async () => {
    // All of them set off at once, and go in one by one, in the order in which they are laid.
    const coming = Array.from({ length: count }, (_, place) =>
      decode(pictures.cards[projectAt(place)], signal),
    );
    coming.forEach((one) => one.catch(() => {})); // whoever waits for it first finds out
    for (let place = 0; place < count; place++) {
      const picture = await coming[place];
      await calmly(signal);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, cards);
      gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, place, picture.width, picture.height, 1, gl.RGBA, gl.UNSIGNED_BYTE, picture);
      picture.close();
      if (going || place === count - 1) {
        gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
        loaded = place + 1;
      }
    }
  };

  /** Draws the last scene once, unseen, so that nothing is new to the graphics card later. */
  const rehearse = async () => {
    await calmly(signal);
    if (going) return;
    const before = clock;
    going = true;
    clock = LANDED + 1;
    laid = count - 1;
    aimCamera();
    draw();
    clock = before;
    laid = 0;
    going = false;
    aimCamera();
    if (visible) draw();
  };

  Promise.all([loadCards(), loadPlate("sky"), loadPlate("clouds")])
    .then(rehearse)
    .catch(() => {
      if (!signal.aborted) events.onLost();
    });

  return {
    look(now, inFront) {
      visible = now;
      if (inFront) going = true;
      if (visible) run();
      else rest();
    },
    frame(top, bottom) {
      room = { top, bottom };
      if (visible && !request) draw();
    },
    scroll(cards) {
      if (clock < LANDED) return;
      goal = null;
      aim += cards;
    },
    step(by) {
      if (clock < LANDED) return;
      goal = Math.round(goal ?? aim) + by;
      push = 0;
    },
    hold(still) {
      held = still;
    },
  };
}
