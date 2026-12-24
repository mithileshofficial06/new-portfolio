import { cubicBezier } from "motion";

import {
  CABLE_FRAGMENT, CABLE_VERTEX, DIM_FRAGMENT, DIM_VERTEX, HALO_FRAGMENT, HALO_VERTEX, LINE, PLUG_FRAGMENT, PLUG_VERTEX, RISE, SHADE_FRAGMENT, SHADE_VERTEX, THING_FRAGMENT,
  THING_VERTEX, WALL_FRAGMENT, WALL_VERTEX,
} from "./glsl";
import { CABLE, CORNER, FINE, LAMP, type Layout, LAYOUTS, MOUTH, type Piece, PIN, PLATE, ROUGH, SEAT, SOCKET, TAIL, THICK } from "./place";
import light from "./room.json";
import { createRope, LINKS, type Pose, type Rope, type Vec } from "./rope";
import { board, lamp, type Mesh, outlet, plate, plug, PLUG_WIDTH, screw, socket, tag } from "./shape";

/**
 * The board and the cable, drawn with WebGL. The visitor scrolls: the camera follows the cable from its
 * outlet down to the plug and draws back to the board. Then they take the plug and put it into a socket,
 * and its lamp goes on. Lengths are as in place.ts; how it is painted is in glsl.ts.
 */

export type Cable = {
  /** Draws only while someone can see it. */
  look: (visible: boolean) => void;
  /** How far the visitor has come, from 0 to 1. `now` leaves out the way there. */
  go: (progress: number, now?: boolean) => void;
  /** Whether the plug is here on the stage, in CSS pixels, or close enough to be taken. */
  over: (x: number, y: number, touch?: boolean) => boolean;
  take: (x: number, y: number) => void;
  drag: (x: number, y: number) => void;
  /** Lets go. Close to a socket the plug goes in; the answer says which one, or null. */
  drop: () => number | null;
  /** The plug goes to this socket by itself. */
  plug: (socket: number, now?: boolean) => void;
  /** Somebody points at this socket. */
  greet: (socket: number | null) => void;
  /** The mouse is here: the eye moves a little with it. */
  lean: (x: number, y: number) => void;
};

type Box = { left: number; top: number; width: number; height: number };

export type CableEvents = {
  /** Where the sockets are at the end of the way, and the line of text under the words, in CSS pixels. */
  onFit: (sockets: Box[], line: { left: number; top: number; size: number }) => void;
  /** How the piece of wall on the screen lies compared to the end of the way, and whether it is there. */
  onMove: (x: number, y: number, size: number, arrived: boolean) => void;
  /** The plug is in this socket, or in none. */
  onSeat: (socket: number | null) => void;
  /** The graphics card gave up. */
  onLost: () => void;
};

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const part = (from: number, to: number, x: number) => Math.min(1, Math.max(0, (x - from) / (to - from)));
const smooth = (t: number) => t * t * (3 - 2 * t);
/** How much of the way to go in this time, for something that gets there in about three times `slow`. */
const soon = (dt: number, slow: number) => 1 - Math.exp(-dt / slow);

const falling = cubicBezier(0.35, 0.2, 0.5, 1);
const drawing = cubicBezier(0.5, 0, 0.25, 1);

/** The piece of wall on the screen, its middle and half its height, and from where it is seen. */
type View = { x: number; y: number; half: number; eye: Vec };

const [WIDE, TALL] = [LAYOUTS.wide, LAYOUTS.tall];

type Kind = "wide" | "tall";
type Scene = {
  /** So much longer than the way to the socket the cable is. */
  slack: number;
  start: (shape: number) => View;
  close: (shape: number) => View;
  /** In a low window, a phone on its side, the menu needs a larger share of it. */
  end: (shape: number, low: boolean) => View;
  /** Each word: where it begins, on which line it stands, how large it is. */
  words: number[][];
  /** Where the line of text begins. */
  line: [number, number];
};

/** Where things are in a wide window and in a tall one. */
const SCENES: Record<Kind, Scene> = {
  wide: {
    slack: 0.45,
    start: (shape) => ({ x: -4.72, y: 2.62, half: Math.max(1.25, 1.95 / shape), eye: WIDE.doorEye }),
    close: (shape) => ({ x: -4.9, y: -0.1, half: Math.max(1.25, 1.95 / shape), eye: WIDE.nearEye }),
    end: (shape, low) => ({ x: -0.5, y: low ? -0.61 : -0.72, half: Math.max(low ? 2.58 : 2.4, 4.3 / shape), eye: WIDE.eye }),
    words: [[-6.52, -0.3, 0.36], [-5.733, -0.3, 0.36], [-2.963, -2.24, 1.1], [-0.5015, -2.24, 1.1], [-2.893, -2.2, 0.947], [-0.1645, -2.2, 0.947]],
    line: [-2.88, -2.62],
  },
  tall: {
    slack: 0.25,
    start: (shape) => ({ x: 0.45, y: 6.7, half: 1.25 / shape, eye: TALL.doorEye }),
    close: (shape) => ({ x: 0.45, y: 3.1, half: 1.25 / shape, eye: TALL.nearEye }),
    end: (shape) => ({ x: 0, y: Math.max(1.75 / shape, 3.74) - 2.42, half: Math.max(1.75 / shape, 3.74), eye: TALL.eye }),
    words: [[-0.66, 3.2, 0.42], [-0.62, 2.78, 0.42], [-1.57, 3.66, 0.68], [-1.52, 3.02, 0.68], [-1.52, 3.66, 0.6], [-1.52, 3.05, 0.6]],
    line: [-1.5, 2.66],
  },
};

/** How wide the words are, compared to their size (letters.json, and what sticks out of it). */
const WORDS = [2.05, 3.11, 2.13, 3.25, 2.77, 3.42];

/** Below this height a window is low. */
const LOW = 480;

function viewAt(at: number, scene: Scene, w: number, h: number): View {
  const shape = w / h;
  const [a, b, t] = at < 0.42 ? [scene.start(shape), scene.close(shape), falling(part(0, 0.42, at))] : [scene.close(shape), scene.end(shape, h < LOW), drawing(part(0.42, 0.94, at))];
  return { x: mix(a.x, b.x, t), y: mix(a.y, b.y, t), half: a.half * (b.half / a.half) ** t, eye: [0, 1, 2].map((k) => mix(a.eye[k], b.eye[k], t)) as Vec };
}

/* ---------- the pictures ---------- */

/** What every window needs, and what belongs to a wide or a tall one. */
const ALWAYS = ["words", "grain", "braid", "height"] as const;
const EACH = ["day", "share", "lit", "wall", "mask", "near", "nearshare"] as const;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function fetched(file: string, signal: AbortSignal) {
  const answer = await fetch(`/contact/${file}`, { signal });
  if (!answer.ok) throw new Error(`${file} is missing`);
  return answer;
}
const picture = async (name: string, signal: AbortSignal) =>
  createImageBitmap(await (await fetched(`${name}.webp`, signal)).blob(), { colorSpaceConversion: "none", premultiplyAlpha: "none" });

/** Where a piece of the wall is in its picture: the outlet stands below the board. Two factors and two sums for each place. */
function pieceIn([left, , right, top]: Piece, below: Piece | null, fine: number, all: [number, number]): number[] {
  const under = below ? Math.round((below[3] - below[1]) * fine) : 0;
  void right;
  return [fine / all[0], -fine / all[1], (-left * fine) / all[0], (top * fine + under) / all[1]];
}
const sizeOf = (main: Piece, door: Piece, fine: number): [number, number] => [
  Math.round((main[2] - main[0]) * fine), Math.round((main[3] - main[1]) * fine) + Math.round((door[3] - door[1]) * fine),
];

/* ---------- the drawing ---------- */

function program(gl: WebGL2RenderingContext, vertex: string, fragment: string) {
  const made = gl.createProgram();
  for (const [kind, text] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const shader = gl.createShader(kind)!;
    gl.shaderSource(shader, text);
    gl.compileShader(shader);
    gl.attachShader(made, shader);
  }
  gl.linkProgram(made);
  const places = new Map<string, WebGLUniformLocation | null>();
  return {
    made,
    check() {
      if (gl.getProgramParameter(made, gl.LINK_STATUS)) return;
      const logs = (gl.getAttachedShaders(made) ?? []).map((shader) => gl.getShaderInfoLog(shader));
      throw new Error(`The cable cannot be drawn: ${gl.getProgramInfoLog(made)} ${logs.join(" ")}`);
    },
    at(name: string) {
      if (!places.has(name)) places.set(name, gl.getUniformLocation(made, name));
      return places.get(name)!;
    },
  };
}
type Program = ReturnType<typeof program>;

const [RINGS, SIDES] = [LINKS * 10, 22];
/** More points are drawn than there are: the bend at the outlet, and one more at each end for the curve. */
const POINTS = LINKS + 1;
if (LINE !== POINTS + 3) throw new Error("LINE in glsl.ts does not fit");

const unit = (v: Vec): Vec => {
  const far = Math.hypot(...v) || 1;
  return [v[0] / far, v[1] / far, v[2] / far];
};
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** `pause` lets the rest of the page go on: there is one between any two steps that take a moment. */
export async function createCable(canvas: HTMLCanvasElement, events: CableEvents, signal: AbortSignal, pause: () => Promise<unknown>): Promise<Cable> {
  const gl = canvas.getContext("webgl2", { antialias: true, alpha: false, powerPreference: "high-performance" });
  if (!gl) throw new Error("No WebGL");
  canvas.addEventListener("webglcontextlost", events.onLost, { signal });

  await pause();

  /** One program for each turn: all at once they keep the graphics card busy for half a second. */
  const texts = {
    wall: [WALL_VERTEX, WALL_FRAGMENT],
    thing: [THING_VERTEX, THING_FRAGMENT],
    halo: [HALO_VERTEX, HALO_FRAGMENT],
    plug: [PLUG_VERTEX, PLUG_FRAGMENT],
    cable: [CABLE_VERTEX, CABLE_FRAGMENT],
    shade: [SHADE_VERTEX, SHADE_FRAGMENT],
    dim: [DIM_VERTEX, DIM_FRAGMENT],
  } as const;
  const programs = {} as Record<keyof typeof texts, Program>;
  for (const name of Object.keys(texts) as (keyof typeof texts)[]) {
    const [vertex, fragment] = texts[name];
    programs[name] = program(gl, vertex, fragment);
    await pause();
  }

  /* Every picture keeps its own place. */
  const UNIT = { day: 0, share: 1, lit: 2, wall: 3, mask: 4, words: 5, grain: 6, braid: 7, height: 8, room: 9, shade: 10, dim: 11, near: 12, nearshare: 13 } as const;
  const texture = (place: number, small: number, repeat = false) => {
    const made = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + place);
    gl.bindTexture(gl.TEXTURE_2D, made);
    for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, side, repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, small);
    return made;
  };
  const sharper = gl.getExtension("EXT_texture_filter_anisotropic");
  const [COLOUR, GREY, PAIR] = [[gl.SRGB8_ALPHA8, gl.RGBA], [gl.R8, gl.RED], [gl.RG8, gl.RG]] as const;
  const FORMAT = { day: COLOUR, lit: COLOUR, wall: COLOUR, near: COLOUR, share: GREY, nearshare: GREY, mask: PAIR, words: GREY, grain: GREY, height: GREY, braid: [gl.RGBA8, gl.RGBA] } as const;
  /** One picture for each turn, so that the page can go on in between. */
  const load = async (name: string, as: (typeof ALWAYS)[number] | (typeof EACH)[number]) => {
    const image = await picture(name, signal);
    await pause();
    signal.throwIfAborted();
    const repeat = as === "grain" || as === "braid" || as === "height";
    const made = texture(15, gl.LINEAR_MIPMAP_LINEAR, repeat);
    gl.texImage2D(gl.TEXTURE_2D, 0, FORMAT[as][0], FORMAT[as][1], gl.UNSIGNED_BYTE, image);
    image.close();
    gl.generateMipmap(gl.TEXTURE_2D);
    if (sharper && as === "braid") gl.texParameterf(gl.TEXTURE_2D, sharper.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    return made;
  };
  const sets = new Map<Kind, Promise<Record<(typeof EACH)[number], WebGLTexture>>>();
  const setFor = (kind: Kind) => {
    if (!sets.has(kind)) sets.set(kind, Promise.all(EACH.map(async (name) => [name, await load(`${kind}-${name}`, name)] as const)).then((all) => Object.fromEntries(all) as Record<(typeof EACH)[number], WebGLTexture>));
    return sets.get(kind)!;
  };
  const shapeNow = (): Kind => (canvas.offsetWidth / Math.max(1, canvas.offsetHeight) < 0.95 ? "tall" : "wide");

  const [always, , around] = await Promise.all([
    Promise.all(ALWAYS.map((name) => load(name, name))),
    setFor(shapeNow()),
    fetched("room.bin", signal).then((answer) => answer.arrayBuffer()),
  ]);
  // The graphics card puts the programs together by itself. Asking for the result too early would stop everything until then.
  const progress = gl.getExtension("KHR_parallel_shader_compile");
  for (let n = 0; progress && n < 600 && Object.values(programs).some(({ made }) => !gl.getProgramParameter(made, progress.COMPLETION_STATUS_KHR)); n++) await wait(15);
  signal.throwIfAborted();
  Object.values(programs).forEach((each) => each.check());
  await pause();

  ALWAYS.forEach((name, i) => {
    gl.activeTexture(gl.TEXTURE0 + UNIT[name]);
    gl.bindTexture(gl.TEXTURE_2D, always[i]);
  });
  texture(UNIT.room, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, light.sizes.length - 1);
  light.sizes.reduce((offset, size, n) => {
    gl.texImage2D(gl.TEXTURE_2D, n, gl.RGB9_E5, size, size, 0, gl.RGB, gl.UNSIGNED_INT_5_9_9_9_REV, new Uint32Array(around, offset, size * size));
    return offset + size * size * 4;
  }, 0);

  /* Two pictures that are drawn anew each time: the shadow of the sun, and how much of the room the cable hides. */
  const drawn = (place: number, w: number, h: number, format: number) => {
    const made = texture(place, gl.LINEAR);
    gl.texStorage2D(gl.TEXTURE_2D, 1, format, w, h);
    const target = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, target);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, made, 0);
    return { made, target, w, h, place };
  };
  const shade = drawn(UNIT.shade, 2048, 1280, gl.RG8);
  const adds = Boolean(gl.getExtension("EXT_color_buffer_half_float") || gl.getExtension("EXT_color_buffer_float"));
  const dim = drawn(UNIT.dim, 288, 192, adds ? gl.RGBA16F : gl.RGBA8);
  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error("No place for the shadows");

  const put = ({ corners, faces }: Mesh) => {
    const array = gl.createVertexArray();
    gl.bindVertexArray(array);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, corners, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, faces, gl.STATIC_DRAW);
    [[3, 0], [3, 12], [2, 24]].forEach(([size, offset], n) => {
      gl.enableVertexAttribArray(n);
      gl.vertexAttribPointer(n, size, gl.FLOAT, false, 32, offset);
    });
    return (many = 1) => {
      gl.bindVertexArray(array);
      gl.drawElementsInstanced(gl.TRIANGLES, faces.length, gl.UNSIGNED_SHORT, 0, many);
    };
  };
  /** One shape for each turn, again so that the page can go on in between. */
  const shapes = { socket, lamp, plate, screw, tag, outlet, plug, wide: () => board(WIDE), tall: () => board(TALL) };
  const draw = {} as Record<keyof typeof shapes, ReturnType<typeof put>>;
  for (const name of Object.keys(shapes) as (keyof typeof shapes)[]) {
    await pause();
    draw[name] = put(shapes[name]());
  }
  await pause();
  signal.throwIfAborted();
  const nothing = gl.createVertexArray();

  /* The cable is a net that the graphics card bends along the line. */
  const net = new Float32Array((RINGS + 1) * (SIDES + 1) * 2);
  for (let ring = 0, i = 0; ring <= RINGS; ring++) for (let side = 0; side <= SIDES; side++) net.set([(ring / RINGS) * LINKS, side / SIDES], i++ * 2);
  const netFaces = new Uint16Array(RINGS * SIDES * 6);
  for (let ring = 0, f = 0; ring < RINGS; ring++)
    for (let side = 0; side < SIDES; side++, f += 6) {
      const here = ring * (SIDES + 1) + side;
      const next = here + SIDES + 1;
      netFaces.set([here, here + 1, next + 1, here, next + 1, next], f);
    }
  const netArray = gl.createVertexArray();
  gl.bindVertexArray(netArray);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, net, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, netFaces, gl.STATIC_DRAW);
  /** Its line, with one more point at each end: the place, and how far it is from there to the plug. And where its seam is. */
  const line = new Float32Array(LINE * 4);
  const seam = new Float32Array(LINE * 3);

  /* What throws the shadow: every point of the line and of the plug, and how thick it is there. */
  const BEADS = POINTS + PLUG_WIDTH.length;
  const beads = new Float32Array(BEADS * 4);
  const beadArray = gl.createVertexArray();
  gl.bindVertexArray(beadArray);
  const beadBuffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, beadBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, beads, gl.DYNAMIC_DRAW);
  [0, 16].forEach((offset, n) => {
    gl.enableVertexAttribArray(n);
    gl.vertexAttribPointer(n, 4, gl.FLOAT, false, 16, offset);
    gl.vertexAttribDivisor(n, 1);
  });

  /* ---------- what changes ---------- */

  let kind: Kind = "wide";
  let layout: Layout = WIDE;
  let scene = SCENES.wide;
  let rope: Rope | null = null;
  /** The pictures of this layout are on the graphics card. */
  let ready = false;
  let view: View = { x: 0, y: 0, half: 1, eye: [0, 0, 10] };
  let eye: Vec = [0, 0, 10];
  const mouse = { x: 0, y: 0, nowX: 0, nowY: 0 };
  let [wanted, at, seen, frame, last, clock, fresh] = [0, 0, false, 0, 0, 0, true];
  let moved = "";
  /** How large the canvas is on the page. Asking the page in every frame would cost too much. */
  const page = { w: 1, h: 1 };
  /** So many points at most. A slow graphics card gets fewer. */
  let most = 4.6e6;
  const pace = { slow: 0, frames: 0 };
  /** The programs that know the board they draw. */
  const told = new Set<Program>();

  /** Who has the plug: nobody, a hand, its own way to a socket, or the socket. */
  let owner: "nobody" | "hand" | "way" | "socket" = "nobody";
  let pose: Pose = { at: [0, 0, 0], to: [0, -1, 0] };
  /** The way the print on the plug looks. It is carried along, so that the plug never spins by itself. */
  let print: Vec = [0, 0, 1];
  /** The socket it is in or on its way to, or close to in somebody's hand. */
  let goal: number | null = null;
  let seat: number | null = null;
  /** The hand: where it is on the screen, where it took the plug, and whether the plug has come out yet. */
  const hand = { x: 0, y: 0, offX: 0, offY: 0, out: true, near: 0 };
  let trip: { from: Pose; time: number; long: number; out: boolean } | null = null;
  let greeted: number | null = null;
  let turned = 0;
  let quiet = 0;
  /** How long the plug has been in: a lamp needs a moment to burn evenly. */
  let burning = 0;
  const lamps = new Float32Array(4);

  const hole = (n: number): [number, number] => [layout.spots[n][0], layout.spots[n][1] + SOCKET];
  /** The cable hangs from here, a little in front of its outlet, and so long is it at rest. */
  const hook = (): Vec => [layout.outlet[0], layout.outlet[1] - 0.12, 0.42];
  const long = () => hook()[1] - layout.rest[1] - TAIL;

  /** What is behind this place on the screen, at this height above the wall. */
  const reach = (x: number, y: number, z: number): [number, number] => {
    const { w, h } = page;
    const [qx, qy] = [view.x + ((x / w) * 2 - 1) * view.half * (w / h), view.y + (1 - (y / h) * 2) * view.half];
    const share = (eye[2] - z) / eye[2];
    return [eye[0] + (qx - eye[0]) * share, eye[1] + (qy - eye[1]) * share];
  };
  /** Where this is on the screen. */
  const onScreen = ([x, y, z]: ArrayLike<number> & Iterable<number>, from = view, by = eye): [number, number] => {
    const { w, h } = page;
    const share = by[2] / (by[2] - z);
    return [(((by[0] + (x - by[0]) * share - from.x) / (from.half * (w / h))) * 0.5 + 0.5) * w, (0.5 - ((by[1] + (y - by[1]) * share - from.y) / from.half) * 0.5) * h];
  };

  const resize = () => {
    const { w, h } = page;
    const scale = Math.min(Math.max(devicePixelRatio || 1, most > 4e6 ? 1.5 : 1), 2, Math.sqrt(most / (w * h)));
    const [wide, high] = [Math.round(w * scale), Math.round(h * scale)];
    if (canvas.width === wide && canvas.height === high) return;
    canvas.width = wide;
    canvas.height = high;
    fresh = true;
  };

  /** The first picture takes the graphics card longest, so it is painted while nobody looks, one part more each time. */
  const rehearse = async () => {
    for (let parts = 1; parts <= 6; parts++) {
      await pause();
      if (signal.aborted || seen || !rope || !ready) return;
      view = viewAt(at, scene, page.w, page.h);
      eye = view.eye;
      paint(rope, parts);
    }
  };

  const fit = () => {
    const { offsetWidth: w, offsetHeight: h } = canvas;
    if (!w || !h) return;
    Object.assign(page, { w, h });
    resize();
    const now = shapeNow();
    if (now !== kind || !rope) {
      kind = now;
      ready = false;
      told.clear();
      layout = LAYOUTS[kind];
      scene = SCENES[kind];
      rope = createRope(hook(), long(), layout);
      print = [0, 0, 1];
      if (seat !== null) pose = { at: [...hole(seat), SEAT], to: [0, 0, -1] };
      else owner = "nobody";
      setFor(now).then(
        (set) => {
          if (signal.aborted || kind !== now) return;
          for (const name of EACH) {
            gl.activeTexture(gl.TEXTURE0 + UNIT[name]);
            gl.bindTexture(gl.TEXTURE_2D, set[name]);
          }
          [ready, fresh] = [true, true];
          rehearse().catch(() => {});
        },
        (problem: unknown) => {
          if (!signal.aborted) console.error(problem);
        },
      );
    }
    const end = scene.end(w / h, h < LOW);
    const size = h / 2 / end.half;
    events.onFit(
      layout.spots.map(([x, y]) => {
        const [left, top] = onScreen([x - 0.6, y + 0.84, THICK], end, end.eye);
        const [right, bottom] = onScreen([x + 0.6, y - 0.82, THICK], end, end.eye);
        return { left, top, width: right - left, height: bottom - top };
      }),
      { left: w / 2 + (scene.line[0] - end.x) * size, top: h / 2 - (scene.line[1] - end.y) * size, size },
    );
    moved = "";
    fresh = true;
    wake();
  };

  /** Where a hand at this place wants the plug. Close to a socket the socket decides. */
  const held = (): Pose => {
    const [x, y] = reach(hand.x + hand.offX, hand.y + hand.offY, 1.02);
    const free: Vec = [x + pose.to[0] * 0.3, y + pose.to[1] * 0.3, 1.02 + pose.to[2] * 0.3];
    const [px, py] = reach(hand.x, hand.y, SEAT);
    let best = 9;
    layout.spots.forEach((_, n) => {
      const [hx, hy] = hole(n);
      const far = Math.hypot(hx - px, hy - py);
      if (far < best) [best, goal] = [far, n];
    });
    const [hx, hy] = hole(goal!);
    hand.near = smooth(part(0.62, 0.3, best));
    const [dx, dy] = [hx - free[0], hy - free[1]];
    const far = Math.hypot(dx, dy) || 1e-3;
    const down = mix(0.32, Math.PI / 2, smooth(part(1.7, 0.2, far)));
    const to = unit([(dx / far) * Math.cos(down), (dy / far) * Math.cos(down), -Math.sin(down)]);
    const over: Vec = [hx, hy, SEAT + PIN + 0.05];
    return { at: [0, 1, 2].map((k) => mix(free[k], over[k], hand.near)) as Vec, to: unit([0, 1, 2].map((k) => mix(to[k], k === 2 ? -1 : 0, hand.near)) as Vec) };
  };

  const leave = () => {
    if (seat === null) return;
    seat = null;
    events.onSeat(null);
  };

  const arrive = (n: number) => {
    owner = "socket";
    [seat, goal, trip, burning] = [n, n, null, 0];
    pose = { at: [...hole(n), SEAT], to: [0, 0, -1] };
    events.onSeat(n);
  };

  /** Moves the plug if somebody or something has it. */
  const carry = (dt: number) => {
    if (owner === "hand") {
      const now = held();
      if (!hand.out && seat !== null) {
        // It sits tight, until somebody really pulls.
        const [hx, hy] = hole(seat);
        const [px, py] = reach(hand.x, hand.y, SEAT + 0.3);
        if (Math.hypot(px - hx, py - hy) < 0.42) return;
        hand.out = true;
        leave();
      }
      const inside = layout.spots.findIndex((_, n) => Math.hypot(pose.at[0] - hole(n)[0], pose.at[1] - hole(n)[1]) < 0.03);
      const still = inside >= 0 && pose.at[2] < SEAT + PIN * 0.96;
      const [quick, turn] = [soon(dt, still ? 0.045 : 0.032), soon(dt, 0.07)];
      pose = {
        at: [still ? pose.at[0] : mix(pose.at[0], now.at[0], quick), still ? pose.at[1] : mix(pose.at[1], now.at[1], quick), mix(pose.at[2], still ? SEAT + PIN + 0.1 : now.at[2], quick)],
        to: still ? pose.to : unit([0, 1, 2].map((k) => mix(pose.to[k], now.to[k], turn)) as Vec),
      };
      const fade = soon(dt, 0.09);
      hand.offX -= hand.offX * fade;
      hand.offY -= hand.offY * fade;
    } else if (owner === "way" && trip && goal !== null) {
      trip.time += dt;
      const IN = 0.12;
      const [x, y] = hole(goal);
      const over: Vec = [x, y, SEAT + PIN + 0.05];
      let { from } = trip;
      let t = trip.time;
      if (trip.out) {
        // First straight out of the other socket.
        const up: Vec = [from.at[0], from.at[1], SEAT + PIN + 0.12];
        if (t < 0.13) return void (pose = { at: [up[0], up[1], mix(from.at[2], up[2], smooth(t / 0.13))], to: from.to });
        from = { at: up, to: from.to };
        t -= 0.13;
      }
      if (t < trip.long) {
        const s = smooth(t / trip.long);
        const [a, b, c, d] = [(1 - s) ** 3, 3 * s * (1 - s) ** 2, 3 * s * s * (1 - s), s ** 3];
        const lift = Math.min(0.6, trip.long);
        const place = (k: number) => a * from.at[k] + b * (from.at[k] + (k === 2 ? lift : 0)) + c * (over[k] + (k === 2 ? lift : 0)) + d * over[k];
        const look = smooth(part(0.1, 0.9, s));
        pose = { at: [place(0), place(1), place(2)], to: unit([0, 1, 2].map((k) => mix(from.to[k], k === 2 ? -1 : 0, look)) as Vec) };
      } else if (t < trip.long + IN) pose = { at: [x, y, mix(over[2], SEAT, ((t - trip.long) / IN) ** 2)], to: [0, 0, -1] };
      else arrive(goal);
    }
  };

  /** The line of the cable: out of the outlet, along the points, into the plug. */
  const follow = (swing: Rope, now: Pose) => {
    const { points: p } = swing;
    for (let i = 0; i < POINTS; i++) for (let q = 0; q < 3; q++) line[(i + 1) * 4 + q] = p[i * 3 + q];
    // It leaves the wall straight and then bends to where the cable goes.
    const JOIN = 5;
    const [ox, oy] = layout.outlet;
    const [j, k] = [JOIN * 3, (JOIN + 1) * 3];
    const bend = Math.hypot(p[j] - ox, p[j + 1] - oy, p[j + 2] - MOUTH);
    const from: Vec = [ox, oy, MOUTH - 0.1];
    const out: Vec = [0, 0, Math.min(1.3, bend * 1.9)];
    const to = unit([p[k] - p[j - 3], p[k + 1] - p[j - 2], p[k + 2] - p[j - 1]]).map((n) => n * bend * 1.35);
    for (let i = 0; i < JOIN; i++) {
      const t = i / JOIN;
      const [a, b, c, d] = [2 * t ** 3 - 3 * t * t + 1, t ** 3 - 2 * t * t + t, 3 * t * t - 2 * t ** 3, t ** 3 - t * t];
      for (let q = 0; q < 3; q++) line[(i + 1) * 4 + q] = a * from[q] + b * out[q] + c * p[j + q] + d * to[q];
    }
    for (let q = 0; q < 3; q++) {
      line[q] = 2 * line[4 + q] - line[8 + q];
      // The last piece reaches into the boot.
      const end = now.at[q] - now.to[q] * (TAIL - 0.09);
      line[(POINTS + 1) * 4 + q] = end;
      line[(POINTS + 2) * 4 + q] = end + now.to[q] * 0.2;
    }
    for (let i = LINE - 1, far = -0.29; i >= 0; i--) {
      const [a, b] = [i * 4, (i + 1) * 4];
      if (i < LINE - 1) far += Math.hypot(line[a] - line[b], line[a + 1] - line[b + 1], line[a + 2] - line[b + 2]);
      line[a + 3] = far;
    }
    // Its seam is carried along from the plug, so that it does not twist.
    let s = print;
    for (let i = LINE - 2; i > 0; i--) {
      const w = unit([line[(i + 1) * 4] - line[(i - 1) * 4], line[(i + 1) * 4 + 1] - line[(i - 1) * 4 + 1], line[(i + 1) * 4 + 2] - line[(i - 1) * 4 + 2]]);
      const off = s[0] * w[0] + s[1] * w[1] + s[2] * w[2];
      s = unit([s[0] - w[0] * off, s[1] - w[1] * off, s[2] - w[2] * off]);
      seam.set(s, i * 3);
    }
    seam.set(seam.subarray((LINE - 2) * 3, (LINE - 1) * 3), (LINE - 1) * 3);
    seam.set(seam.subarray(3, 6), 0);
  };

  /** `parts` are only for the rehearsal: how many of the six there are, from the shadows to the lamps' light. */
  const paint = (swing: Rope, parts = 0) => {
    const shape = canvas.width / canvas.height;
    const now = owner === "nobody" ? swing.pose() : pose;
    follow(swing, now);
    for (let i = 0; i < POINTS; i++) {
      for (let k = 0; k < 3; k++) beads[i * 4 + k] = line[(i + 1) * 4 + k];
      beads[i * 4 + 3] = CABLE;
    }
    PLUG_WIDTH.forEach(([far, wide], i) => beads.set([now.at[0] + now.to[0] * far, now.at[1] + now.to[1] * far, now.at[2] + now.to[2] * far, wide], (POINTS + i) * 4));
    gl.bindBuffer(gl.ARRAY_BUFFER, beadBuffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, beads);

    const { door, doorEye, things, wall } = layout;
    const [fine, rough] = [sizeOf(things, door, FINE), sizeOf(wall, door, ROUGH)];
    const thingMap = pieceIn(things, null, FINE, fine);
    const doorMap = pieceIn(door, things, FINE, fine);
    const piece = [view.x, view.y, view.half * shape * 1.02 + 0.1, view.half * 1.02 + 0.1];
    const begin = (each: Program) => {
      gl.useProgram(each.made);
      gl.uniform3fv(each.at("eye"), eye);
      gl.uniform4f(each.at("frame"), view.x, view.y, view.half * shape, view.half);
      gl.uniform4fv(each.at("piece"), piece);
      gl.uniform4fv(each.at("lamps"), lamps);
      // The rest stays as it is until the window has another shape.
      if (told.has(each)) return;
      told.add(each);
      gl.uniform2fv(each.at("boardSize"), layout.board);
      gl.uniform2fv(each.at("spots"), layout.spots.flat());
      gl.uniform3fv(each.at("sh"), light.sh.flat());
      gl.uniform3fv(each.at("sunlight"), light.sunlight);
      gl.uniform4fv(each.at("thingMap"), thingMap);
      gl.uniform4fv(each.at("wallMap"), pieceIn(wall, null, ROUGH, rough));
      ([["day", UNIT.day], ["share", UNIT.share], ["lit", UNIT.lit], ["wallDay", UNIT.wall], ["wallMask", UNIT.mask], ["words", UNIT.words], ["grain", UNIT.grain], ["braid", UNIT.braid], ["height", UNIT.height], ["room", UNIT.room], ["shade", UNIT.shade], ["dim", UNIT.dim], ["nearDay", UNIT.near], ["nearShare", UNIT.nearshare]] as const).forEach(([name, place]) => gl.uniform1i(each.at(name), place));
    };

    /* The shadows first, each for the wall and for the board. */
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND);
    gl.bindVertexArray(beadArray);
    for (const [to, by] of [[shade, programs.shade], [dim, programs.dim]] as const) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, to.target);
      gl.viewport(0, 0, to.w, to.h);
      gl.colorMask(true, true, true, true);
      gl.clearColor(0, 0, 0, 0);
      // The programs read it later on; while it is being drawn, it must not be in its place.
      gl.activeTexture(gl.TEXTURE0 + to.place);
      gl.bindTexture(gl.TEXTURE_2D, null);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.blendEquation(by === programs.shade ? gl.MAX : gl.FUNC_ADD);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.useProgram(by.made);
      gl.uniform4fv(by.at("piece"), piece);
      gl.uniform2fv(by.at("drift"), light.drift);
      for (let n = 0; n < 2; n++) {
        gl.colorMask(n === 0, n === 1, false, false);
        gl.uniform1f(by.at("plane"), n ? THICK : 0);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, BEADS - 1);
      }
      gl.bindTexture(gl.TEXTURE_2D, to.made);
    }
    gl.colorMask(true, true, true, true);
    gl.blendEquation(gl.FUNC_ADD);
    gl.disable(gl.BLEND);
    if (parts === 1) return;

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clear(gl.DEPTH_BUFFER_BIT);

    begin(programs.wall);
    gl.uniform4fv(programs.wall.at("around"), wall);
    gl.uniform4fv(programs.wall.at("door"), door);
    gl.uniform4fv(programs.wall.at("doorMap"), pieceIn(door, wall, ROUGH, rough));
    gl.uniform1f(programs.wall.at("point"), (view.half * 2) / canvas.height);
    const [hello, end] = [smooth(part(0.02, 0.14, at)) * (1 - smooth(part(0.46, 0.62, at))), smooth(part(0.6, 0.88, at))];
    const shown = [hello, end * smooth(part(0.5, 0, turned)), end * smooth(part(0.45, 1, turned))];
    gl.uniform1fv(programs.wall.at("wide"), WORDS);
    // The letters stand in front of the wall. Seen from here, their faces are exactly where the words belong.
    const said = ([x, y, size]: readonly number[]) => {
      const up = (RISE * size) / view.eye[2];
      return [mix(x, view.eye[0], up), mix(y, view.eye[1], up), size * (1 - up)];
    };
    gl.uniform4fv(programs.wall.at("say"), scene.words.flatMap((word, i) => [...said(word), shown[i >> 1]]));
    gl.bindVertexArray(nothing);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (parts === 2) return;

    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    begin(programs.thing);
    const { thing } = programs;
    const places = (list: number[][]) => gl.uniform3fv(thing.at("places"), list.flat());
    const each = (y: number) => places(layout.spots.map(([sx, sy]) => [sx, sy + y, THICK]));
    gl.uniform1i(thing.at("onBoard"), 1);
    gl.uniform3fv(thing.at("from"), layout.eye);
    gl.uniform4fv(thing.at("map"), thingMap);
    // The closer the eye is to where the second picture was taken, the more of it there is. Only where it ends on the board it fades out.
    const { near, nearEye, nearFine, eye: far } = layout;
    const toward = [0, 1, 2].map((k) => nearEye[k] - far[k]);
    const share = [0, 1, 2].reduce((sum, k) => sum + (eye[k] - far[k]) * toward[k], 0) / toward.reduce((sum, n) => sum + n * n, 0);
    gl.uniform1f(thing.at("close"), smooth(part(0.04, 0.9, share)));
    gl.uniform3fv(thing.at("nearEye"), nearEye);
    gl.uniform4fv(thing.at("nearMap"), pieceIn(near, null, nearFine, [Math.round((near[2] - near[0]) * nearFine), Math.round((near[3] - near[1]) * nearFine)]));
    gl.uniform4f(thing.at("nearCut"), near[0] - (kind === "wide" ? 1 : 0), near[1] - (kind === "wide" ? 1 : 0), near[2] + (kind === "wide" ? 0 : 1), near[3] + 1);
    places([[0, 0, 0]]);
    draw[kind]();
    each(SOCKET);
    draw.socket(4);
    each(LAMP);
    draw.lamp(4);
    each(PLATE);
    draw.plate(4);
    const [bw, bh] = [layout.board[0] - CORNER, layout.board[1] - CORNER];
    places([[-bw, -bh, THICK], [bw, -bh, THICK], [-bw, bh, THICK], [bw, bh, THICK]]);
    draw.screw(4);
    places([[...layout.tag, THICK]]);
    draw.tag();
    gl.uniform1i(thing.at("onBoard"), 0);
    gl.uniform1f(thing.at("close"), 0);
    gl.uniform3fv(thing.at("from"), doorEye);
    gl.uniform4fv(thing.at("map"), doorMap);
    places([[...layout.outlet, 0]]);
    draw.outlet();
    if (parts === 3) return;

    begin(programs.plug);
    const w = now.to;
    const over = cross(w, print);
    gl.uniformMatrix3fv(programs.plug.at("turn"), false, [...print, ...over, ...w]);
    gl.uniform3fv(programs.plug.at("shoulder"), now.at);
    draw.plug();
    if (parts === 4) return;
    begin(programs.cable);
    gl.uniform4fv(programs.cable.at("line"), line);
    gl.uniform3fv(programs.cable.at("side"), seam);
    gl.uniform1f(programs.cable.at("thicker"), 0);
    gl.bindVertexArray(netArray);
    gl.drawElements(gl.TRIANGLES, netFaces.length, gl.UNSIGNED_SHORT, 0);

    if (parts === 6 || lamps.some((n) => n > 0.01)) {
      begin(programs.halo);
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.CULL_FACE);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.bindVertexArray(nothing);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, 4);
      gl.disable(gl.BLEND);
    }
  };

  /** A lamp that has just been switched on flickers once and then burns evenly. */
  const warming = (t: number) => (t < 0.05 ? 0.75 : t < 0.1 ? 0.28 : 1);

  const tick = (now: number) => {
    frame = seen ? requestAnimationFrame(tick) : 0;
    if (!rope || !ready) return void (last = now);
    const real = (now - last) / 1000 || 0.016;
    const dt = Math.min(0.05, real);
    last = now;
    clock += dt;

    const before = at;
    at += (wanted - at) * soon(dt, 0.07);
    if (Math.abs(wanted - at) < 0.00002) at = wanted;
    const lean = soon(dt, 0.18);
    const [leanX, leanY] = [(mouse.x - mouse.nowX) * lean, (mouse.y - mouse.nowY) * lean];
    mouse.nowX += leanX;
    mouse.nowY += leanY;
    const { w, h } = page;
    view = viewAt(at, scene, w, h);
    eye = [view.eye[0] + mouse.nowX * 0.24 * view.half, view.eye[1] + mouse.nowY * 0.17 * view.half, view.eye[2]];

    // Whoever scrolls past gives the cable a small push, and there is always a little air.
    rope.push((at - before) * 2.6 + Math.sin(clock * 0.9) * 0.0035, 0, Math.sin(clock * 0.61) * 0.001, true);
    carry(dt);
    const [x, y, z] = hook();
    const tail = pose.at.map((n, k) => n - pose.to[k] * TAIL);
    const need = Math.hypot(tail[0] - x, tail[1] - y, tail[2] - z);
    if (owner === "nobody") rope.length += (long() - rope.length) * soon(dt, 0.45);
    else {
      const want = Math.max(long() * 0.7, need + (owner === "socket" ? scene.slack : 0.45));
      rope.length += (want - rope.length) * soon(dt, want > rope.length ? 0.05 : 0.5);
      rope.length = Math.max(rope.length, need * 1.004);
    }
    rope.pass(dt, owner === "nobody" ? null : pose);

    /* The print turns with the plug, and slowly back to the visitor when nobody holds it. */
    const { to } = owner === "nobody" ? rope.pose() : pose;
    const square = (v: Vec): Vec => {
      const off = v[0] * to[0] + v[1] * to[1] + v[2] * to[2];
      return unit([v[0] - to[0] * off, v[1] - to[1] * off, v[2] - to[2] * off]);
    };
    print = square(print);
    if (owner === "nobody") {
      const [front, slow] = [square([-0.32, 0.1, 1]), soon(dt, 0.7)];
      print = square([0, 1, 2].map((k) => mix(print[k], front[k], slow)) as Vec);
    }

    /* The lamps: one is on, one greets, or they ring now and then until somebody answers. */
    const ringing = owner === "nobody" && at > 0.8;
    quiet = ringing ? quiet + dt : 0;
    burning += dt;
    let lit = false;
    for (let n = 0; n < 4; n++) {
      const beat = (quiet % 5.2) - 0.5 - n * 0.24;
      const ring = ringing && beat > 0 && beat < 0.62 ? 0.62 * Math.sin((beat / 0.62) * Math.PI) ** 2 : 0;
      const near = owner === "hand" && goal === n ? hand.near * 0.5 : 0;
      const want = seat === n ? warming(burning) : Math.max(ring, near, greeted === n ? 0.32 : 0);
      const next = lamps[n] + (want - lamps[n]) * soon(dt, seat === n ? 0.03 : want > lamps[n] ? 0.045 : 0.16);
      lit ||= Math.abs(next - lamps[n]) > 0.0005;
      lamps[n] = next < 0.002 ? 0 : next;
    }
    const turning = Math.min(1, Math.max(0, turned + (seat !== null ? dt / 0.95 : -dt / 0.8)));
    const moving = rope.speed() > 0.03 || owner === "hand" || owner === "way" || turning !== turned || lit || at !== before || Math.abs(leanX) + Math.abs(leanY) > 0.0002;
    turned = turning;
    if (!moving && !fresh) return;
    fresh = false;
    paint(rope);

    // Too slow for this many points: from now on fewer.
    pace.frames++;
    if (real > 0.024 && real < 0.4) pace.slow++;
    if (pace.frames === 50) {
      if (pace.slow > 24 && most > 1.1e6) {
        most = Math.max(1.1e6, Math.min(most, canvas.width * canvas.height) * 0.68);
        resize();
      }
      pace.frames = pace.slow = 0;
    }

    const end = scene.end(w / h, h < LOW);
    const scale = h / 2 / view.half;
    const place = [(end.x - view.x) * scale, (view.y - end.y) * scale, end.half / view.half].map((n) => n.toFixed(4));
    if (moved === (moved = place.join())) return;
    events.onMove(+place[0], +place[1], +place[2], at > 0.88);
  };

  const wake = () => {
    if (frame || !seen) return;
    last = performance.now();
    frame = requestAnimationFrame(tick);
  };

  const sized = new ResizeObserver(fit);
  sized.observe(canvas);
  signal.addEventListener("abort", () => {
    sized.disconnect();
    cancelAnimationFrame(frame);
    seen = false;
  });
  let greetedOnce = false;

  const over = (x: number, y: number, touch = false) => {
    if (!rope) return false;
    const now = owner === "nobody" ? rope.pose() : pose;
    const marks = [PIN, 0, -TAIL].map((far) => now.at.map((n, k) => n + now.to[k] * far));
    for (const i of [LINKS - 2, LINKS - 5]) marks.push([...rope.points.subarray(i * 3, i * 3 + 3)]);
    const places = marks.map((mark) => onScreen(mark));
    const wide = Math.max(touch ? 34 : 20, ((0.13 * page.h) / 2 / view.half) * 1.5);
    return places.slice(1).some(([bx, by], i) => {
      const [ax, ay] = places[i];
      const [dx, dy] = [bx - ax, by - ay];
      const t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
      return Math.hypot(x - ax - dx * t, y - ay - dy * t) < wide;
    });
  };

  return {
    look(visible) {
      seen = visible;
      fresh = true;
      if (seen) {
        if (!greetedOnce) rope?.push(2.2, 0, 0, true);
        greetedOnce = true;
        wake();
      } else {
        cancelAnimationFrame(frame);
        frame = 0;
      }
    },
    go(progress_, now) {
      wanted = Math.min(1, Math.max(0, progress_));
      if (!now) return;
      at = wanted;
      fresh = true;
    },
    over,
    take(x, y) {
      if (!rope) return;
      if (owner === "nobody") pose = rope.pose();
      const grip = onScreen(pose.at.map((n, k) => n - pose.to[k] * 0.3));
      Object.assign(hand, { x, y, offX: grip[0] - x, offY: grip[1] - y, out: owner !== "socket", near: 0 });
      if (owner === "way" && seat !== null) leave();
      [owner, trip] = ["hand", null];
      wake();
    },
    drag(x, y) {
      [hand.x, hand.y] = [x, y];
    },
    drop() {
      if (owner !== "hand") return null;
      if (!hand.out && seat !== null) {
        owner = "socket";
        return seat;
      }
      if (hand.near > 0.35 && goal !== null) {
        [owner, trip] = ["way", { from: pose, time: 0, long: 0.1, out: false }];
        return goal;
      }
      [owner, goal] = ["nobody", null];
      return null;
    },
    plug(n, now) {
      if (!rope || (owner === "socket" && seat === n)) return;
      if (now) {
        leave();
        arrive(n);
        fresh = true;
        return wake();
      }
      if (owner === "nobody") pose = rope.pose();
      const out = owner === "socket";
      leave();
      const [x, y] = hole(n);
      const far = Math.hypot(pose.at[0] - x, pose.at[1] - y);
      [owner, goal, trip] = ["way", n, { from: pose, time: 0, long: Math.min(0.62, 0.3 + far * 0.07), out }];
      wake();
    },
    greet(n) {
      greeted = n;
      wake();
    },
    lean(x, y) {
      [mouse.x, mouse.y] = [x, y];
    },
  };
}
