// The camera's one long take, and what the crowd is asked to do at each point of the scroll.
import { clamp, mix, part, rad, smooth } from "./math.js";

export const LENGTH = 8.3;

/** A smooth line through points (x rising), which never swings past any of them. Gives the value at x. */
function through(T, v) {
  const n = T.length,
    d = [],
    m = [];
  for (let i = 0; i < n - 1; i++) d.push((v[i + 1] - v[i]) / (T[i + 1] - T[i]));
  m.push(d[0]);
  for (let i = 1; i < n - 1; i++) {
    const a = d[i - 1],
      b = d[i],
      h0 = T[i] - T[i - 1],
      h1 = T[i + 1] - T[i];
    m.push(a * b <= 0 ? 0 : (3 * (h0 + h1)) / ((2 * h1 + h0) / a + (h1 + 2 * h0) / b));
  }
  m.push(d[n - 2]);
  return (x) => {
    x = clamp(x, T[0], T[n - 1]);
    let i = 0;
    while (i < n - 2 && x > T[i + 1]) i++;
    const h = T[i + 1] - T[i],
      t = (x - T[i]) / h;
    return (
      v[i] * (1 + 2 * t) * (1 - t) ** 2 +
      m[i] * h * t * (1 - t) ** 2 +
      v[i + 1] * t * t * (3 - 2 * t) +
      m[i + 1] * h * t * t * (t - 1)
    );
  };
}

/** How far one scrolls for each stretch of the film, in hundredths of the window's height: more where there is something to read. The height of .crowd in the styles is their sum + 100. */
const WAY = [
  [0, 0],
  [0.6, 55],
  [1.18, 55],
  [1.62, 95],
  [2.02, 45],
  [2.84, 110],
  [3.17, 32],
  [4.1, 88],
  [4.36, 26],
  [5.42, 95],
  [5.74, 45],
  [6.48, 80],
  [6.96, 50],
  [7.54, 82],
  [7.8, 32],
  [LENGTH, 95],
];
const SCROLL = WAY.map(
    (
      (sum) =>
      ([, h]) =>
        (sum += h)
    )(0),
  ),
  FILM = WAY.map(([s]) => s),
  ALL = SCROLL[SCROLL.length - 1];
/** From how much of the section has been scrolled (0 to 1) to the point of the film, and back. */
export const filmAt = (
  (f) => (share) =>
    f(share * ALL)
)(through(SCROLL, FILM));
export const shareAt = (s) => {
  let a = 0,
    b = 1;
  for (let k = 0; k < 40; k++) {
    const c = (a + b) / 2;
    if (filmAt(c) < s) a = c;
    else b = c;
  }
  return (a + b) / 2;
};
export const HEIGHT = ALL + 100;

/** Which scene the crowd is in. */
export const actAt = (s) =>
  s < 1.64 ? 1 : s < 2.86 ? 2 : s < 4.12 ? 3 : s < 5.44 ? 4 : s < 6.5 ? 5 : s < 7.54 ? 6 : 7;

/** When the words are on, in the order they are in on the page. */
export const WORDS = [
  [-1, 0.6],
  [1.18, 1.62],
  [2.02, 2.84],
  [3.17, 4.1],
  [4.36, 5.42],
  [5.74, 6.48],
  [6.96, 7.54],
  [7.8, 99],
];

export const wantAt = (s) => ({
  act: actAt(s),
  near: smooth(part(0.72, 1.18, s)) * (1 - part(1.62, 1.7, s)),
  tower: part(2.97, 3.86, s),
  bang: s > 4.93,
  ride: part(5.62, 6.52, s),
  hold: s > 2.1 && s < 2.8,
  you: s < 0.62 || (s > 1.95 && s < 2.8) || (s > 4.4 && s < 5.4) || s > 7.7,
});

const KEYS = ["x", "y", "z", "yaw", "pitch", "far", "fov", "sx", "sy", "blur", "sharp", "round", "high"];

/**
 * at: what is looked at. yaw 0 stands on the +z side; pitch looks down. dist: metres away, or fit: [wide, high, share of the width, share of the height].
 * sun: [from where, how high], in degrees; from where: 0 is behind the camera of yaw 0, -90 is from the left.
 * sx, sy: where in the picture that point sits, -1 to 1. The picture is what is below the menu, which is `top` pixels high. blur: strength of the lens. sharp: metres in front of (-) or behind the point where it is sharp.
 */
export function makeFilm(shapes, W, H, top = 0) {
  const aspect = W / H,
    inner = (H - top) / H,
    tall = aspect < 0.8,
    { year, ask, dot, big, face } = shapes;
  const keys = [];
  const key = (s, k) => {
    let far = k.whole ? k.dist : k.dist / inner;
    if (k.fit) {
      const t = 2 * Math.tan(rad(k.fov) / 2),
        [w, h, a, b] = k.fit;
      far = Math.max(w / (a * t * aspect), h / (b * t * inner));
    }
    const [x, y, z] = k.at;
    keys.push({
      s,
      x,
      y,
      z,
      yaw: k.yaw,
      pitch: k.pitch,
      far: Math.log(far),
      fov: k.fov,
      sx: k.sx ?? 0,
      sy: k.whole ? k.sy : (k.sy ?? 0) * inner - top / H,
      blur: k.blur ?? 0,
      sharp: k.sharp ?? 0,
      round: k.sun[0],
      high: k.sun[1],
    });
  };
  const wide = tall ? 0 : 1; // on a phone the words are above and the picture is in the middle
  const back = clamp(1.98 / aspect, 1, 1.7); // at the desk: far enough away for the greeting to stay clear of the red platform
  // 1 from above, then down among the people, to the desk
  key(-0.1, {
    sun: [-126, 41],
    at: [0, 0.6, 0],
    yaw: -30,
    pitch: 34,
    dist: tall ? 46 : 40,
    fov: 30,
    sx: 0.3 * wide,
    sy: tall ? -0.2 : 0.02,
    blur: 52,
  });
  key(0.42, {
    sun: [-124, 42],
    at: [0, 0.6, 0],
    yaw: -22,
    pitch: 32,
    dist: tall ? 42 : 34,
    fov: 30,
    sx: 0.3 * wide,
    sy: tall ? -0.2 : 0.02,
    blur: 50,
  });
  key(0.72, {
    sun: [-122, 41],
    at: [0, 1.25, 0],
    yaw: -32,
    pitch: 11,
    dist: 19,
    fov: 34,
    sx: 0.14 * wide,
    sy: 0,
    blur: 28,
  });
  key(0.95, {
    sun: [-118, 40],
    at: [0, 1.35, 0],
    yaw: -40,
    pitch: 2.5,
    dist: 10.5,
    fov: 38,
    sx: 0.16 * wide,
    sy: -0.02,
    blur: 19,
  });
  key(1.2, {
    sun: [-112, 38],
    at: [0.1, 1.08, 0],
    yaw: -42,
    pitch: 5,
    dist: tall ? 5.7 : 3.75 * back,
    fov: 36,
    sx: tall ? 0.09 : 0.31,
    sy: tall ? -0.16 : 0.02,
    blur: 15,
  });
  key(1.6, {
    sun: [-110, 38],
    at: [0.1, 1.08, 0],
    yaw: -28,
    pitch: 6,
    dist: tall ? 5.8 : 3.65 * back,
    fov: 36,
    sx: tall ? 0.09 : 0.34,
    sy: tall ? -0.16 : 0.02,
    blur: 15,
  });
  // 2 up over the year
  const yz = (year.up + year.down) / 2,
    yw = year.wide + 6,
    yh = (year.down - year.up) * 0.9 + 4;
  key(1.82, { sun: [-116, 37], at: [2, 0.8, 1], yaw: -20, pitch: 34, dist: 26, fov: 34, blur: 24 });
  key(2.14, {
    sun: [-126, 37],
    at: [year.centre, 0, yz],
    yaw: -7,
    pitch: 57,
    fit: [yw, yh, 0.9, tall ? 0.5 : 0.58],
    fov: 30,
    sy: tall ? -0.12 : -0.17,
    blur: 34,
  });
  key(2.8, {
    sun: [-130, 35],
    at: [year.centre, 0, yz],
    yaw: 6,
    pitch: 62,
    fit: [yw, yh, tall ? 0.98 : 0.92, tall ? 0.5 : 0.585],
    fov: 30,
    sy: tall ? -0.12 : -0.19,
    blur: 34,
  });
  // 3 the tower, from its foot to its top
  key(3.0, {
    sun: [-134, 33],
    at: [0, 1.6, 0],
    yaw: 24,
    pitch: 24,
    dist: tall ? 18 : 14,
    fov: 36,
    sx: 0.28 * wide,
    sy: tall ? -0.3 : -0.2,
    blur: 15,
  });
  key(3.2, {
    sun: [-137, 32],
    at: [0, 2.9, 0],
    yaw: 18,
    pitch: 6.5,
    dist: tall ? 24 : 15.5,
    fov: 38,
    sx: 0.3 * wide,
    sy: tall ? -0.3 : -0.24,
    blur: 13,
  });
  key(3.34, {
    sun: [-138, 31],
    at: [0, 3.6, 0],
    yaw: 12,
    pitch: 5,
    dist: tall ? 26 : 16.5,
    fov: 38,
    sx: 0.3 * wide,
    sy: tall ? -0.3 : -0.22,
    blur: 13,
  });
  key(3.66, {
    sun: [-142, 30],
    at: [0, 6.6, 0],
    yaw: -14,
    pitch: 4,
    dist: tall ? 34 : 22,
    fov: 38,
    sx: 0.3 * wide,
    sy: tall ? -0.24 : -0.1,
    blur: 12,
  });
  key(4.06, {
    sun: [-140, 32],
    at: [0, 8.8, 0],
    yaw: -42,
    pitch: 13,
    dist: tall ? 34 : 19.5,
    fov: 38,
    sx: 0.3 * wide,
    sy: tall ? -0.2 : 0.06,
    blur: 14,
  });
  // 4 a question, then the answer
  const ah = -ask.up + dot,
    az = (ask.up + dot) / 2;
  key(4.44, {
    sun: [-128, 42],
    at: [ask.centre * 0.6, 0, az],
    yaw: -13,
    pitch: 60,
    fit: [ask.wide, ah * 0.9 + 6, tall ? 0.8 : 0.45, tall ? 0.56 : 0.86],
    fov: 30,
    sx: 0.36 * wide,
    sy: tall ? -0.2 : -0.04,
    blur: 22,
  });
  key(5.4, {
    sun: [-122, 44],
    at: [ask.centre * 0.4, 0, az],
    yaw: 9,
    pitch: 64,
    fit: [ask.wide, ah * 0.9 + 6, tall ? 0.8 : 0.45, tall ? 0.56 : 0.88],
    fov: 30,
    sx: 0.36 * wide,
    sy: tall ? -0.2 : -0.04,
    blur: 22,
  });
  // 5 on everybody's hands
  key(5.56, {
    sun: [-120, 42],
    at: [0, 1.2, -2],
    yaw: 24,
    pitch: 40,
    dist: tall ? 40 : 30,
    fov: 34,
    sx: 0.3 * wide,
    sy: tall ? -0.22 : -0.1,
    blur: 20,
  });
  key(5.72, {
    sun: [-118, 40],
    at: [0, 2.75, 0],
    yaw: 30,
    pitch: 10,
    dist: tall ? 14 : 9.6,
    fov: 40,
    sx: 0.24 * wide,
    sy: -0.16,
    blur: 16,
  });
  key(6.08, {
    sun: [-114, 37],
    at: [0, 2.9, 0],
    yaw: -14,
    pitch: 5,
    dist: tall ? 12 : 7.6,
    fov: 40,
    sx: 0.26 * wide,
    sy: tall ? -0.12 : -0.16,
    blur: 16,
  });
  key(6.46, {
    sun: [-112, 37],
    at: [0, 2.9, 0],
    yaw: -52,
    pitch: 4,
    dist: tall ? 12 : 7.4,
    fov: 40,
    sx: 0.26 * wide,
    sy: tall ? -0.12 : -0.16,
    blur: 16,
  });
  // 6 far enough back
  const fx = face.x,
    fz = face.z;
  key(6.64, {
    sun: [-115, 42],
    at: [0, 1.6, 0],
    yaw: -48,
    pitch: 32,
    dist: tall ? 22 : 16,
    fov: 38,
    sx: 0.28 * wide,
    sy: tall ? -0.24 : -0.12,
    blur: 16,
  });
  key(6.8, {
    sun: [-120, 52],
    at: [fx * 0.35, 0, fz * 0.35],
    yaw: -26,
    pitch: 64,
    dist: (tall ? 88 : 62) * big,
    fov: 31,
    sx: 0.32 * wide,
    sy: tall ? -0.23 : -0.06,
    blur: 8,
  });
  key(6.98, {
    sun: [-124, 60],
    at: [fx, 0, fz],
    yaw: -3,
    pitch: 87,
    fit: [face.w, face.h, tall ? 0.92 : 0.56, tall ? 0.62 : 0.89],
    fov: 26,
    sx: 0.34 * wide,
    sy: tall ? -0.22 : -0.05,
    blur: 0,
  });
  key(7.5, {
    sun: [-124, 60],
    at: [fx, 0, fz],
    yaw: 1,
    pitch: 88.5,
    fit: [face.w, face.h, tall ? 0.94 : 0.58, tall ? 0.63 : 0.92],
    fov: 26,
    sx: 0.34 * wide,
    sy: tall ? -0.22 : -0.05,
    blur: 0,
  });
  // 7 back in the middle, everybody round, all of it on clean paper, so that what comes next can follow
  // the whole disc between these edges of the window: left, top, right, bottom, as shares of it
  const disc = (yaw, pitch, fov, [l, t, r, b]) => {
    const R = shapes.rings + 1,
      f = 1 / Math.tan(rad(fov) / 2),
      cy = Math.cos(rad(yaw)),
      sy = Math.sin(rad(yaw)),
      cp = Math.cos(rad(pitch)),
      sp = Math.sin(rad(pitch));
    let dist = 90,
      box;
    for (let k = 0; k < 12; k++) {
      box = [9, 9, -9, -9];
      for (let i = 0; i < 48; i++)
        for (const y of [0, 1.8]) {
          const a = (i / 48) * 6.2832,
            x = Math.sin(a) * R,
            z = Math.cos(a) * R,
            side = x * cy - z * sy,
            to = x * sy + z * cy,
            w = dist - (to * cp + y * sp),
            u = (side * f) / aspect / w,
            v = ((y * cp - to * sp) * f) / w;
          box = [Math.min(box[0], u), Math.min(box[1], v), Math.max(box[2], u), Math.max(box[3], v)];
        }
      dist *= Math.max((box[2] - box[0]) / 2 / (r - l), (box[3] - box[1]) / 2 / (b - t)) ** 0.9;
    }
    return {
      whole: true,
      at: [0, 0, 0],
      yaw,
      pitch,
      fov,
      dist,
      sx: l + r - 1 - (box[0] + box[2]) / 2,
      sy: 1 - t - b - (box[1] + box[3]) / 2,
    };
  };
  const room = tall ? [0.02, 0.36, 0.98, 0.97] : [0.37, top / H + 0.03, 0.985, 0.955];
  key(7.86, { sun: [-140, 34], ...disc(12, 56, 28, room), blur: 20 });
  key(8.4, { sun: [-150, 26], ...disc(34, 45, 28, room), blur: 20 });

  // smooth through every key
  const lines = KEYS.map((c) => [
    c,
    through(
      keys.map((k) => k.s),
      keys.map((k) => k[c]),
    ),
  ]);
  const at = (s) => Object.fromEntries(lines.map(([c, f]) => [c, f(s)]));

  /** Everything the renderer needs to know about the camera. */
  return (s, clock, dais, lean, k = at(s)) => {
    const far = Math.exp(k.far),
      hand = clamp(1 - (far - 6) / 22);
    // it goes with the desk when that is carried, and is never quite still
    const ride = part(5.5, 5.75, s) * (1 - part(6.46, 6.75, s));
    const along = (tall ? 1 : 0.85) * ride,
      x = k.x + dais.x * along + 0.03 * hand * Math.sin(clock * 0.61),
      z = k.z + dais.z * along,
      y = Math.max(0.05, k.y + 0.02 * hand * Math.sin(clock * 0.83 + 1));
    const yaw = rad(
        k.yaw +
          1.5 *
            Math.sin(clock * 0.13) *
            (1 - hand * 0.5) *
            (1 - part(6.6, 6.9, s) * (1 - part(7.5, 7.7, s))) +
          lean[0] * 4,
      ),
      p = rad(
        Math.max(
          1,
          k.pitch +
            0.6 * Math.sin(clock * 0.17 + 2) -
            lean[1] * 1.6 * (1 - part(6.7, 6.95, s) * (1 - part(7.5, 7.7, s))),
        ),
      );
    const cy = Math.cos(yaw),
      sy = Math.sin(yaw),
      cp = Math.cos(p),
      sp = Math.sin(p);
    const eye = [x + far * cp * sy, y + far * sp, z + far * cp * cy];
    if (eye[1] < 0.35) eye[1] = 0.35;
    const right = [cy, 0, -sy],
      back = [cp * sy, sp, cp * cy],
      up = [
        back[1] * right[2] - back[2] * right[1],
        back[2] * right[0] - back[0] * right[2],
        back[0] * right[1] - back[1] * right[0],
      ];
    const f = 1 / Math.tan(rad(k.fov) / 2),
      near = Math.max(0.12, far * 0.02),
      end = Math.max(260, far * 3),
      d = (a) => -(a[0] * eye[0] + a[1] * eye[1] + a[2] * eye[2]);
    const lens = [f / aspect, f],
      A = -(end + near) / (end - near),
      B = (-2 * end * near) / (end - near),
      m = new Float32Array(16);
    for (let c = 0; c < 4; c++) {
      const r = c < 3 ? right[c] : d(right),
        u = c < 3 ? up[c] : d(up),
        b = c < 3 ? back[c] : d(back);
      m[c * 4] = lens[0] * r - k.sx * b;
      m[c * 4 + 1] = lens[1] * u - k.sy * b;
      m[c * 4 + 2] = A * b + (c === 3 ? B : 0);
      m[c * 4 + 3] = -b;
    }
    const low = 1 - part(10, 26, eye[1]);
    const sa = rad(k.round),
      sh = rad(k.high),
      sun = [Math.sin(sa) * Math.cos(sh), Math.sin(sh), Math.cos(sa) * Math.cos(sh)];
    return {
      sun,
      view: m,
      eye,
      look: [x, y, z],
      away: far,
      lens,
      near,
      far: end,
      focus: Math.max(0.5, far + k.sharp),
      blur: k.blur * (H / 900) * 0.5,
      haze: [mix(150, 26, low) + far * 0.6, mix(280, 74, low) + far * 0.9],
      right,
      up,
      back,
      shift: [k.sx, k.sy],
      pitch: p,
    };
  };
}

/** Where a point of the square is on the screen, in pixels, and how far away. */
export function project(m, [x, y, z], W, H) {
  const w = m[3] * x + m[7] * y + m[11] * z + m[15];
  return [
    (((m[0] * x + m[4] * y + m[8] * z + m[12]) / w) * 0.5 + 0.5) * W,
    (0.5 - ((m[1] * x + m[5] * y + m[9] * z + m[13]) / w) * 0.5) * H,
    w,
  ];
}

/** The point on the floor (or at another height) under a point of the screen. */
export function ground(cam, px, py, W, H, height = 0) {
  const nx = (px / W) * 2 - 1 - cam.shift[0],
    ny = 1 - (py / H) * 2 - cam.shift[1],
    a = nx / cam.lens[0],
    b = ny / cam.lens[1];
  const d = [0, 1, 2].map((k) => cam.right[k] * a + cam.up[k] * b - cam.back[k]);
  if (d[1] > -0.004) return null;
  const t = (height - cam.eye[1]) / d[1];
  return [cam.eye[0] + d[0] * t, cam.eye[2] + d[2] * t];
}
