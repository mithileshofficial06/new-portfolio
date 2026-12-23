/** Where the flag with "me" is on a still, in hundredths of its width and height. */
type Spot = [across: number, down: number];

export interface Part {
  /** Also the name of its stills in public/crowd/still. */
  id: string;
  /** Where the words are. The styles say what each of these means. */
  place: "low" | "left" | "high" | "hello";
  lines: string[];
  /** The last line, in red. */
  turn: string;
  small?: string;
  /** The small line stands at the other end of the window. */
  beside?: boolean;
  /** What the still shows. */
  alt: string;
  flag?: { wide: Spot; tall: Spot; light?: boolean };
  /** The still for upright windows: 1080 wide, so high, and which part of the window it covers, in hundredths. */
  upright: { height: number; top: number; share: number };
  /** The crowd reaches the edge of the still and has to fade out there: over a wide strip, or only just. */
  fades?: "far" | "near";
}

/** What About says, scene by scene. engine/film.js says when: WORDS has one entry for each of these. */
export const PARTS: Part[] = [
  {
    id: "here",
    place: "low",
    lines: ["Somewhere", "in here"],
    turn: "is me.",
    alt: "A crowd from above, walking in all directions. In the middle is a desk with a red computer.",
    upright: { height: 1648, top: 26.8, share: 73.2 },
    flag: { wide: [65.9, 44], tall: [53, 39.8] },
    fades: "far",
  },
  {
    id: "hello",
    place: "hello",
    lines: ["Hi, I’m Mithilesh.", "I’m the one at"],
    turn: "the red computer.",
    alt: "At the desk with the red computer, waving, while people walk past.",
    upright: { height: 1480, top: 34.2, share: 65.8 },
    fades: "far",
  },
  {
    id: "year",
    place: "high",
    lines: ["Third-year computer science,"],
    turn: "LICET, Chennai.",
    small: "The year I graduate.",
    beside: true,
    alt: "The crowd stands in the shape of 2028. The desk is inside the zero.",
    upright: { height: 1102, top: 36, share: 49 },
    flag: { wide: [39.1, 58.1], tall: [39.1, 40.4] },
    fades: "near",
  },
  {
    id: "ground",
    place: "left",
    lines: ["I like building", "things from"],
    turn: "the ground up.",
    small: "I take an idea from a blank page to something people can use.",
    alt: "People standing on each other’s shoulders hold the desk up, high above the crowd.",
    upright: { height: 1426, top: 36.6, share: 63.4 },
    flag: { wide: [66.1, 15.8], tall: [52.8, 3.4] },
    fades: "far",
  },
  {
    id: "ask",
    place: "low",
    lines: ["I’m curious.", "I ask until"],
    turn: "I understand.",
    small: "When something is new to\u00a0me, I learn it by building with it.",
    alt: "The crowd forms a question mark. The desk is in its red dot.",
    upright: { height: 1496, top: 33.5, share: 66.5 },
    flag: { wide: [70.4, 83.8], tall: [56.2, 69.8], light: true },
    fades: "near",
  },
  {
    id: "team",
    place: "left",
    lines: ["I’m at my best"],
    turn: "in a team.",
    small: "I share the work, help whoever\u00a0is\u00a0stuck, and teach what I know.",
    alt: "The crowd carries the desk on raised hands.",
    upright: { height: 1214, top: 46, share: 54 },
    fades: "far",
  },
  {
    id: "back",
    place: "low",
    lines: ["Stand far", "enough back"],
    turn: "and it’s me.",
    alt: "From high above, the umbrellas of the crowd make up a portrait.",
    upright: { height: 1270, top: 32.8, share: 56.4 },
  },
  {
    id: "built",
    place: "high",
    lines: ["That’s me."],
    turn: "Here’s what I’ve built.",
    small: "Open to internships and projects.",
    alt: "The desk in the centre, with the crowd walking round it in rings.",
    upright: { height: 896, top: 47.4, share: 39.8 },
    flag: { wide: [68, 40], tall: [50.5, 44.3] },
  },
];
