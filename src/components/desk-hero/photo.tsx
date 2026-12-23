import own828 from "./photos/own-828.webp";
import own1200 from "./photos/own-1200.webp";
import own1920 from "./photos/own-1920.webp";
import own2560 from "./photos/own-2560.webp";
import own3264 from "./photos/own-3264.webp";
import side897 from "./photos/side-897.webp";
import side1300 from "./photos/side-1300.webp";
import side2080 from "./photos/side-2080.webp";
import side2773 from "./photos/side-2773.webp";
import side3536 from "./photos/side-3536.webp";

const FILES = {
  side: [side897, side1300, side2080, side2773, side3536],
  own: [own828, own1200, own1920, own2560, own3264],
};

/**
 * How wide something of `width` photo pixels is in the window: --u in
 * desk-hero.module.css, written for the browser. Phones make do with less.
 */
export const sizesOf = (width: number) =>
  `(max-aspect-ratio: 1/1) ${((width * 150) / 2304).toFixed(1)}vw, ` +
  `max(${(width / 23.04).toFixed(1)}vw, min(${(width / 19.2).toFixed(1)}vw, ${(width / 10.8).toFixed(1)}vh))`;

/**
 * One of the two photos. They are resized ahead of time by
 * hero-concepts/tools/desk-frames.py and not by next/image, whose first resize
 * of each size takes seconds: too long for the picture the page opens on.
 */
export function Photo({
  view,
  alt,
  first = false,
}: {
  view: keyof typeof FILES;
  alt: string;
  first?: boolean;
}) {
  const files = FILES[view];
  const usual = files[2];

  return (
    // eslint-disable-next-line @next/next/no-img-element -- see above
    <img
      src={usual.src}
      srcSet={files.map((file) => `${file.src} ${file.width}w`).join(", ")}
      sizes={sizesOf(view === "side" ? 2496 : 2304)}
      width={usual.width}
      height={usual.height}
      alt={alt}
      fetchPriority={first ? "high" : "low"}
      decoding={first ? "sync" : "async"}
      draggable={false}
    />
  );
}
