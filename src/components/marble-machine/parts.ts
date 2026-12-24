export interface Part {
  /** Also the name of its stills in public/marble/still. */
  id: string;
  /** Where the words are. The styles say what each of these means. */
  place: "low" | "high" | "beside";
  lines: string[];
  /** The last line, in red. */
  turn?: string;
  small?: string;
  /** Follows the small words where there is a film. */
  hint?: string;
  /** A project or a role, and in red where that was. */
  event?: boolean;
  /** The name of a section that begins here. */
  banner?: boolean;
  /** Only a line below the picture. */
  caption?: boolean;
  /** What the still shows, with everything that is written in it. */
  alt: string;
}

/** What the section says, stop by stop. engine/film.js says when: WORDS has one entry for each of these. */
export const PARTS: Part[] = [
  {
    id: "start",
    place: "low",
    lines: ["One thing set off"],
    turn: "the next.",
    hint: "Scroll to let the marble go.",
    alt: "A red glass marble waits on a steel rail in front of a small red gate.",
  },
  {
    id: "steps",
    place: "low",
    lines: ["Every step"],
    turn: "was a hackathon.",
    alt: "The marble jumps down five wooden steps with brass bars. They say: Hackathon TN, IIT Madras, 2025. BitWorks, top 5 of 20 teams. Ctrl+Alt+Hack, 10th place. ETHOnline, Zyro, 2026. Arthaton, Kanaku, solo, 2026.",
  },
  {
    id: "drone",
    place: "high",
    event: true,
    lines: ["SkyProof"],
    turn: "ETHGlobal Mumbai",
    small: "November 2026, in a team. A drone flight recorder that shows any tampering.",
    alt: "A small drone carries the marble through the air.",
  },
  {
    id: "wheel",
    place: "low",
    event: true,
    lines: ["Paanai"],
    turn: "Reddit Game of the Day Hackathon",
    small: "November to December 2026. A daily 3D pottery game with server-verified scores.",
    alt: "The marble circles a potter’s wheel, and a clay pot grows in the middle.",
  },
  {
    id: "herd",
    place: "high",
    event: true,
    lines: ["Doomsday"],
    turn: "ETHGlobal Agentic Markets",
    small:
      "December 2026, in a team. A circuit breaker that halts herds of AI trading agents. I led the live dashboard.",
    alt: "A row of black dominoes falls, one after the other, until a red plate comes down and stops them.",
  },
  {
    id: "engenia",
    place: "low",
    event: true,
    lines: ["President"],
    turn: "ENGENIA 2026",
    small: "I led LICET’s inter-department cultural fest and built its official website.",
    alt: "The marble has pressed a red button, and the curtain of a small theatre is open. Its bulbs spell ENGENIA. On the stage are a drum kit, a microphone and loudspeakers.",
  },
  {
    id: "workshop",
    place: "beside",
    event: true,
    lines: ["Workshop"],
    turn: "instructor",
    small: "October 2026. A 3-hour session on HTML, CSS, Git and GitHub for first-year students.",
    alt: "A blackboard above the rail. In chalk it says Hello, world as a headline in HTML, and git commit.",
  },
  {
    id: "tunes",
    place: "beside",
    banner: true,
    lines: ["Skills"],
    turn: "Same notes, different tunes.",
    alt: "The marble leaves the track and flies over to a music box.",
  },
  {
    id: "teeth",
    place: "low",
    caption: true,
    lines: [],
    small: "Every metal tooth is a skill. Every stretch of paper is a project that uses it.",
    alt: "The marble is now the knob of the crank. The 16 teeth of the music box: TypeScript, Next.js, JavaScript, Python, Go, Solidity, PostgreSQL, Redis, Prisma, FastAPI, Express, BullMQ, Docker, Foundry, NVIDIA NIM, k6.",
  },
  {
    id: "jurisync",
    place: "low",
    lines: ["JuriSync"],
    small: "Finds people in jail who may already qualify for release.",
    alt: "The music box from above. These teeth ring and are red: TypeScript, Next.js, PostgreSQL, Prisma, NVIDIA NIM.",
  },
  {
    id: "scholarshield",
    place: "low",
    lines: ["ScholarShield"],
    small: "Finds scholarship applications whose income claims contradict each other.",
    alt: "These teeth ring now: TypeScript, Next.js, Python, PostgreSQL, Redis, FastAPI, Express, BullMQ, Docker.",
  },
  {
    id: "kibble",
    place: "low",
    lines: ["Kibble"],
    small: "A wallet that pauses AI agents when their spending turns abnormal.",
    alt: "These teeth ring now: TypeScript, Next.js, Solidity, Foundry.",
  },
  {
    id: "pulselb",
    place: "low",
    lines: ["PulseLB"],
    small:
      "A load balancer that heals itself, built from scratch. It held 9,993 requests a second in a one-minute test.",
    alt: "These teeth ring now: JavaScript, Go, k6.",
  },
  {
    id: "certificate",
    place: "low",
    lines: ["And a certificate"],
    turn: "in cybersecurity.",
    small: "Google Cybersecurity Professional Certificate, on Coursera.",
    alt: "The crank lets the marble go, and it rolls away.",
  },
];
