// What everybody does. Nothing here draws: it decides where people go, how fast, and which motion they are in.
import { TAU, clamp, dice, follow, mix, part, smooth, turnTo } from "./math.js";
import { PER } from "./people.js";
import { STEP } from "./shapes.js";

export const PLATFORM = { r: 1.72, top: 0.15 };
export const TIERS = 8;
const LIFT = 1.43; // from one pair of shoulders to the next
const HANDS = 1.98; // how high the platform rides on raised hands
const REACH = { m: 2.037, f: 1.951 }; // how high the fingertips of raised arms are
const CREW = 18; // so many pick it up and set it down
/** Where the feet are of somebody who lifts the rim, from its middle, when it is at height y: outside until it is over the head. */
const FRONT = [0.46, 0.455, 0.45, 0.44, 0.42, 0.39, 0.34, 0.285, 0.24, 0.2, 0, 0];
function rimAt(y) {
  const q = clamp(y / HANDS) * 10,
    k = Math.floor(q),
    front = mix(FRONT[k], FRONT[k + 1], q - k);
  return (y < 0.2 ? 1.78 - 0.7 * y : 1.64 - 0.12 * part(1.68, HANDS, y)) + front;
}

const STAND = 0,
  WANDER = 1,
  FOLLOW = 2,
  CIRCLE = 3,
  TIER = 4;

const TOPS = [
  ["#17171a", 13],
  ["#2b2c30", 11],
  ["#44474d", 9],
  ["#1f2a3d", 10],
  ["#3d4230", 6],
  ["#46342a", 6],
  ["#3f5a76", 7],
  ["#66707b", 6],
  ["#8d8f91", 6],
  ["#a98459", 5],
  ["#c2b9a8", 7],
  ["#e9e5dc", 10],
  ["#f6f4ef", 8],
];
const LOWS = [
  ["#141416", 21],
  ["#26272b", 16],
  ["#1c2433", 11],
  ["#2b3c52", 14],
  ["#48627f", 12],
  ["#5c6065", 8],
  ["#8d7c62", 8],
  ["#b3a994", 5],
  ["#3a2d25", 5],
];
const SKINS = [
  ["#5c3a28", 14],
  ["#784e36", 24],
  ["#926246", 26],
  ["#a87456", 19],
  ["#bc8868", 11],
  ["#cd9b7d", 6],
];

const bytes = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const pack = ([r, g, b]) =>
  Math.round(clamp(r, 0, 255)) * 65536 + Math.round(clamp(g, 0, 255)) * 256 + Math.round(clamp(b, 0, 255));
const lin = (c) => (c / 255) ** 2.2;

export function makeSim({ dots, motions, cast, shapes }) {
  const rnd = dice(20261223);
  const N = dots.count;
  const pick = (list) => {
    let r = rnd() * list.reduce((s, x) => s + x[1], 0);
    for (const [v, w] of list) if ((r -= w) < 0) return v;
    return list[0][0];
  };

  // ---------------------------------------------------------------- who is who
  const f = (n = N) => new Float32Array(n);
  const X = f(),
    Y = f(),
    Z = f(),
    VX = f(),
    VZ = f(),
    TX = f(),
    TZ = f(),
    HEAD = f(),
    FACE = f(),
    CAP = f(),
    OWN = f(),
    LUCK = f(),
    SIZE = f();
  const AX = f(),
    AZ = f(),
    WANT = f(),
    LATE = f(),
    OPEN = f(),
    ALONG = f(),
    LANE = f(),
    HELD = f();
  const JOB = new Uint8Array(N),
    KIND = new Uint8Array(N),
    MATE = new Int32Array(N).fill(-1),
    TIERNO = new Int8Array(N).fill(-1);
  const POSE = new Uint8Array(N),
    GAIT = new Uint8Array(N),
    NOW = new Int16Array(N),
    BEFORE = new Int16Array(N),
    AT = f(),
    WAS = f(),
    IN = f().fill(1);
  const live = new Float32Array((N + 2) * PER); // everybody, then the visitor, then the one at the desk

  const kinds = cast.length - 1; // the last one is Mithilesh
  const ranges = Array.from({ length: kinds }, (_, k) => [
    Math.ceil((k * N) / kinds),
    Math.ceil(((k + 1) * N) / kinds),
  ]);
  const POSES = [
    "idle1",
    "idle2",
    "look",
    "wait",
    "phone",
    "talk",
    "cheer1",
    "cheer2",
    "clap",
    "umbrella",
    "carry",
    "push",
    "link",
  ];
  const P = Object.fromEntries(POSES.map((n, i) => [n, i]));
  const GAITS = ["walk1", "walk2", "walk3", "brisk", "proud"];
  const byId = [];
  for (const m of Object.values(motions)) byId[m.id] = m;
  const table = {};
  for (const sex of "mf") {
    const get = (n) => (motions[`${sex}.${n}`] ?? motions[`${sex}.idle1`]).id;
    table[sex] = {
      pose: POSES.map(get),
      gait: GAITS.map(get),
      stroll: get("stroll"),
      jog: get("jog"),
      run: get("run"),
      rise: get("rise"),
      heave: get("heave"),
      haul: get("haul"),
      reach: REACH[sex],
      grown: HANDS / REACH[sex],
    };
  }
  const SETS = new Array(N);
  for (let k = 0; k < kinds; k++) {
    const tone = cast[k].tone.map(lin);
    for (let i = ranges[k][0]; i < ranges[k][1]; i++) {
      KIND[i] = k;
      SETS[i] = table[cast[k].sex];
      OWN[i] = rnd();
      LUCK[i] = rnd();
      SIZE[i] = 0.95 + rnd() * 0.09;
      GAIT[i] = Math.floor(rnd() * 5);
      const o = i * PER,
        shade = 0.86 + rnd() * 0.28;
      live[o + 8] = pack(bytes(pick(TOPS)).map((c) => c * shade));
      const worn = 0.88 + rnd() * 0.24;
      live[o + 9] = pack(bytes(pick(LOWS)).map((c) => c * worn));
      const want = bytes(pick(SKINS)).map(lin);
      live[o + 10] = pack(want.map((c, j) => clamp((c / tone[j]) * 127.5, 8, 175)));
      live[o + 11] = 0.93 + rnd() * 0.14;
    }
  }
  const calm = (i) =>
    LUCK[i] < 0.34
      ? P.idle1
      : LUCK[i] < 0.62
        ? P.idle2
        : LUCK[i] < 0.76
          ? P.look
          : LUCK[i] < 0.92
            ? P.wait
            : P.phone;
  const glad = (i) => (LUCK[i] < 0.36 ? P.cheer1 : LUCK[i] < 0.66 ? P.cheer2 : P.clap);

  // ---------------------------------------------------------------- the platform, and Mithilesh on it
  const dais = { x: 0, y: 0, z: 0, vx: 0, vz: 0, tiltX: 0, tiltZ: 0, tower: 0, ride: 0 };
  const me = {
    now: motions["me.type"],
    at: 0,
    before: motions["me.type"],
    was: 0,
    blend: 1,
    since: 9,
    next: 0,
  };
  const spot = { r: 0 };
  const SLOT = f().fill(-1); // where round the rim, plus 1, for those who are lifting
  let crew = [],
    ready = 0,
    underfoot = 0;
  const you = { x: 40, z: 30, vx: 0, vz: 0, head: 0, seen: 0, at: 0, now: 0, before: 0, was: 0, blend: 1 };
  const wave = { t: -99, x: 0, z: 0 };
  let clock = 0,
    act = 0,
    first = true,
    beat = 0;

  const { face, big } = shapes;

  function stroll(i, far, keep) {
    let x, z;
    do {
      const a = rnd() * TAU,
        r = Math.sqrt(rnd()) * far;
      x = Math.cos(a) * r;
      z = Math.sin(a) * r * 0.86;
    } while (Math.hypot(x, z) < keep);
    TX[i] = x;
    TZ[i] = z;
  }
  const reset = (i) => {
    WANT[i] = 0;
    LATE[i] = 0;
    MATE[i] = -1;
    POSE[i] = calm(i);
  };

  /** Gives everybody a place, so that as few as possible have to cross. */
  function send(list, places, hurry, then) {
    const n = Math.min(list.length, places.length);
    const who = list.slice(0, n).sort((a, b) => X[a] - X[b]);
    const where = places.slice(0, n).sort((a, b) => a[0] - b[0]);
    const strip = Math.ceil(Math.sqrt(n) * 1.15);
    for (let k = 0; k < n; k += strip) {
      const w = who.slice(k, k + strip).sort((a, b) => Z[a] - Z[b]),
        t = where.slice(k, k + strip).sort((a, b) => a[1] - b[1]);
      w.forEach((i, j) => {
        const p = t[j];
        TX[i] = p[0] + (rnd() - 0.5) * 0.12;
        TZ[i] = p[1] + (rnd() - 0.5) * 0.12;
        JOB[i] = STAND;
        CAP[i] = clamp(Math.hypot(p[0] - X[i], p[1] - Z[i]) / (hurry * (0.8 + 0.35 * OWN[i])), 2.2, 26);
        then?.(i, p);
      });
    }
  }
  const everybody = Array.from({ length: N }, (_, i) => i);
  const shuffled = () => {
    const a = everybody.slice();
    for (let i = N - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };

  /** Whoever is nearest to each place round the rim comes to lift. */
  function team() {
    const turn = rnd() * TAU,
      r = rimAt(dais.y);
    for (let j = 0; j < CREW; j++) {
      const a = (turn + (j / CREW) * TAU) % TAU,
        x = dais.x + Math.sin(a) * r,
        z = dais.z + Math.cos(a) * r;
      let best = -1,
        least = 1e9;
      for (let i = 0; i < N; i++) {
        if (SLOT[i] >= 0 || TIERNO[i] >= 0) continue;
        const q = (X[i] - x) ** 2 + (Z[i] - z) ** 2;
        if (q < least) {
          least = q;
          best = i;
        }
      }
      SLOT[best] = a + 1;
      HELD[best] = 0;
      crew.push(best);
    }
    ready = 0;
  }
  function dismiss() {
    for (const i of crew) {
      SLOT[i] = -1;
      if (act === 5) {
        reset(i);
        JOB[i] = STAND;
        TX[i] = X[i];
        TZ[i] = Z[i];
        VX[i] = VZ[i] = 0;
      }
    }
    crew = [];
  }

  /** Strolling about: alone, in twos, and in small groups that stand and talk. */
  function mill(list, far, keep) {
    let k = 0;
    while (k < list.length) {
      const i = list[k],
        kind = rnd();
      reset(i);
      if (kind < 0.055 && k + 3 < list.length) {
        const n = 2 + Math.floor(rnd() * 3);
        stroll(i, far * 0.95, keep + 2);
        const cx = TX[i],
          cz = TZ[i],
          turn = rnd() * TAU,
          r = 0.42 + n * 0.09;
        for (let j = 0; j < n; j++) {
          const q = list[k + j],
            a = turn + (j / n) * TAU + (rnd() - 0.5) * 0.5;
          reset(q);
          TX[q] = cx + Math.sin(a) * r;
          TZ[q] = cz + Math.cos(a) * r;
          FACE[q] = a + Math.PI;
          JOB[q] = STAND;
          POSE[q] = rnd() < 0.55 ? P.talk : rnd() < 0.5 ? P.wait : P.idle2;
          CAP[q] = 1.5;
        }
        k += n;
      } else if (kind < 0.09) {
        stroll(i, far * 0.95, keep + 1);
        JOB[i] = STAND;
        FACE[i] = rnd() * TAU;
        POSE[i] = rnd() < 0.5 ? P.phone : P.look;
        CAP[i] = 1.3;
        k++;
      } else {
        stroll(i, far, keep);
        JOB[i] = WANDER;
        CAP[i] = 0.95 + OWN[i] * 0.75;
        k++;
        if (kind < 0.26 && k < list.length) {
          const q = list[k++];
          reset(q);
          JOB[q] = FOLLOW;
          MATE[q] = i;
          ALONG[q] = (rnd() < 0.5 ? -1 : 1) * (0.62 + rnd() * 0.12);
          GAIT[q] = GAIT[i];
          CAP[q] = CAP[i] + 0.5;
          stroll(q, far, keep);
        }
      }
    }
  }
  const FAR = 60 * big;

  const shows = {
    1() {
      mill(shuffled(), FAR, 3.4);
      if (!first)
        for (let i = 0; i < N; i++)
          CAP[i] = Math.max(CAP[i], Math.min(5, Math.hypot(TX[i] - X[i], TZ[i] - Z[i]) / 4));
    },
    2() {
      const all = shuffled(),
        { places } = shapes.year;
      send(all.slice(0, places.length), places, 1.7, (i) => {
        reset(i);
        FACE[i] = (rnd() - 0.5) * 0.7;
      });
      outskirts(all.slice(places.length), shapes.year);
    },
    3() {
      // the tower first, then everybody else pressed round it in rings with a few gaps, like the petals of a flower
      const all = shuffled()
        .filter((i) => SLOT[i] < 0)
        .sort((a, b) => X[a] ** 2 + Z[a] ** 2 - X[b] ** 2 - Z[b] ** 2);
      let k = 0;
      for (let t = 0; t < TIERS; t++) {
        const n = Math.round((TAU * tierR(t)) / 0.53),
          who = all
            .slice(k, k + n)
            .map((i) => [Math.atan2(X[i], Z[i]), i])
            .sort((a, b) => a[0] - b[0]);
        k += n;
        // round the ring in the same order as they stand now, turned so that the way is short
        let off = 0;
        who.forEach(([a], j) => (off += (a - (j / n) * TAU) / n));
        who.forEach(([, i], j) => {
          reset(i);
          JOB[i] = TIER;
          TIERNO[i] = t;
          ALONG[i] = (j / n) * TAU + off;
          HELD[i] = 0;
          CAP[i] = 8;
        });
      }
      const rest = all.slice(k).concat(crew),
        places = [];
      for (let r = tierR(TIERS - 1) + 0.75; places.length < rest.length; r += 0.6) {
        const n = Math.floor((TAU * r) / 0.54);
        for (let j = 0; j < n; j++) {
          const a = (j / n) * TAU,
            gap = Math.abs((((a / TAU) * 12 + 0.5) % 1) - 0.5) * (TAU / 12) * r;
          if (r > 5.5 && gap < 0.42) continue;
          places.push([Math.sin(a) * r, Math.cos(a) * r, r]);
        }
      }
      send(rest, places, 1.8, (i, p) => {
        reset(i);
        FACE[i] = Math.atan2(-p[0], -p[1]);
        const q = rnd();
        POSE[i] =
          p[2] < tierR(TIERS - 1) + 1.6
            ? P.push
            : q < 0.34
              ? P.clap
              : q < 0.5
                ? P.cheer1
                : q < 0.62
                  ? P.cheer2
                  : q < 0.74
                    ? P.phone
                    : calm(i);
      });
    },
    4() {
      const all = shuffled(),
        { places } = shapes.ask;
      ask = all.slice(0, places.length);
      others = all.slice(places.length);
      bang = false;
      send(ask, places, 1.6, (i) => {
        reset(i);
        FACE[i] = (rnd() - 0.5) * 0.7;
      });
      outskirts(others, shapes.ask);
    },
    5() {
      const places = [],
        g = 0.62,
        R = Math.sqrt((N * g * g * 0.866) / Math.PI) * 1.02;
      for (let r = -60; r <= 60; r++)
        for (let c = -70; c <= 70; c++) {
          const x = (c + (r & 1) * 0.5) * g,
            z = r * g * 0.866;
          const r1 = Math.hypot(x, z);
          if (r1 < R && (r1 < 1.2 || r1 > 1.95)) places.push([x, z]);
        } // the ring between is where the crew stands
      send(shuffled(), places, 1.4, (i, p) => {
        reset(i);
        FACE[i] = Math.atan2(-p[0], -p[1]);
      });
    },
    6() {
      const places = Array.from({ length: N }, (_, k) => [
        (dots.raw[k * 3] / 2) * STEP - face.w / 2 + face.x,
        dots.raw[k * 3 + 1] * 0.866 * STEP - face.h / 2 + face.z,
        dots.raw[k * 3 + 2] / 255,
      ]);
      send(everybody.slice(), places, 1.5, (i, p) => {
        reset(i);
        TX[i] = p[0];
        TZ[i] = p[1];
        FACE[i] = (rnd() - 0.5) * 0.5;
        WANT[i] = p[2];
        LATE[i] = clock + 1.15 + Math.hypot(p[0], p[1]) * 0.015 + OWN[i] * 0.25;
      });
    },
    7() {
      // rings that turn against each other
      const rings = [];
      let left = N;
      for (let r = 6.6, k = 0; left > 0; k++, r += k % 4 === 0 ? 2.3 : 0.86) {
        const n = Math.min(left, Math.floor((TAU * r) / 0.84));
        rings.push([r, n, Math.floor(k / 4) % 2 ? -1 : 1]);
        left -= n;
      }
      const places = [];
      for (const [r, n, way] of rings)
        for (let j = 0; j < n; j++) {
          const a = ((j + rnd() * 0.5) / n) * TAU - Math.PI;
          places.push([Math.sin(a) * r, Math.cos(a) * r, a, (r + (rnd() - 0.5) * 0.3) * way]);
        }
      send(everybody.slice(), places, 1.5, (i, p) => {
        reset(i);
        JOB[i] = CIRCLE;
        ALONG[i] = p[2];
        LANE[i] = p[3];
      });
    },
  };
  let ask = [],
    others = [],
    bang = false;
  const tierR = (t) => 1.5 + t * 0.21;

  function edges({ points: c }) {
    const n = c.length,
      out = new Float32Array(n * 4);
    let area = 0;
    for (let e = 0; e < n; e++) {
      const a = c[e],
        b = c[(e + 1) % n];
      area += a[0] * b[1] - b[0] * a[1];
    }
    for (let e = 0; e < n; e++) {
      const a = c[e],
        b = c[(e + 1) % n],
        l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
        w = Math.sign(area);
      out.set([a[0], a[1], (-(b[1] - a[1]) / l) * w, ((b[0] - a[0]) / l) * w], e * 4);
    }
    return out;
  }
  const inside = (x, z, c, least = -1.5) => {
    for (let e = 0; e < c.length; e += 4)
      if ((x - c[e]) * c[e + 2] + (z - c[e + 1]) * c[e + 3] < least) return false;
    return true;
  };
  let around = null,
    keepOff = null,
    covered = 0; // covered: how many people stand where the words are going to be
  /** Whether the straight way from here to the aim leads over the words. */
  function blocked(i, clear) {
    for (let t = 0.2; t < 1.01; t += 0.2)
      if (inside(mix(X[i], TX[i], t), mix(Z[i], TZ[i], t), clear, -0.5)) return true;
    return false;
  }
  /** Another aim, one that can be reached without walking over the words. */
  function elsewhere(i, clear) {
    OWN[i] = (OWN[i] * 97) % 1;
    for (let k = 0; k < 12; k++) {
      if (act === 1) stroll(i, FAR, 3.4);
      else if (around) {
        const t = rnd() * TAU,
          q = 1.02 + rnd() * 0.6;
        TX[i] = around[0] + Math.cos(t) * around[2] * q;
        TZ[i] = around[1] + Math.sin(t) * around[3] * q;
      }
      if (!inside(TX[i], TZ[i], clear) && !blocked(i, clear)) return;
    }
  }

  /** Whoever stands in the place of the coming words leaves first. */
  function hurry(clear) {
    if (clear)
      for (let i = 0; i < N; i++)
        if (JOB[i] !== TIER && inside(X[i], Z[i], clear)) CAP[i] = clamp(CAP[i] * 1.9, 7, 30);
  }

  /** Whoever is not needed walks about further out. */
  function outskirts(list, s) {
    const a = Math.max(s.wide * 0.62, 34),
      b = Math.max((s.down - s.up) * 0.66, 32),
      mz = (s.up + s.down) / 2;
    around = [s.centre, mz, a, b];
    list.forEach((i) => {
      reset(i);
      const t = rnd() * TAU,
        q = 1.02 + rnd() * 0.75;
      TX[i] = s.centre + Math.cos(t) * a * q;
      TZ[i] = mz + Math.sin(t) * b * q;
      JOB[i] = WANDER;
      if (keepOff && inside(TX[i], TZ[i], keepOff)) elsewhere(i, keepOff);
      CAP[i] = clamp(Math.hypot(TX[i] - X[i], TZ[i] - Z[i]) / 1.9, 1, 11);
    });
  }

  // ---------------------------------------------------------------- neighbours, so that nobody walks through anybody
  const CELL = 0.8,
    SIDE = 200,
    half = (SIDE * CELL) / 2;
  const starts = new Int32Array(SIDE * SIDE + 1),
    sorted = new Int32Array(N),
    cellOf = new Int32Array(N);
  function sortCells() {
    starts.fill(0);
    for (let i = 0; i < N; i++) {
      const c =
        clamp(((X[i] + half) / CELL) | 0, 0, SIDE - 1) +
        clamp(((Z[i] + half) / CELL) | 0, 0, SIDE - 1) * SIDE;
      cellOf[i] = c;
      starts[c + 1]++;
    }
    for (let c = 0; c < SIDE * SIDE; c++) starts[c + 1] += starts[c];
    const fillAt = starts.slice();
    for (let i = 0; i < N; i++) sorted[fillAt[cellOf[i]]++] = i;
  }

  // ---------------------------------------------------------------- the crowd seen as a map: how packed each spot is
  const MAP = 128,
    AREA = 160,
    dense = new Float32Array(MAP * MAP),
    soft = new Float32Array(MAP * MAP),
    density = new Uint8Array(MAP * MAP);
  function packed() {
    dense.fill(0);
    const s = MAP / AREA;
    for (let i = 0; i < N; i++) {
      if (Y[i] > 0.7) continue;
      const u = (X[i] + AREA / 2) * s - 0.5,
        v = (Z[i] + AREA / 2) * s - 0.5,
        a = Math.floor(u),
        b = Math.floor(v),
        fu = u - a,
        fv = v - b;
      if (a < 0 || b < 0 || a > MAP - 2 || b > MAP - 2) continue;
      const o = b * MAP + a;
      dense[o] += (1 - fu) * (1 - fv);
      dense[o + 1] += fu * (1 - fv);
      dense[o + MAP] += (1 - fu) * fv;
      dense[o + MAP + 1] += fu * fv;
    }
    const per = 1 / s ** -2; // people per square metre
    for (let y = 1; y < MAP - 1; y++)
      for (let x = 1; x < MAP - 1; x++) {
        const o = y * MAP + x;
        soft[o] = dense[o] * 0.4 + (dense[o - 1] + dense[o + 1] + dense[o - MAP] + dense[o + MAP]) * 0.15;
      }
    for (let o = 0; o < soft.length; o++) density[o] = Math.min(255, soft[o] * per * 56);
  }

  // ---------------------------------------------------------------- one moment
  /** @param want what the scroll asks for: { act, tower 0..1, bang, ride 0..1, near } */
  function step(dt, want, camera, pointer) {
    clock += dt;
    beat++;
    // the edges of the floor under the words: a point on each and the way in from it
    const clear = want.clear ? edges(want.clear) : null,
      way = want.clear?.way,
      ragged = clamp(camera.eye[1] * 0.09, 0.8, 7);
    keepOff = clear;
    if (want.act !== act) {
      const from = act;
      act = want.act;
      if (from === 3) for (let i = 0; i < N; i++) if (JOB[i] === TIER) HELD[i] = Math.max(HELD[i], 0);
      shows[act]();
      first = false;
      hurry(clear);
      me.since = 0;
    }
    if (act === 4 && want.bang !== bang) {
      bang = want.bang;
      const { places } = bang ? shapes.say : shapes.ask,
        list = bang ? shuffledOf(ask) : ask;
      send(list.slice(0, places.length), places, 1.15, (i) => {
        reset(i);
        FACE[i] = (rnd() - 0.5) * 0.7;
      });
      outskirts(list.slice(places.length), bang ? shapes.say : shapes.ask);
      hurry(clear);
    }

    // the tower grows with the scroll and is quickly gone when it is over
    const goal = act === 3 ? want.tower * TIERS : 0;
    dais.tower += clamp((goal - dais.tower) * 6 * dt, -9 * dt, 5.5 * dt);
    if (Math.abs(goal - dais.tower) < 0.004) dais.tower = goal;
    const T = dais.tower,
      up = (t) => smooth(clamp(T - t));
    const stand = Array.from({ length: TIERS + 1 }, () => 0);
    for (let t = TIERS - 1; t > 0; t--) stand[t - 1] = stand[t] + LIFT * up(t);
    if (T < 0.01 && act !== 3)
      for (let i = 0; i < N; i++)
        if (TIERNO[i] >= 0) {
          TIERNO[i] = -1;
          HELD[i] = 0;
        }

    // a ring of people picks it up, whoever is under it passes it along, and a ring of people sets it down again
    if (act === 5 && T < 0.01) {
      if (dais.ride === 1) {
        if (crew.length) dismiss();
      } else {
        if (!crew.length) team();
        if ((!underfoot && ready > CREW - 2) || clockIn(5) > 3)
          dais.ride = Math.min(1, dais.ride + dt / 0.95);
      }
    } else if (dais.ride > 0) {
      if (!crew.length) team();
      if (Math.hypot(dais.x, dais.z) < 0.2 && (!underfoot || clockIn(act) > 1.8))
        dais.ride = Math.max(0, dais.ride - dt / 0.8);
    } else if (crew.length) dismiss();
    const aloft = act === 5 && dais.ride === 1,
      lifting = crew.length > 0;
    {
      const a = want.ride * TAU,
        px = aloft ? 1.6 * Math.sin(a) + 0.9 * Math.sin(clockIn(5) * 0.45) : 0,
        pz = aloft ? 1.3 * (Math.cos(a) - 1) + 0.7 * Math.sin(clockIn(5) * 0.33) : 0;
      const lx = px - dais.x,
        lz = pz - dais.z,
        l = Math.hypot(lx, lz) + 1e-6,
        v = Math.min(aloft ? 2.8 : 4.5, l * 3),
        k = follow(dt, 0.2);
      if (aloft || dais.ride > 0) {
        dais.vx += ((lx / l) * v - dais.vx) * k;
        dais.vz += ((lz / l) * v - dais.vz) * k;
        dais.x += dais.vx * dt;
        dais.z += dais.vz * dt;
      } else {
        dais.x *= 1 - k;
        dais.z *= 1 - k;
        dais.vx = dais.vz = 0;
      }
    }
    const sway = Math.max(dais.ride, 0.32 * smooth(clamp(T / 2)));
    dais.y =
      Math.max(stand[0] + HANDS * up(0), HANDS * smooth(dais.ride)) +
      sway * (0.035 * Math.sin(clock * 2.3) + 0.02 * Math.sin(clock * 3.7 + 1));
    dais.tiltX =
      sway * (0.03 * Math.sin(clock * 1.7) + 0.012 * Math.sin(clock * 3.1)) +
      clamp(dais.vz * 0.006, -0.05, 0.05) * dais.ride;
    dais.tiltZ =
      sway * (0.028 * Math.sin(clock * 1.35 + 2) + 0.012 * Math.sin(clock * 2.9)) -
      clamp(dais.vx * 0.006, -0.05, 0.05) * dais.ride;
    spot.r +=
      ((act === 4 && T < 0.4 && clockIn(4) > 0.45 ? shapes.dot : 0) - spot.r) *
      follow(dt, act === 4 ? 0.5 : 0.16);

    // the visitor, as somebody in the crowd
    const g = pointer.on ? pointer.place : null,
      there = g && act !== 6 && Math.abs(g[0]) < 90 && Math.abs(g[1]) < 90;
    you.seen += ((there && want.you ? 1 : 0) - you.seen) * follow(dt, 0.2);
    if (there) {
      const dx = g[0] - you.x,
        dz = g[1] - you.z,
        d = Math.hypot(dx, dz) || 1,
        v = Math.min(d * 4, 30),
        k = follow(dt, 0.1);
      you.vx += ((dx / d) * v - you.vx) * k;
      you.vz += ((dz / d) * v - you.vz) * k;
      you.x += you.vx * dt;
      you.z += you.vz * dt;
    } else {
      you.vx *= 0.9;
      you.vz *= 0.9;
    }
    const yv = Math.hypot(you.vx, you.vz),
      room = act === 1 || act === 7 ? 1.9 : 2.3;

    sortCells();
    const quick = follow(dt, 0.14),
      low = camera.eye[1] < 3.2,
      ex = camera.eye[0],
      ez = camera.eye[2];
    const free = aloft,
      edge = lifting ? 2.75 : Math.max(2.25, T > 0.05 ? tierR(Math.min(T, TIERS - 1)) + 0.6 : 0); // nobody is kept away from the platform while it is carried
    const spread = act === 3 ? 0.38 * Math.max(0, TIERS - 1 - T) : 0; // the crowd closes in as the tower grows
    const tx = Math.sin(dais.tiltX),
      tz = Math.sin(dais.tiltZ),
      slant = (x, z) => x * tz - z * tx; // how much higher or lower the platform is there
    let set1 = 0,
      below = 0;
    for (let i = 0; i < N; i++) {
      const job = JOB[i],
        tier = TIERNO[i];
      if (tier >= 0) {
        holdTier(i, tier, dt, stand, T, slant);
        continue;
      }
      if (SLOT[i] >= 0) {
        if (holdRim(i, dt, slant)) set1++;
        continue;
      }
      if (job === CIRCLE) {
        const r = Math.abs(LANE[i]),
          way = Math.sign(LANE[i]);
        ALONG[i] += (way * 1.22 * dt) / r;
        TX[i] = Math.sin(ALONG[i]) * r;
        TZ[i] = Math.cos(ALONG[i]) * r;
      } else if (job === FOLLOW) {
        const m = MATE[i],
          c = Math.cos(HEAD[m]),
          s = Math.sin(HEAD[m]);
        TX[i] = X[m] + c * ALONG[i];
        TZ[i] = Z[m] - s * ALONG[i];
      }
      let gx = TX[i],
        gz = TZ[i];
      if (spread && job === STAND) {
        const q = 1 + spread / Math.hypot(gx, gz);
        gx *= q;
        gz *= q;
      }
      if (lifting && !free && job === STAND && Math.hypot(gx - dais.x, gz - dais.z) < edge) {
        const ax = X[i] - dais.x,
          az = Z[i] - dais.z,
          q = (edge + 0.2 + OWN[i] * 0.5) / (Math.hypot(ax, az) + 1e-4);
        gx = dais.x + ax * q;
        gz = dais.z + az * q;
      } // whose place is under it waits beside it
      let dx = gx - X[i],
        dz = gz - Z[i],
        d = Math.hypot(dx, dz) + 1e-5;
      if (job === WANDER && d < 1.4) {
        if (act === 1) stroll(i, FAR, 3.4);
        else {
          const t = Math.atan2(TZ[i], TX[i]) + 0.12 + OWN[i] * 0.2,
            r = Math.hypot(TX[i], TZ[i]);
          TX[i] = Math.cos(t) * r;
          TZ[i] = Math.sin(t) * r;
        }
        CAP[i] = 0.95 + OWN[i] * 0.75;
      }
      let v = Math.min(CAP[i], d * (job === FOLLOW ? 2.4 : job === WANDER ? 2.1 : 3.3));
      if (v > 7 && camera.eye[1] < 9)
        v = Math.min(v, 6.5 + Math.max(0, Math.hypot(X[i] - ex, Z[i] - ez) - 11) * 1.1); // nobody rushes past the camera like a car
      let wx = (dx / d) * v,
        wz = (dz / d) * v;
      // make way: for each other, for the desk, for the visitor and for the camera
      if (job === CIRCLE ? d > 0.9 : job !== STAND || d > 1.2) {
        if ((i & 1) === (beat & 1)) {
          let ox1 = 0,
            oz1 = 0;
          const c = cellOf[i],
            cx = c % SIDE,
            cz = (c / SIDE) | 0;
          if (cx > 0 && cz > 0 && cx < SIDE - 1 && cz < SIDE - 1) {
            for (let q = -1; q < 2; q++)
              for (let k = starts[c + q * SIDE - 1], e = starts[c + q * SIDE + 2]; k < e; k++) {
                const j = sorted[k];
                if (j === i) continue;
                const ax = X[i] - X[j],
                  az = Z[i] - Z[j],
                  dd = ax * ax + az * az;
                if (dd < 0.46 && dd > 1e-6) {
                  const l = Math.sqrt(dd),
                    p = ((0.68 - l) / 0.68) * 2.4;
                  ox1 += (ax / l) * p;
                  oz1 += (az / l) * p;
                }
              }
          }
          AX[i] = ox1;
          AZ[i] = oz1;
        }
        wx += AX[i];
        wz += AZ[i];
      }
      const kx = X[i] - dais.x,
        kz = Z[i] - dais.z,
        keep = Math.hypot(kx, kz) + 1e-4;
      if (!free && keep < 9) {
        const sp0 = Math.hypot(VX[i], VZ[i]);
        if (sp0 > 0.5) {
          const ux = VX[i] / sp0,
            uz = VZ[i] / sp0,
            along = -(kx * ux + kz * uz);
          if (along > 0) {
            const cx = kx + ux * along,
              cz = kz + uz * along,
              miss = Math.hypot(cx, cz) + 1e-4;
            if (miss < 3.0) {
              const p = ((3.0 - miss) / 3.0) * sp0 * 1.5 * (1 - along / 9);
              wx += (cx / miss) * p;
              wz += (cz / miss) * p;
            }
          }
        }
      }
      if (keep < 2.0) below++;
      if (!free && keep < edge) {
        const p = Math.min((edge - keep) * 7, lifting ? 5.5 : 99);
        wx += (kx / keep) * p;
        wz += (kz / keep) * p;
      }
      if (act === 4 && keep < shapes.dot + 1.2) {
        // they leave the dot before it turns red, and go round it, not over it
        const nx = kx / keep,
          nz = kz / keep,
          into = -(wx * nx + wz * nz);
        if (into > 0) {
          const side = dx * nz - dz * nx < 0 ? -1 : 1;
          wx += (nx + side * nz) * into;
          wz += (nz - side * nx) * into;
        }
        const p = Math.min(Math.max(0, shapes.dot + 0.8 - keep) * 5, 7.5);
        wx += nx * p;
        wz += nz * p;
      }
      if (clear && (act === 1 || job === WANDER)) {
        // the crowd makes room for the words
        let least = 1e9,
          ox1 = 0,
          oz1 = 0;
        for (let e = 0; e < clear.length; e += 4) {
          const q = (X[i] - clear[e]) * clear[e + 2] + (Z[i] - clear[e + 1]) * clear[e + 3];
          if (q < least) {
            least = q;
            ox1 = clear[e + 2];
            oz1 = clear[e + 3];
          }
        }
        const near = 1.2 + OWN[i] * ragged; // everybody keeps a distance of their own, so that no line can be seen
        if (least > -near) {
          const p = Math.min(least + near, 3) * 1.6;
          if (way && least > 0) {
            const q = p * (covered > 12 ? 2.6 : 1.4);
            wx += way[0] * q;
            wz += way[1] * q;
          } else {
            const q = act === 1 ? p : p * 1.6,
              into = Math.max(0, wx * ox1 + wz * oz1);
            wx -= ox1 * (q + into);
            wz -= oz1 * (q + into);
          }
          if (job === WANDER && ((i + beat) & 15) === 0 && (inside(TX[i], TZ[i], clear) || blocked(i, clear)))
            elsewhere(i, clear);
        }
      }
      if (you.seen > 0.1) {
        const ax = X[i] - you.x,
          az = Z[i] - you.z,
          q = Math.hypot(ax, az) + 1e-4;
        if (q < room) {
          const p = (room - q) * 5.5;
          wx += (ax / q) * p;
          wz += (az / q) * p;
        }
      }
      if (low && act === 1) {
        const ax = X[i] - ex,
          az = Z[i] - ez,
          q = Math.hypot(ax, az) + 1e-4;
        if (q < 2.1) {
          const p = (2.1 - q) * 7;
          wx += (ax / q) * p;
          wz += (az / q) * p;
        }
        if (want.near > 0.02) {
          // and leave the view of the desk open
          const lx = dais.x - ex,
            lz = dais.z - ez,
            L = Math.hypot(lx, lz),
            t = clamp((ax * lx + az * lz) / (L * L)),
            nx = ax - lx * t,
            nz = az - lz * t,
            w = Math.hypot(nx, nz) + 1e-4,
            r = mix(1.25, 1.9, t);
          if (t > 0 && w < r) {
            const p = (r - w) * 4 * want.near;
            wx += (nx / w) * p;
            wz += (nz / w) * p;
          }
        }
      }
      VX[i] += (wx - VX[i]) * quick;
      VZ[i] += (wz - VZ[i]) * quick;
      X[i] += VX[i] * dt;
      Z[i] += VZ[i] * dt;
      if (!free && act !== 6 && dais.ride === 0) {
        const ax = X[i] - dais.x,
          az = Z[i] - dais.z,
          q = Math.hypot(ax, az);
        if (q < 2.02 && q > 0.01) {
          X[i] = dais.x + (ax / q) * 2.02;
          Z[i] = dais.z + (az / q) * 2.02;
        }
      }
      const sp = Math.hypot(VX[i], VZ[i]),
        still = sp < (NOW[i] === SETS[i].stroll ? 0.22 : 0.4);
      const open = WANT[i] > 0 && clock > LATE[i] && sp < 1.5;
      OPEN[i] += ((open ? WANT[i] : 0) - OPEN[i]) * follow(dt, open ? 0.2 : 0.1);

      // where to look, and what to do with one's arms
      let look = still ? (job === STAND ? FACE[i] : HEAD[i]) : Math.atan2(VX[i], VZ[i]),
        pose = POSE[i],
        lift = 0;
      if (act === 5) {
        look = still ? Math.atan2(-kx, -kz) : look;
        const ahead = Math.hypot(kx - dais.vx * 0.35, kz - dais.vz * 0.35);
        pose =
          aloft && (ahead < 2.5 || (ahead < 3.6 && LUCK[i] < 0.7))
            ? P.carry
            : dais.ride > 0.02 && (ahead < 9 || OWN[i] < 0.4)
              ? glad(i)
              : POSE[i];
        if (pose === P.carry && keep < 2.1)
          lift = clamp(dais.y + slant(kx, kz) - SETS[i].reach * SIZE[i], -0.3, 0.14); // the hands touch it from below
      }
      if (spread > 0.5 && pose === P.push) pose = glad(i);
      if (open || OPEN[i] > 0.05) pose = P.umbrella;
      const hit = clock - wave.t - Math.hypot(X[i] - wave.x, Z[i] - wave.z) / 26;
      if (hit > 0 && hit < 0.9 && hit < clock - wave.t) pose = glad(i) === P.clap ? P.cheer2 : glad(i);
      if (act === 2 && want.hold) {
        const s = (((clockIn(2) - 2.2) / 5.2) % 1) * 1.7 - 0.35,
          u = (X[i] - shapes.year.centre) / shapes.year.wide + 0.5;
        if (clockIn(2) > 2.2 && Math.abs(u - s) < 0.075) pose = P.carry;
      }
      Y[i] = Y[i] > 0.4 ? Y[i] - 9 * dt : Y[i] + (lift - Y[i]) * follow(dt, 0.08);
      HEAD[i] += turnTo(HEAD[i], look) * follow(dt, still ? 0.22 : 0.11);
      const set = SETS[i],
        next = still
          ? set.pose[pose]
          : sp < 0.86
            ? set.stroll
            : sp < 1.8
              ? set.gait[GAIT[i]]
              : sp < 2.7
                ? set.jog
                : set.run;
      animate(i, next, still ? 1 : clamp(sp / byId[next].speed, 0.55, 2.3), dt);
      put(i);
    }

    ready = set1;
    underfoot = below;
    covered = 0;
    if (clear) for (let i = 0; i < N; i++) if (inside(X[i], Z[i], clear, 0.4)) covered++;

    // Mithilesh
    if (want.near > 0.88 && clock > me.next) {
      me.next = clock + 13;
      play(me, "me.wave");
    } // and again for whoever stays
    if (want.near < 0.1) me.next = 0;
    if (me.now.once && me.at >= me.now.frames - 2) play(me, "me.type");
    if (!me.now.once)
      play(
        me,
        aloft
          ? "me.cheer"
          : act === 3 && T > TIERS - 0.6
            ? "me.cheer"
            : act === 4 && !bang
              ? "me.think"
              : "me.type",
      );
    me.at = me.now.once ? Math.min(me.at + dt * 60, me.now.frames - 1) : (me.at + dt * 60) % me.now.frames;
    me.was = (me.was + dt * 60) % me.before.frames;
    me.blend = Math.min(1, me.blend + dt / 0.35);

    // the visitor
    if (yv > 0.3) you.head += turnTo(you.head, Math.atan2(you.vx, you.vz)) * follow(dt, 0.1);
    const ys = table[cast[youKind].sex],
      yn = yv < 0.35 ? ys.pose[P.idle1] : yv < 1.9 ? ys.gait[0] : ys.run;
    if (yn !== you.now) {
      you.before = you.now;
      you.was = you.at;
      you.now = yn;
      you.at = 0;
      you.blend = 0;
    }
    you.at = (you.at + dt * 60 * (yv < 0.35 ? 1 : clamp(yv / byId[yn].speed, 0.6, 2.4))) % byId[yn].frames;
    you.blend = Math.min(1, you.blend + dt / 0.25);
    live.set(
      [
        you.x,
        0,
        you.z,
        you.head,
        byId[you.now].first + Math.floor(you.at),
        byId[you.before].first + Math.floor(you.was % byId[you.before].frames),
        you.blend,
        1.1 * smooth(clamp(you.seen * 1.3)),
        pack([250, 248, 243]),
        pack([236, 233, 226]),
        pack([110, 104, 98]),
        1,
        0,
        0,
        0,
        0,
      ],
      N * PER,
    );
    const o = (N + 1) * PER,
      m0 = me.before,
      k0 = me.blend;
    live[o] = 0.4;
    live[o + 1] = 0.15;
    live[o + 3] = -Math.PI / 2;
    live[o + 4] = me.now.first + Math.floor(me.at);
    live[o + 5] = m0.first + Math.min(m0.frames - 1, Math.floor(me.was));
    live[o + 6] = smooth(k0);
    live[o + 7] = 1;
    live[o + 10] = 127 * 65536 + 127 * 256 + 127;
    live[o + 11] = 1;
    packed();
  }
  const youKind = cast.findIndex((c) => c.name === "Male_Adult_08");
  const shuffledOf = (list) => {
    const a = list.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  const entered = {};
  function clockIn(k) {
    if (entered.act !== act) {
      entered.act = act;
      entered.t = clock;
    }
    return act === k ? clock - entered.t : 0;
  }
  function play(who, name) {
    const m = motions[name] ?? motions["me.type"];
    if (who.now === m) return;
    who.before = who.now;
    who.was = who.at;
    who.now = m;
    who.at = 0;
    who.blend = 0;
  }

  function animate(i, next, rate, dt) {
    if (next !== NOW[i] && IN[i] > 0.55) {
      const m = byId[next],
        o = byId[NOW[i]];
      BEFORE[i] = NOW[i];
      WAS[i] = AT[i];
      NOW[i] = next;
      IN[i] = 0;
      AT[i] = m.speed && o.speed ? (AT[i] / o.frames) * m.frames : m.once ? 0 : OWN[i] * m.frames; // steps stay in step
    }
    const m = byId[NOW[i]],
      o = byId[BEFORE[i]];
    AT[i] = (AT[i] + dt * 60 * (NOW[i] === next ? rate : 1)) % m.frames;
    WAS[i] = (WAS[i] + dt * 60) % o.frames;
    IN[i] = Math.min(1, IN[i] + dt / 0.26);
  }

  /** One of the people the tower is made of. The top ones lift the platform. */
  function holdTier(i, t, dt, stand, T, slant) {
    const u = clamp(T - t),
      late = t - T,
      r =
        (t === 0 ? rimAt(HANDS * smooth(u)) : tierR(t)) +
        (late < 0 ? 0 : t === 0 ? 0 : 0.35 + 0.45 * Math.min(late, 1) + 0.32 * Math.max(0, late - 1)); // whose turn it is not yet waits further out
    const tx = Math.sin(ALONG[i]) * r,
      tz = Math.cos(ALONG[i]) * r,
      dx = tx - X[i],
      dz = tz - Z[i],
      d = Math.hypot(dx, dz) + 1e-5;
    const sp = d < 0.35 ? d * 6 : Math.min(CAP[i], d * 3.4),
      here = d < 0.55,
      set = SETS[i];
    X[i] += (dx / d) * Math.min(sp * dt, d);
    Z[i] += (dz / d) * Math.min(sp * dt, d);
    if (!here && T < 1 && Math.hypot(X[i], Z[i]) < 2.45) {
      const b = Math.atan2(X[i], Z[i]),
        w = b + ((turnTo(b, ALONG[i]) < 0 ? -1 : 1) * sp * dt) / 2.45;
      X[i] = Math.sin(w) * 2.45;
      Z[i] = Math.cos(w) * 2.45;
    } // round the platform, not over it
    HELD[i] += ((here ? 1 : 0) - HELD[i]) * follow(dt, 0.12);
    SIZE[i] += (set.grown - SIZE[i]) * follow(dt, 0.4);
    Y[i] = (stand[t] + (t === 0 ? slant(X[i], Z[i]) * smooth(u) : 0)) * smooth(clamp(HELD[i]));
    HEAD[i] += turnTo(HEAD[i], here ? Math.atan2(-X[i], -Z[i]) : Math.atan2(dx, dz)) * follow(dt, 0.12);
    if (!here) animate(i, set.run, 1.6, dt);
    else if (late > 0.4) animate(i, set.pose[glad(i)], 1, dt);
    else if (u >= 0.999) animate(i, set.pose[t === 0 ? P.carry : P.link], 1, dt);
    else {
      const id = t === 0 ? set.heave : set.rise,
        m = byId[id];
      animate(i, id, 0, dt);
      if (NOW[i] === id) AT[i] = smooth(u) * (m.frames - 1);
    }
    put(i);
  }

  /** One of those who pick the platform up, carry it home and set it down. Says whether this one has a grip. */
  function holdRim(i, dt, slant) {
    const a = SLOT[i] - 1,
      set = SETS[i],
      q = clamp(dais.y / HANDS),
      high = dais.ride === 1,
      r = rimAt(dais.y),
      v = Math.hypot(dais.vx, dais.vz);
    const dx = dais.x + Math.sin(a) * r - X[i],
      dz = dais.z + Math.cos(a) * r - Z[i],
      d = Math.hypot(dx, dz) + 1e-5,
      here = d < 0.4,
      go = Math.min(d, (d < 0.5 ? d * 9 : Math.min(9.5, d * 5)) * dt);
    X[i] += (dx / d) * go + (here ? dais.vx * dt : 0);
    Z[i] += (dz / d) * go + (here ? dais.vz * dt : 0);
    HELD[i] += ((here ? 1 : 0) - HELD[i]) * follow(dt, 0.12);
    SIZE[i] += (set.grown - SIZE[i]) * follow(dt, 0.3);
    const kx = X[i] - dais.x,
      kz = Z[i] - dais.z;
    Y[i] += ((here ? slant(kx, kz) * q : 0) - Y[i]) * follow(dt, 0.06);
    HEAD[i] +=
      turnTo(
        HEAD[i],
        !here ? Math.atan2(dx, dz) : high && v > 0.8 ? Math.atan2(dais.vx, dais.vz) : Math.atan2(-kx, -kz),
      ) * follow(dt, 0.1);
    if (!here) animate(i, set.run, 1.7, dt);
    else if (high)
      animate(
        i,
        v > 0.8 ? set.haul : set.pose[P.carry],
        v > 0.8 ? clamp(v / byId[set.haul].speed, 0.6, 1.9) : 1,
        dt,
      );
    else {
      animate(i, set.heave, 0, dt);
      if (NOW[i] === set.heave) AT[i] = q * (byId[set.heave].frames - 1);
    }
    put(i);
    return HELD[i] > 0.6;
  }

  function put(i) {
    const o = i * PER,
      m = byId[NOW[i]],
      b = byId[BEFORE[i]];
    live[o] = X[i];
    live[o + 1] = Y[i];
    live[o + 2] = Z[i];
    live[o + 3] = HEAD[i];
    live[o + 4] = m.first + Math.min(m.frames - 1, Math.floor(AT[i]));
    live[o + 5] = b.first + Math.min(b.frames - 1, Math.floor(WAS[i]));
    live[o + 6] = smooth(IN[i]);
    live[o + 7] = SIZE[i];
    live[o + 14] = OPEN[i];
  }

  shows[1]();
  for (let i = 0; i < N; i++) {
    X[i] = TX[i];
    Z[i] = TZ[i];
    if (JOB[i] === WANDER) stroll(i, FAR, 3.4);
    HEAD[i] = JOB[i] === STAND ? FACE[i] : Math.atan2(TX[i] - X[i], TZ[i] - Z[i]);
    NOW[i] = BEFORE[i] = SETS[i].pose[POSE[i]];
    AT[i] = OWN[i] * byId[NOW[i]].frames;
  }
  act = 1;
  first = false;
  entered.act = 1;
  entered.t = 0;

  /** Before anybody looks: nobody stands under the first words, and everybody is already on the way. */
  function settle(c) {
    const clear = edges(c),
      gone = [];
    for (let i = 0; i < N; i++) if (inside(X[i], Z[i], clear) || inside(TX[i], TZ[i], clear)) gone.push(i);
    for (const i of gone)
      if (JOB[i] !== FOLLOW) {
        const ax = X[i],
          az = Z[i];
        elsewhere(i, clear);
        if (inside(ax, az, clear)) {
          X[i] = TX[i];
          Z[i] = TZ[i];
        } else if (JOB[i] === STAND) {
          X[i] = TX[i];
          Z[i] = TZ[i];
        }
        if (JOB[i] === WANDER) elsewhere(i, clear);
        else FACE[i] = rnd() * TAU;
      }
    for (let i = 0; i < N; i++) {
      if (JOB[i] === FOLLOW) {
        const m = MATE[i],
          c = Math.cos(HEAD[m]),
          s = Math.sin(HEAD[m]);
        X[i] = X[m] + c * ALONG[i];
        Z[i] = Z[m] - s * ALONG[i];
        HEAD[i] = HEAD[m];
      }
    }
  }

  /** Somebody clicked there: a wave of raised arms goes out from it. */
  const cheer = (x, z) => {
    wave.x = x;
    wave.z = z;
    wave.t = clock;
  };
  return {
    cheer,
    settle,
    N,
    kinds,
    ranges,
    live,
    step,
    dais,
    me,
    you,
    youKind,
    spot,
    wave,
    density,
    MAP,
    AREA,
    shapes,
    face,
    big,
    get act() {
      return act;
    },
    get covered() {
      return covered;
    },
    get clock() {
      return clock;
    },
    raw: { X, Y, Z, KIND, OPEN, JOB, TX, TZ, CAP, VX, VZ },
  };
}
