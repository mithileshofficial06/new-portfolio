import { BEZEL_LINE, CABLE, JEWEL, LAMP, type Layout, PIN, PLATE, PLATE_SIZE, type Place, SOCKET, TAIL, THICK } from "./place";

/**
 * The cable: a chain of points with weight that hangs from its outlet in the wall, and the plug at its end,
 * which is heavier and stiff. It moves in small steps, always the same size, whatever the screen does.
 */

export type Vec = Place;

/** Where the plug is: its shoulder, and the way its pin points. */
export type Pose = { at: Vec; to: Vec };

/** So many pieces between the outlet and the plug. */
export const LINKS = 56;

const PACE = 300;
const WEIGHT = 62;
/** How much moving through the air costs, and how much neighbours calm each other. */
const AIR = 0.75;
const CALM = 0.09;
/** How stiff the cable is, and how stiffly it leaves the plug. */
const STIFF = 0.05;
const SLEEVE = 0.3;
/** The plug weighs as much as so many points of the cable. */
const HEAVY = 9;
const LONG = TAIL + PIN;

export type Rope = {
  /** Three numbers for each point: from the outlet to the plug's tail, then the end of the pin. */
  points: Float32Array;
  /** How long the cable is now. More comes out of the wall when somebody pulls, and goes back in again. */
  length: number;
  /** Lets this many seconds go by. With a pose, somebody holds the plug there; without one, it hangs. */
  pass: (seconds: number, held: Pose | null) => void;
  /** Where the plug is. */
  pose: () => Pose;
  /** Pushes the plug, or everything. */
  push: (x: number, y: number, z: number, all?: boolean) => void;
  /** Hangs it straight down again, at rest. */
  rest: () => void;
  /** How quickly its quickest point moves. */
  speed: () => number;
};

const soft = (from: number, to: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/** How far out things reach at this place on the board: the cable rests on the brass, the glass and the plates. */
function top(layout: Layout, x: number, y: number) {
  let high = 0;
  for (const [sx, sy] of layout.spots) {
    const [dx, dy] = [x - sx, y - sy];
    if (Math.abs(dx) > 0.7 || Math.abs(dy) > 0.95) continue;
    const socket = Math.hypot(dx, dy - SOCKET);
    const lamp = Math.hypot(dx, dy - LAMP);
    high = Math.max(
      high,
      0.05 * soft(0.36, 0.29, socket), 0.126 * soft(0.27, 0.19, socket),
      0.064 * soft(BEZEL_LINE[0][0] + 0.06, BEZEL_LINE[0][0] - 0.02, lamp), (JEWEL[1] + JEWEL[2]) * soft(0.13, 0.03, lamp),
      0.034 * soft(0.05, -0.02, Math.max(Math.abs(dx) - PLATE_SIZE[0], Math.abs(dy - PLATE) - PLATE_SIZE[1])),
    );
  }
  return high;
}

export function createRope(anchor: Vec, long: number, layout: Layout): Rope {
  const [TAILS, TIP, MANY] = [LINKS, LINKS + 1, LINKS + 2];
  const p = new Float32Array(MANY * 3);
  const before = new Float32Array(MANY * 3);
  const v = new Float32Array(MANY * 3);
  const calm = new Float32Array(MANY * 3);
  const light = new Float32Array(MANY).fill(1);
  const [wide, high] = [layout.board[0] + CABLE, layout.board[1] + CABLE];

  const rope: Rope = {
    points: p,
    length: long,
    pass,
    pose() {
      const [tail, tip] = [TAILS * 3, TIP * 3];
      const to: Vec = [p[tip] - p[tail], p[tip + 1] - p[tail + 1], p[tip + 2] - p[tail + 2]];
      const far = Math.hypot(...to) || 1;
      const way = to.map((n) => n / far) as Vec;
      return { at: [0, 1, 2].map((k) => p[tail + k] + way[k] * TAIL) as Vec, to: way };
    },
    push(x, y, z, all) {
      for (let i = all ? 1 : TAILS; i < MANY; i++) {
        const share = all ? Math.min(1, i / LINKS) : 1;
        v[i * 3] += x * share;
        v[i * 3 + 1] += y * share;
        v[i * 3 + 2] += z * share;
      }
    },
    rest() {
      for (let i = 0; i < MANY; i++) {
        const down = i <= TAILS ? (rope.length * i) / LINKS : rope.length + LONG;
        p.set([anchor[0], anchor[1] - down, anchor[2]], i * 3);
      }
      v.fill(0);
    },
    speed() {
      let most = 0;
      for (let i = 1; i < MANY; i++) most = Math.max(most, Math.abs(v[i * 3]) + Math.abs(v[i * 3 + 1]) + Math.abs(v[i * 3 + 2]));
      return most;
    },
  };
  rope.rest();

  /** Brings two points to this distance. The lighter one moves more. A soft one only holds them apart. */
  const keep = (i: number, j: number, far: number, gently = 0) => {
    const [a, b] = [i * 3, j * 3];
    const [x, y, z] = [p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]];
    const now = Math.sqrt(x * x + y * y + z * z) || 1e-6;
    const all = light[i] + light[j];
    if (!all) return;
    if (gently && now > far) return;
    const pull = ((now - far) / now / all) * (gently || 1);
    const [m, n] = [pull * light[i], pull * light[j]];
    p[a] += x * m;
    p[a + 1] += y * m;
    p[a + 2] += z * m;
    p[b] -= x * n;
    p[b + 1] -= y * n;
    p[b + 2] -= z * n;
  };

  /** Nothing can be further away from this point than the cable is long. */
  const reach = (from: number, i: number, far: number) => {
    const [a, b] = [from * 3, i * 3];
    const [x, y, z] = [p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]];
    const now = Math.sqrt(x * x + y * y + z * z);
    if (now <= far) return;
    const share = far / now;
    p[b] = p[a] + x * share;
    p[b + 1] = p[a + 1] + y * share;
    p[b + 2] = p[a + 2] + z * share;
  };

  /** The wall, the board and what is on it are in the way. The plug itself knows where it goes. */
  const outside = (i: number) => {
    const a = i * 3;
    if (p[a + 2] < CABLE) p[a + 2] = CABLE;
    const [x, y] = [wide - Math.abs(p[a]), high - Math.abs(p[a + 1])];
    if (x <= 0 || y <= 0 || p[a + 2] > THICK + 0.2 + CABLE) return;
    const above = THICK + CABLE + (i < TAILS - 1 ? top(layout, p[a], p[a + 1]) : 0.02);
    const z = above - p[a + 2];
    if (z <= 0) return;
    if (z < 0.24 || (z < x && z < y)) p[a + 2] = above;
    else if (x < y) p[a] += Math.sign(p[a]) * x;
    else p[a + 1] += Math.sign(p[a + 1]) * y;
  };

  const step = (h: number, held: boolean) => {
    const link = rope.length / LINKS;
    before.set(p);
    const slow = 1 - AIR * h;
    for (let i = 1; i < MANY; i++) {
      if (!light[i]) continue;
      const a = i * 3;
      v[a + 1] -= WEIGHT * h;
      for (let k = 0; k < 3; k++) p[a + k] += (v[a + k] *= slow) * h;
    }
    for (let round = 0; round < 2; round++) {
      for (let i = 0; i < LINKS; i++) keep(i, i + 1, link);
      if (!held) keep(TAILS, TIP, LONG);
      // It does not like to be bent, and least of all right behind the plug.
      for (let i = 1; i < LINKS; i++) {
        const a = i * 3;
        const share = (i > LINKS - 4 ? SLEEVE : STIFF) / (1 + 0.25 * (light[i - 1] + light[i + 1]));
        for (let k = 0; k < 3; k++) {
          const off = (0.5 * (p[a - 3 + k] + p[a + 3 + k]) - p[a + k]) * share;
          p[a + k] += off;
          p[a - 3 + k] -= off * 0.5 * light[i - 1];
          p[a + 3 + k] -= off * 0.5 * light[i + 1];
        }
      }
      if (held) {
        const [tail, tip, last] = [TAILS * 3, TIP * 3, (LINKS - 1) * 3];
        for (let k = 0; k < 3; k++) p[last + k] += (p[tail + k] - ((p[tip + k] - p[tail + k]) / LONG) * link - p[last + k]) * SLEEVE;
      } else keep(LINKS - 3, TIP, LONG + 3 * link, SLEEVE);
    }
    for (let i = 1; i <= LINKS; i++) if (light[i]) reach(0, i, link * i);
    if (held) for (let i = LINKS - 1; i > 0; i--) reach(TAILS, i, link * (LINKS - i));
    else keep(TAILS, TIP, LONG);
    for (let i = 1; i < MANY; i++) if (light[i]) outside(i);

    for (let i = 3; i < MANY * 3; i++) v[i] = (p[i] - before[i]) / h;
    // Small quick wobbles go first.
    calm.set(v);
    for (let i = 1; i < LINKS; i++) for (let k = 0; k < 3; k++) v[i * 3 + k] += CALM * (0.5 * (calm[i * 3 - 3 + k] + calm[i * 3 + 3 + k]) - calm[i * 3 + k]);
  };

  let owed = 0;

  function pass(seconds: number, held: Pose | null) {
    owed = Math.min(owed + seconds * PACE, 16);
    const steps = Math.floor(owed);
    owed -= steps;
    light[0] = 0;
    light[TAILS] = light[TIP] = held ? 0 : 1 / HEAVY;
    if (!steps) return;
    const tail = TAILS * 3;
    const from = Array.from(p.subarray(tail, tail + 6));
    const goal = held && [...held.at.map((n, k) => n - held.to[k] * TAIL), ...held.at.map((n, k) => n + held.to[k] * PIN)];
    for (let i = 1; i <= steps; i++) {
      if (goal) for (let k = 0; k < 6; k++) p[tail + k] = from[k] + ((goal[k] - from[k]) * i) / steps;
      step(1 / PACE, Boolean(held));
      // Whoever lets go gives it the way it was moving.
      if (goal) for (let k = 0; k < 6; k++) v[tail + k] = Math.max(-14, Math.min(14, ((goal[k] - from[k]) / steps) * PACE));
    }
  }

  return rope;
}
