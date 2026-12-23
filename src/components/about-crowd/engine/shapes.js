// The places people go to: inside letters, on the dots of the portrait, in rings.
export const STEP = 0.96; // metres between two umbrellas of the portrait
const TAU = Math.PI * 2;

/** N: how many people. dots: the portrait. font: the name of the letters. pause: waits for a calm moment between two pieces of work. */
export async function makeShapes({ N, dots, font }, pause) {
  /** Points inside some lettering, evenly spread. `home` picks what lies at the middle of the square. */
  function lettering(text, { count, gap, wide, stretch = 1, home = "middle", spotR = 0 }) {
    const W = 1500,
      H = 620;
    const c = Object.assign(document.createElement("canvas"), { width: W, height: H }).getContext("2d", {
      willReadFrequently: true,
    });
    c.font = `800 460px ${font}`;
    const full = c.measureText(text).width,
      k = Math.min(1, (W - 40) / full);
    c.scale(k, 1);
    c.fillText(text, 20 / k, 470);
    const px = c.getImageData(0, 0, W, H).data,
      on = (x, y) => px[((y | 0) * W + (x | 0)) * 4 + 3] > 128;
    let top = H,
      bottom = 0,
      left = W,
      right = 0;
    const row = Array.from({ length: H }, (_, y) => {
      let a = W,
        b = -1;
      for (let x = 0; x < W; x++)
        if (on(x, y)) {
          a = Math.min(a, x);
          b = x;
        }
      if (b >= 0) {
        top = Math.min(top, y);
        bottom = y;
        left = Math.min(left, a);
        right = Math.max(right, b);
      }
      return [a, b];
    });
    let cx = (left + right) / 2,
      cy = (top + bottom) / 2,
      end = bottom + 1,
      scale = wide ? wide / (right - left) : 1;
    if (home === "dot") {
      // the desk is the dot: people stand only in what is above it
      let y = bottom;
      while (row[y][1] >= 0) y--;
      const a = Math.min(...row.slice(y + 1, bottom + 1).map((r) => r[0])),
        b = Math.max(...row.slice(y + 1, bottom + 1).map((r) => r[1]));
      cx = (a + b) / 2;
      cy = (y + 1 + bottom) / 2;
      end = y;
      scale = spotR / ((b - a) / 2);
    } else if (home !== "middle")
      cx = 20 + (c.measureText(text.slice(0, home)).width + c.measureText(text[home]).width / 2) * k;
    const fill = (g) => {
      const out = [],
        s = g / scale;
      for (let r = 0, y = top; y < end; y = top + ++r * s * 0.866)
        for (let x = left + (r % 2) * s * 0.5; x <= right; x += s)
          if (on(x, y)) out.push([(x - cx) * scale, (y - cy) * scale * stretch]);
      return out;
    };
    if (!gap) {
      let a = 0.2,
        b = 4;
      for (let i = 0; i < 18; i++) {
        const g = (a + b) / 2;
        if (fill(g).length > count) a = g;
        else b = g;
      }
      gap = b;
    }
    return {
      places: fill(gap),
      gap,
      centre: ((left + right) / 2 - cx) * scale,
      wide: (right - left) * scale,
      up: (top - cy) * scale * stretch,
      down: (bottom - cy) * scale * stretch,
    };
  }
  const big = Math.sqrt(N / 4654),
    dot = 6.7 * big;
  const ask = lettering("?", { count: Math.floor(N * 0.62), stretch: 1.1, home: "dot", spotR: dot });
  await pause();
  const say = lettering("!", { gap: ask.gap, stretch: 1.1, home: "dot", spotR: dot });
  await pause();
  const year = lettering("2028", { count: Math.floor(N * 0.8), wide: 84 * big, stretch: 1.12, home: 1 });
  let rings = 6.6;
  for (let left = N, k = 0; (left -= Math.floor((TAU * rings) / 0.84)) > 0;) {
    k++;
    rings += k % 4 === 0 ? 2.3 : 0.86;
  }
  return {
    big,
    dot,
    ask,
    rings,
    say,
    year,
    face: {
      x: -dots.cols * STEP * 0.2,
      z: -dots.rows * 0.866 * STEP * 0.375,
      w: dots.cols * STEP,
      h: dots.rows * 0.866 * STEP,
    },
  };
}
