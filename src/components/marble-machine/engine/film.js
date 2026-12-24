// When what happens in the film. Its measure is T: one T is 240 pictures.
import { along, clamp } from "./math.js";

/** Pictures for one T. */
export const PACE = 240;

/** The last moment of the film. */
export const END = 17.36;

/**
 * How many seconds one T takes, for every tenth of a T. The camera goes slower where there is something to read and never
 * rushes in between. Scrolling and "Let it run" both follow this, so that the film moves evenly with either.
 */
const PACES = [
  3.57, 3.57, 3.57, 3.57, 3.6, 3.71, 3.94, 4.12, 4.03, 3.61, 3.03, 2.64, 2.57, 2.63, 2.66, 2.66, 2.64, 2.62,
  2.62, 2.62, 2.62, 2.63, 2.68, 2.79, 3.07, 3.5, 3.83, 3.85, 3.61, 3.31, 3.05, 2.81, 2.62, 2.63, 3.13, 4.35,
  5.66, 6.06, 5.39, 4.5, 4.04, 3.93, 3.91, 3.91, 3.91, 3.91, 3.91, 3.91, 3.87, 3.75, 3.65, 3.88, 4.55, 5.29,
  5.66, 5.52, 4.99, 4.37, 3.89, 3.58, 3.37, 3.19, 3.04, 2.91, 2.81, 2.73, 2.68, 2.66, 2.66, 2.67, 2.74, 2.94,
  3.27, 3.5, 3.54, 3.65, 4.29, 5.42, 6.25, 6.53, 6.57, 6.57, 6.57, 6.51, 6.19, 5.33, 4.29, 3.66, 3.38, 3.17,
  3.21, 3.85, 4.73, 5.2, 5.32, 5.33, 5.33, 5.33, 5.3, 5.16, 4.87, 4.81, 5.17, 5.5, 5.56, 5.53, 5.52, 5.53,
  5.53, 5.53, 5.55, 5.68, 6.14, 6.83, 7.32, 7.47, 7.41, 6.96, 5.93, 5.22, 5.65, 6.35, 6.62, 6.65, 6.55, 6.08,
  5.1, 4.15, 3.73, 3.64, 3.64, 3.64, 3.64, 3.68, 3.82, 4.08, 4.29, 4.37, 4.38, 4.38, 4.38, 4.38, 4.38, 4.35,
  4.31, 4.28, 4.27, 4.27, 4.27, 4.26, 4.23, 4.07, 3.71, 3.32, 3.1, 2.99, 2.92, 2.84, 2.77, 2.7, 2.65, 2.64,
  2.63, 2.63, 2.63, 2.67, 2.87, 3.42, 4.16, 4.63, 4.78, 4.8, 4.8, 4.8, 4.8,
];

const STEP = 0.1,
  TIMES = [0];
for (let k = 0; k < PACES.length - 1; k++) TIMES.push(TIMES[k] + ((PACES[k] + PACES[k + 1]) / 2) * STEP);

/** How far one has to scroll to a moment: in seconds, as long as it takes when the film runs by itself. */
export function way(T) {
  const x = clamp(T / STEP, 0, PACES.length - 1.001),
    i = Math.floor(x),
    f = x - i;
  return TIMES[i] + (PACES[i] * f + ((PACES[i + 1] - PACES[i]) * f * f) / 2) * STEP;
}

/** The moment that is so far down. */
export function when(far) {
  let a = 0,
    b = END;
  for (let i = 0; i < 28; i++) {
    const T = (a + b) / 2;
    if (way(T) < far) a = T;
    else b = T;
  }
  return b;
}

/** How high the section is, in hundredths of the window. */
export const HEIGHT = Math.round(way(END) * 23) + 100;

/** From when to when each part of the words is there, in the order of PARTS in parts.ts. */
export const WORDS = [
  [-1, 0.84],
  [1.0, 2.62],
  [3.98, 4.9],
  [5.62, 7.2],
  [7.76, 8.46],
  [9.22, 9.97],
  [10.54, 11.3],
  [11.36, 11.76],
  [12.06, 12.54],
  [12.62, 13.5],
  [13.58, 14.31],
  [14.39, 15.14],
  [15.22, 16.74],
  [16.86, 99],
];

/** The moments that the stills show, in the same order. */
export const STILLS = [0.15, 2.05, 4.55, 6.55, 8.25, 9.7, 11.0, 11.68, 12.3, 13.1, 14.05, 14.8, 15.8, 16.75];

/** So large are the pictures, and the upright ones for windows that are higher than wide. */
export const WIDE = { w: 1920, h: 912 };
export const TALL = { w: 1120, h: 1400 };

/** Where Skills begins. */
export const SKILLS = 11.55;

/**
 * Windows that are narrower than the picture cut off its sides. Around this place, as a share of the picture's width,
 * is what has to stay. The words are on its left and need room, so it comes to lie right of the middle of the window.
 */
const MIDDLE = [
  [0, 0.56],
  [1.6, 0.56],
  [3.0, 0.58],
  [3.9, 0.49],
  [4.35, 0.49],
  [5.0, 0.56],
  [5.6, 0.51],
  [7.2, 0.51],
  [7.7, 0.62],
  [8.7, 0.6],
  [9.3, 0.57],
  [10.05, 0.51],
  [10.5, 0.58],
  [10.9, 0.56],
  [11.3, 0.55],
  [11.5, 0.6],
  [11.8, 0.6],
  [12.1, 0.54],
];

const RIGHT = 0.56;

/** At least so much of the width stays. In windows that are nearly square the picture is lower than the window. */
const LEAST = 0.78;

/**
 * Upright pictures have the machine in their lower part, and the words lie above it. For each part of the words: where
 * the machine begins, as a share of the picture's height.
 */
const BELOW = [0.45, 0.38, 0.38, 0.42, 0.4, 0.38, 0.38, 0.36, 0.23, 0.245, 0.245, 0.245, 0.245, 0.25];

/** Tall phones cut off the sides of an upright picture. This is where the middle of their window is, across the picture. */
const CENTRE = [
  [3.9, 0.5],
  [4.2, 0.47],
  [4.7, 0.56],
  [5.2, 0.48],
  [5.75, 0.55],
  [6.2, 0.5],
  [7.7, 0.5],
  [8.1, 0.62],
  [8.35, 0.62],
  [8.65, 0.5],
  [9.2, 0.47],
  [9.6, 0.54],
  [10.1, 0.55],
  [10.4, 0.5],
  [10.65, 0.42],
  [11.0, 0.4],
  [11.25, 0.42],
  [11.55, 0.48],
  [12.0, 0.5],
];

/** So much of the width of an upright picture always stays. */
const BREADTH = 0.66;

/** Windows that are narrower than this get the upright film. The same limit is in the styles and in index.tsx. */
export const UPRIGHT = 5 / 6;

/** Where each part of the words ends, in pixels from the top of the stage. */
export const ends = (stage) =>
  [...stage.querySelectorAll("[data-words]")].map((words) => words.offsetTop + words.offsetHeight);

/** How large an upright picture (w x h) is on a stage (W x H), so that all words have their place above the machine. */
export function upright({ w, h, W, H, ends }) {
  const room = ends.map((y, i) => (H - y - 14) / ((1 - BELOW[i]) * h));
  return Math.max(W / w, Math.min(H / h, W / (w * BREADTH), ...room));
}

/**
 * Which part of a picture (w x h) fills a stage (W x H) whose upper `nav` pixels lie under the menu: left, top,
 * width and height in points of the picture. What lies outside of the picture goes over into the paper.
 * size: how large an upright picture is. It stands on the lower edge.
 */
export function frame({ w, h, W, H, nav, T, size }) {
  if (size) {
    const wide = W / size;
    return [clamp(along(CENTRE, T) * w - wide / 2, 0, w - wide), h - H / size, wide, H / size];
  }
  const k = Math.min(Math.max(W / w, H / h), W / (w * LEAST)),
    wide = W / k,
    high = H / k,
    over = h - high,
    menu = nav / k;
  // Too much height, of the picture or of the window: first goes what lies under the menu, then the same from both sides.
  const top = Math.sign(over) * (Math.min(Math.abs(over), menu) + Math.max(0, Math.abs(over) - menu) / 2);
  return [clamp(along(MIDDLE, T) * w - wide * RIGHT, 0, Math.max(0, w - wide)), top, wide, high];
}

/** Puts the still of one part where the film is or will be, so that nothing jumps when one takes over from the other. */
export function lay(stage, part) {
  const { offsetWidth: W, offsetHeight: H, style } = stage,
    nav = parseFloat(getComputedStyle(stage).getPropertyValue("--nav")) || 0,
    tall = W / H < UPRIGHT,
    { w, h } = tall ? TALL : WIDE,
    size = tall ? upright({ w, h, W, H, ends: ends(stage) }) : 0,
    [left, top, wide, high] = frame({ w, h, W, H, nav, T: STILLS[part], size }),
    k = W / wide;
  style.setProperty("--left", `${-left * k}px`);
  style.setProperty("--top", `${-top * k}px`);
  style.setProperty("--wide", `${w * k}px`);
  style.setProperty("--high", `${h * k}px`);
  // where its upper or lower edge is on the screen, it fades like the film
  const head = top < -1 ? 90 * k : 0,
    foot = top + high > h + 1 ? 30 * k : 0,
    edges = `linear-gradient(transparent, #000 ${head}px calc(100% - ${foot}px), transparent)`;
  style.setProperty("--edges", head || foot ? edges : "none");
}
