import {
  BEZEL_LINE, JEWEL, type Layout, type Line, MILLED, OUTLET_LINE, PLATE_SIZE, PLATE_THICK, PLUG, SOCKET_LINE, TAG_SIZE, THICK,
} from "./place";

/** The shapes the page draws. What they look like comes from the pictures, so they only have to be as large and as round. */
export type Mesh = {
  /** Position, normal, and two numbers for the drawing: eight for each corner. */
  corners: Float32Array;
  faces: Uint16Array;
};

const TURN = Math.PI * 2;

type Bend = { x: number; y: number; nx: number; ny: number };

/** A line with every corner rounded, because nothing real has sharp edges. The normals are on the right hand side of the way. */
function rounded(line: Line, steps = 4): Bend[] {
  const out: Bend[] = [];
  const way = (i: number) => {
    const [dx, dy] = [line[i + 1][0] - line[i][0], line[i + 1][1] - line[i][1]];
    const far = Math.hypot(dx, dy);
    return { dx: dx / far, dy: dy / far, far };
  };
  line.forEach(([x, y, round], i) => {
    const [before, after] = [i ? way(i - 1) : null, i < line.length - 1 ? way(i) : null];
    if (!before) return out.push({ x, y, nx: after!.dy, ny: -after!.dx });
    if (!after) return out.push({ x, y, nx: before.dy, ny: -before.dx });
    const turn = Math.atan2(before.dx * after.dy - before.dy * after.dx, before.dx * after.dx + before.dy * after.dy);
    const cut = Math.min(round * Math.abs(Math.tan(turn / 2)), before.far * 0.48, after.far * 0.48);
    // From the end of one side to the start of the next, along a curve.
    const [ax, ay, bx, by] = [x - before.dx * cut, y - before.dy * cut, x + after.dx * cut, y + after.dy * cut];
    const pieces = Math.abs(turn) < 0.02 ? 1 : steps;
    for (let k = 0; k <= pieces; k++) {
      const t = k / pieces;
      const [c, s] = [Math.cos(turn * t), Math.sin(turn * t)];
      const [p, q, r] = [(1 - t) ** 2, 2 * t * (1 - t), t * t];
      out.push({ x: ax * p + x * q + bx * r, y: ay * p + y * q + by * r, nx: before.dx * s + before.dy * c, ny: before.dy * s - before.dx * c });
    }
  });
  return out;
}

/** A net of points, rows by columns, as triangles. */
function net(rows: number, columns: number, point: (row: number, column: number) => number[], more?: { corners: number[][]; faces: number[] }): Mesh {
  const size = (rows + 1) * (columns + 1);
  const corners = new Float32Array((size + (more?.corners.length ?? 0)) * 8);
  const faces = new Uint16Array(rows * columns * 6 + (more?.faces.length ?? 0));
  let f = 0;
  for (let row = 0; row <= rows; row++)
    for (let column = 0; column <= columns; column++) {
      const here = row * (columns + 1) + column;
      corners.set(point(row, column), here * 8);
      if (row === rows || column === columns) continue;
      const next = here + columns + 1;
      faces.set([here, here + 1, next + 1, here, next + 1, next], f);
      f += 6;
    }
  more?.corners.forEach((corner, i) => corners.set(corner, (size + i) * 8));
  if (more) faces.set(more.faces, f);
  return { corners, faces };
}

/** Several shapes as one. */
function together(meshes: Mesh[]): Mesh {
  const corners = new Float32Array(meshes.reduce((sum, each) => sum + each.corners.length, 0));
  const faces = new Uint16Array(meshes.reduce((sum, each) => sum + each.faces.length, 0));
  let [c, f] = [0, 0];
  for (const each of meshes) {
    corners.set(each.corners, c);
    faces.set(each.faces.map((n) => n + c / 8), f);
    c += each.corners.length;
    f += each.faces.length;
  }
  return { corners, faces };
}

/** Turned on a lathe around z. The two numbers: how far around, and `kind`. */
function turned(line: Line, around: number, kind = 0, steps?: number): Mesh {
  const bends = rounded(line, steps);
  return net(bends.length - 1, around, (row, column) => {
    const { x, y, nx, ny } = bends[row];
    const [c, s] = [Math.cos((column / around) * TURN), Math.sin((column / around) * TURN)];
    return [x * c, x * s, y, nx * c, nx * s, ny, column / around, kind];
  });
}

/** A flat piece with rounded corners and a rounded edge, on top of `from`. */
function slab([w, h]: readonly [number, number], corner: number, thick: number, edge: number, kind = 0): Mesh {
  const bends = rounded([[0, 0, 0], [0, thick, edge], [-1, thick, 0]], 6).slice(0, -1);
  const [pieces, columns] = [8, 36];
  const side = (column: number) => {
    const at = column % columns;
    const quarter = Math.floor(at / (pieces + 1));
    const angle = ((quarter + (at % (pieces + 1)) / pieces) * Math.PI) / 2;
    const [sx, sy] = [quarter === 0 || quarter === 3 ? 1 : -1, quarter < 2 ? 1 : -1];
    return { x: sx * (w - corner), y: sy * (h - corner), c: Math.cos(angle), s: Math.sin(angle) };
  };
  const rows = bends.length - 1;
  const last = rows * (columns + 1);
  return net(
    rows,
    columns,
    (row, column) => {
      const { x, y, c, s } = side(column);
      const { x: out, y: z, nx, ny } = bends[row];
      return [x + (corner + out) * c, y + (corner + out) * s, z, nx * c, nx * s, ny, 0, kind];
    },
    // The front: from its middle to the edge all around.
    { corners: [[0, 0, thick, 0, 0, 1, 0, kind]], faces: Array.from({ length: columns }, (_, i) => [last + columns + 1, last + i, last + i + 1]).flat() },
  );
}

/** What a thing is made of, for the light that moves with the eye. */
export const WOOD = 0;
export const BRASS = 1;
export const ENAMEL = 2;
export const GLASS = 3;

const up = (mesh: Mesh, z: number) => {
  for (let i = 2; i < mesh.corners.length; i += 8) mesh.corners[i] += z;
  return mesh;
};

export const board = (layout: Layout) => slab(layout.board, 0.07, THICK, 0.032, WOOD);
export const socket = () => turned(SOCKET_LINE, 96, BRASS);
/** The ring and the glass in it. */
export const lamp = () => {
  const [r, h, from] = JEWEL;
  const dome = net(10, 32, (row, column) => {
    const [high, turn] = [(row / 10) * (Math.PI / 2), (column / 32) * TURN];
    const n = [Math.cos(high) * Math.cos(turn) / r, Math.cos(high) * Math.sin(turn) / r, Math.sin(high) / h];
    const size = Math.hypot(...n);
    return [r * Math.cos(high) * Math.cos(turn), r * Math.cos(high) * Math.sin(turn), from + h * Math.sin(high), n[0] / size, n[1] / size, n[2] / size, column / 32, GLASS];
  });
  return together([turned(BEZEL_LINE, 64, BRASS), dome]);
};
export const plate = () => slab(PLATE_SIZE, 0.024, PLATE_THICK, 0.011, ENAMEL);
export const tag = () => slab(TAG_SIZE, 0.016, 0.022, 0.006, BRASS);
export const outlet = () => {
  const ring: Line = Array.from({ length: 14 }, (_, i) => {
    const a = -1.2 + (i / 13) * 4.8;
    return [0.069 + 0.0125 * Math.cos(a), 0.138 + 0.0125 * Math.sin(a), 0.001];
  });
  return together([turned(OUTLET_LINE, 96, BRASS), turned(ring, 48, ENAMEL, 1)]);
};
/** The head of a screw in its cup, low and round. */
export const screw = () => up(turned([[0.083, 0, 0], [0.083, 0.01, 0.004], [0.053, 0.026, 0.01], [0.02, 0.032, 0.02], [0.0001, 0.033, 0]], 24, BRASS, 2), 0);

/** What the parts of the plug are made of, as numbers for the drawing. */
const OF = { rubber: 0, lacquer: 1, gold: 2, nickel: 3, ink: 4 } as const;

/** The plug, standing on its tail: the pin at the top, the shoulder at 0. */
export const plug = () => together(PLUG.map(({ of, line }) => turned(line, of === "rubber" ? 64 : 80, OF[of], 4)));

/** How thick the plug is along its way, for its shadow: the distance from the shoulder, and half the width. */
export const PLUG_WIDTH: [number, number][] = [
  [-0.93, 0.066], [-0.91, 0.077], [-0.72, 0.096], [-0.55, 0.114], [-0.515, 0.121], [-0.485, 0.133], [-0.26, 0.133], [-0.25, 0.1365], [-0.155, 0.1365], [-0.145, 0.133], [-0.05, 0.132], [-0.012, 0.119],
  [0, 0.092], [0.004, 0.0555], [0.425, 0.0555], [0.455, 0.041], [0.488, 0.054], [0.53, 0.052], [0.59, 0.035], [0.618, 0.012],
];
export { MILLED };
