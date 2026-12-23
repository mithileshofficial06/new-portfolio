import { cubicBezier } from "motion";

/**
 * The opening shot. The camera starts on the mug, so close that everything behind it is out of focus,
 * and draws back until it has the whole desk.
 *
 * Each piece stands at a depth of its own (`data-deep`), so they shift against each other the way things
 * in a room do. Depths count from the mug backwards, in units of the distance the camera ends at. There
 * every piece is exactly where the photo has it.
 */

/** In ms. The photo takes over right after: --landed in desk-hero.module.css. */
const LENGTH = 3200;

/** It drifts while you look at the mug, never hurries, and takes its time to come to rest. */
const ease = cubicBezier(0.42, 0.02, 0.22, 1);

const STEPS = 100;

/** The mug, in photo pixels: the middle of the print, the table it stands on, and its height. */
const MUG = { x: 769.4, y: 498.4, tall: 76 };

/** "0.8 0.6" in an attribute: from this far back to that far back. 1 is the start of the shot, 0 the end. */
const range = (text?: string) => text?.split(" ").map(Number);

const between = (at: number, from: number, to: number) => {
  const t = Math.min(1, Math.max(0, (at - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/** Starts the shot. `scene` fills the window, and `photo` is where the side view will be in it. */
export function openingShot(scene: HTMLElement, photo: HTMLElement) {
  const { left, top, width: W, height: H } = scene.getBoundingClientRect();
  const plate = photo.getBoundingClientRect();
  const u = plate.width / 2496; // one photo pixel; the plate starts 384 of them to the left
  const x = plate.left - left + (384 + MUG.x) * u;
  const y = plate.top - top + MUG.y * u;

  // At first the mug takes up two fifths of the window's height. The hand and the watch get the room
  // beside it, or on an upright window what is left of it.
  const tall = Math.min(0.41 * H, 0.62 * W);
  const close = Math.max(1.5, tall / (MUG.tall * u));
  const startX = W * (W < H ? 0.4 : 0.295);
  const startY = 0.48 * H + tall / 2;

  // Seen from the camera, all this happens around one point of the window that never moves.
  const stillX = (startX - close * x) / (1 - close);
  const stillY = (startY - close * y) / (1 - close);

  return [...scene.querySelectorAll<HTMLElement>("[data-deep]")].map((piece) => {
    const deep = Number(piece.dataset.deep);
    const comes = range(piece.dataset.comes);
    const goes = range(piece.dataset.goes);
    const box = piece.getBoundingClientRect();

    const frames = Array.from({ length: STEPS + 1 }, (_, i) => {
      const back = 1 - ease(i / STEPS);
      // What is not to be seen yet need not be drawn at that size either.
      const zoom = close ** (comes ? Math.min(back, comes[0]) : back);
      const size = (1 + deep) / (1 / zoom + deep);
      const place = (still: number, axis: number, edge: number) =>
        still + zoom * (axis - still) + size * (edge - axis) - edge;
      return {
        transform: `translate(${place(stillX, x, box.left - left)}px, ${place(stillY, y, box.top - top)}px) scale(${size})`,
        opacity: comes ? between(back, comes[0], comes[1]) : goes ? 1 - between(back, goes[0], goes[1]) : 1,
      };
    });
    return piece.animate(frames, { duration: LENGTH, fill: "both" });
  });
}
