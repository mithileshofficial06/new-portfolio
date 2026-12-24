/**
 * Where everything is, written down once. The page draws with these numbers, and
 * hero-concepts/contact/cable/scene.py builds the same place in Blender and takes the pictures of it.
 * So whoever changes something here has to take the pictures again (see the README there).
 *
 * The wall is z = 0 and the visitor stands at +z. The middle of the board is the middle of everything.
 * One unit is about 58 millimetres, so that the pin is that of a real quarter inch plug.
 */

export type Place = [number, number, number];
export type Piece = [number, number, number, number];

export type Layout = {
  /** The middle of each socket's place: Email, LinkedIn, GitHub, Résumé. */
  spots: [number, number][];
  /** Half the width and half the height of the board. */
  board: [number, number];
  /** The middle of the brass plate with the name. */
  tag: [number, number];
  /** Where the cable comes out of the wall, and where the shoulder of the plug hangs. */
  outlet: [number, number];
  rest: [number, number];
  /** The pictures were taken from here. The outlet has its own, because it is seen at the start. */
  eye: Place;
  doorEye: Place;
  /** And they show these pieces of the wall: left, bottom, right, top. */
  things: Piece;
  wall: Piece;
  door: Piece;
  /** The part of the board that is on the screen while the plug is close, seen from where the eye is then, and its points for each unit. */
  near: Piece;
  nearEye: Place;
  nearFine: number;
};

export const LAYOUTS: Record<"wide" | "tall", Layout> = {
  wide: {
    spots: [-2.1, -0.7, 0.7, 2.1].map((x) => [x, 0]), board: [2.9, 0.98], tag: [0, 0.64],
    outlet: [-3.95, 3.5], rest: [-3.95, -0.3], eye: [-3.6, 1, 9], doorEye: [-5.5, 3.2, 5.5],
    things: [-3, -1.04, 3.08, 1.04], wall: [-3.7, -1.9, 3.8, 1.7], door: [-4.4, 2.9, -3.4, 3.9],
    near: [-2.96, -1.12, -1.7, 1.06], nearEye: [-5.5, 0.55, 5.5], nearFine: 600,
  },
  tall: {
    spots: [[-0.73, 0.89], [0.73, 0.89], [-0.73, -0.89], [0.73, -0.89]], board: [1.52, 1.84], tag: [0, 1.53],
    outlet: [1.3, 7.9], rest: [1.3, 2.8], eye: [-1.75, 2.1, 8.5], doorEye: [-0.9, 6.9, 7.5],
    things: [-1.6, -1.98, 1.66, 1.9], wall: [-2.4, -2.8, 2.5, 2.6], door: [0.85, 7.3, 1.85, 8.3],
    near: [-1, 0.05, 1.66, 1.9], nearEye: [-0.9, 3.6, 7.5], nearFine: 440,
  },
};

/** So many points for each unit: the things, and the light on the wall, which is soft. */
export const FINE = 440;
export const ROUGH = 200;

/** How thick the board is, and where things are on their spot. */
export const THICK = 0.24;
export const SOCKET = 0.03;
export const LAMP = 0.64;
export const PLATE = -0.62;
export const PLATE_SIZE: [number, number] = [0.52, 0.14];
export const PLATE_THICK = 0.023;
export const TAG_SIZE: [number, number] = [0.43, 0.078];
/** Its four screws, from the corners. */
export const CORNER = 0.17;
/** So far out of the wall the cable leaves the outlet. */
export const MOUTH = 0.15;

/** The plug, from its shoulder: how far the pin reaches, and how far back the cable begins. */
export const PIN = 0.62;
export const TAIL = 0.93;
/** The shoulder rests here when the plug is in. */
export const SEAT = THICK + 0.128;
/** Half as thick as the cable is. */
export const CABLE = 0.058;

/** The sun, as in the film before this section. Its shadows fall down and to the right. */
export const SUN: Place = [-8, 13, 15];

/* ---------- outlines ----------
 * Everything round was turned on a lathe: the line goes up along the outside as distance from the middle and
 * height, and the third number says how round the corner is there. */

export type Line = [number, number, number][];

/** Brass: a flange on the wood, a groove, the collar and the hole. */
export const SOCKET_LINE: Line = [
  [0.3, 0.004, 0], [0.3, 0.046, 0.008], [0.224, 0.05, 0.004], [0.22, 0.02, 0.002], [0.209, 0.02, 0.002], [0.208, 0.124, 0.013], [0.128, 0.124, 0.01],
  [0.086, 0.082, 0.006], [0.082, -0.18, 0],
];

/** The ring that holds the glass of a lamp. */
export const BEZEL_LINE: Line = [[0.152, 0, 0], [0.152, 0.04, 0.004], [0.14, 0.064, 0.009], [0.118, 0.064, 0.007], [0.109, 0.04, 0.004], [0.107, -0.03, 0]];
/** The glass: how wide and how high, and how far over the wood it begins. */
export const JEWEL: Place = [0.1062, 0.112, 0.034];

/** The outlet on the wall, and the rubber ring in it. */
export const OUTLET_LINE: Line = [
  [0.262, 0, 0], [0.262, 0.024, 0.007], [0.2, 0.036, 0.01], [0.15, 0.044, 0.02], [0.112, 0.08, 0.03], [0.106, 0.128, 0.01], [0.094, 0.142, 0.006],
  [0.08, 0.138, 0.004], [0.076, 0.02, 0],
];

const RIBS: Line = Array.from({ length: 9 }, (_, i): Line => {
  const [r, z] = [0.066 + 0.0042 * i, -0.915 + 0.04 * i];
  return [[r, z, 0.005], [r + 0.014, z + 0.006, 0.006], [r + 0.014, z + 0.024, 0.006], [r, z + 0.03, 0.005]];
}).flat();

/** The plug from its tail to the end of the pin, and what each part is made of. Its shoulder is at 0. */
export const PLUG: { of: "rubber" | "lacquer" | "gold" | "nickel" | "ink"; line: Line }[] = [
  { of: "rubber", line: [[0.052, -0.93, 0], [0.068, -0.927, 0.005], ...RIBS, [0.106, -0.55, 0.006], [0.119, -0.545, 0.01], [0.119, -0.516, 0.003], [0.11, -0.516, 0]] },
  { of: "lacquer", line: [[0.112, -0.519, 0], [0.123, -0.516, 0.008], [0.133, -0.485, 0.03], [0.133, -0.262, 0.004], [0.125, -0.257, 0]] },
  { of: "gold", line: [[0.124, -0.255, 0], [0.1365, -0.249, 0.003], [0.1365, -0.155, 0.003], [0.124, -0.149, 0]] },
  { of: "lacquer", line: [[0.125, -0.147, 0], [0.133, -0.142, 0.004], [0.133, -0.058, 0.03], [0.118, -0.01, 0.016], [0.09, 0, 0.006], [0.066, 0, 0]] },
  { of: "nickel", line: [[0.072, -0.004, 0], [0.072, 0.008, 0.003], [0.0555, 0.01, 0.002], [0.0555, 0.159, 0.001], [0.053, 0.1595, 0]] },
  { of: "ink", line: [[0.055, 0.1585, 0], [0.055, 0.1995, 0]] },
  { of: "nickel", line: [[0.053, 0.199, 0], [0.0555, 0.1995, 0.001], [0.0555, 0.3185, 0.001], [0.053, 0.319, 0]] },
  { of: "ink", line: [[0.055, 0.318, 0], [0.055, 0.359, 0]] },
  {
    of: "nickel",
    line: [[0.053, 0.3585, 0], [0.0555, 0.359, 0.001], [0.0555, 0.425, 0.008], [0.04, 0.455, 0.018], [0.0545, 0.49, 0.03], [0.0525, 0.53, 0.12], [0.034, 0.592, 0.08], [0.012, 0.6185, 0.014], [0.0001, 0.62, 0]],
  },
];
/** The milled ring: so many ridges, how deep, and from where to where. */
export const MILLED: [number, number, number, number] = [40, 0.0036, -0.245, -0.159];
