import type { StaticImageData } from "next/image";

import css from "./desk-hero.module.css";
import { Photo, sizesOf } from "./photo";
import chair211 from "./photos/piece-chair-211.webp";
import chair376 from "./photos/piece-chair-376.webp";
import chair502 from "./photos/piece-chair-502.webp";
import chair711 from "./photos/piece-chair-711.webp";
import computer112 from "./photos/piece-computer-112.webp";
import computer200 from "./photos/piece-computer-200.webp";
import computer267 from "./photos/piece-computer-267.webp";
import computer378 from "./photos/piece-computer-378.webp";
import desk1248 from "./photos/piece-desk-1248.webp";
import desk2496 from "./photos/piece-desk-2496.webp";
import desk3536 from "./photos/piece-desk-3536.webp";
import me332 from "./photos/piece-me-332.webp";
import me592 from "./photos/piece-me-592.webp";
import me790 from "./photos/piece-me-790.webp";
import me1119 from "./photos/piece-me-1119.webp";
import chairSoft from "./photos/piece-chair-soft.webp";
import meSoft from "./photos/piece-me-soft.webp";
import mug from "./photos/piece-mug.webp";
import mugHalf from "./photos/piece-mug-half.webp";
import shadow from "./photos/piece-shadow.webp";
import wall from "./photos/piece-wall-832.webp";

type Piece = {
  name: string;
  /** Where it belongs, in photo pixels: left, top, width, height. */
  box: [number, number, number, number];
  files: StaticImageData[];
  /** For the opening shot, see shot.ts: how far behind the mug it stands, and when it comes and goes. */
  deep: number;
  comes?: string;
  goes?: string;
};

/**
 * The side view cut into what it is made of, back to front, by hero-concepts/tools/desk-pieces.py. For
 * the close-up on the mug there are also the chair and me out of focus, and the mug with the hand and
 * the watch four times and twice as large: those come from desk-closeup.py. Both print the boxes.
 */
const PIECES: Piece[] = [
  { name: "shadow", box: [84.71, 762.35, 1327.06, 317.65], files: [shadow], deep: 0.06 },
  {
    name: "chair",
    box: [609.18, 391.76, 501.88, 637.42],
    files: [chair211, chair376, chair502, chair711],
    deep: 0.16,
    comes: "0.62 0.5",
  },
  { name: "chair-soft", box: [585.18, 367.76, 549.88, 685.42], files: [chairSoft], deep: 0.16, goes: "0.48 0.12" },
  {
    name: "me",
    box: [306.35, 80.47, 789.89, 984],
    files: [me332, me592, me790, me1119],
    deep: 0,
    comes: "0.8 0.66",
  },
  { name: "me-soft", box: [288, 62.12, 826.59, 1020.7], files: [meSoft], deep: 0, goes: "0.64 0.34" },
  { name: "table", box: [-384, 494.12, 2496, 35.29], files: [desk1248, desk2496, desk3536], deep: 0 },
  {
    name: "monitor",
    box: [93.18, 167.29, 266.82, 338.12],
    files: [computer112, computer200, computer267, computer378],
    deep: -0.03,
  },
  // The mug stays until the soft picture is gone, because that one has no mug and no hand in it. Half
  // way there is a smaller one: shrunk too far, the watch would flicker.
  { name: "mug-half", box: [705.88, 419.29, 341.65, 110.12], files: [mugHalf], deep: 0, goes: "0.34 0.16" },
  { name: "mug", box: [705.88, 419.29, 341.65, 110.12], files: [mug], deep: 0, goes: "0.68 0.56" },
];

function Cutout({ box: [x, y, w, h], files, deep, comes, goes }: Piece) {
  const usual = files[Math.max(0, files.length - 2)];
  return (
    // eslint-disable-next-line @next/next/no-img-element -- resized ahead of time, see photo.tsx
    <img
      className={css.piece}
      data-deep={deep}
      data-comes={comes}
      data-goes={goes}
      src={usual.src}
      srcSet={files.map((file) => `${file.src} ${file.width}w`).join(", ")}
      // Twice what they end up as: on the way there the camera is closer.
      sizes={sizesOf(w * 2)}
      width={usual.width}
      height={usual.height}
      alt=""
      fetchPriority="high"
      draggable={false}
      style={{ "--x": x, "--y": y, "--w": w, "--h": h } as React.CSSProperties}
    />
  );
}

/**
 * The side view. The camera starts on the mug and draws back past the pieces, see shot.ts. Then the whole
 * photo takes over from them, and that is the picture the clip starts on.
 */
export function Pieces({ onWhole }: { onWhole: () => void }) {
  return (
    <div className={css.photo}>
      <div className={`${css.plate} ${css.side}`}>
        {/* eslint-disable-next-line @next/next/no-img-element -- 2 kB */}
        <img src={wall.src} width={wall.width} height={wall.height} alt="" />
      </div>

      <div
        data-shown
        className={`${css.plate} ${css.side} ${css.whole}`}
        onAnimationEnd={(event) => {
          if (event.target === event.currentTarget) onWhole();
        }}
      >
        <Photo
          view="side"
          alt="Mithilesh at a long wooden desk, a Spider-Man mug in one hand and the other on the mouse, looking at a red computer"
          first
        />
      </div>

      {PIECES.map((piece) => (
        <Cutout key={piece.name} {...piece} />
      ))}
    </div>
  );
}
