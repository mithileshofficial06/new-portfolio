/**
 * The projects in the ring, in the order in which they come round. What is said about them comes from
 * their own repositories and from the latest resume. The ring turns while you read, so a line has to be
 * read in about four seconds. The pictures are in public/ring, and are found by `id`.
 */
export type Project = {
  id: string;
  name: string;
  /** What it does, in one short sentence. */
  line: string;
  kind: string;
  /** Where it was built or shown, or how far along it is. With `kind`, no more than 42 letters: one line on a phone. */
  at?: string;
  live?: string;
  code: string;
};

const github = (name: string) => `https://github.com/mithileshofficial06/${name}`;

export const PROJECTS: Project[] = [
  {
    id: "jurisync",
    name: "JuriSync",
    line: "Finds people in Indian jails who have waited for their trial longer than the law allows.",
    kind: "Legal tech",
    live: "https://justify-sync.vercel.app",
    code: github("Justify-Sync"),
  },
  {
    id: "doomsday",
    name: "Doomsday",
    line: "A circuit breaker for AI trading agents. A fake headline set off a herd: halted after 13 seconds.",
    kind: "Agent safety",
    at: "ETHGlobal, in a team",
    live: "https://doomsday-nexus.vercel.app",
    code: "https://github.com/Nixon-CSE/doomsday",
  },
  {
    id: "skyproof",
    name: "SkyProof",
    line: "A tamper-proof black box for drones. When one breaks the rules, the victim is paid automatically.",
    kind: "Drones",
    at: "ETHGlobal Mumbai, in a team",
    live: "https://sky-proof.vercel.app",
    code: github("skyproof"),
  },
  {
    id: "pulselb",
    name: "PulseLB",
    line: "A load balancer in Go that routes around slow servers: 9,993 requests a second, and none failed.",
    kind: "Infrastructure",
    code: github("PulseLB"),
  },
  {
    id: "kibble",
    name: "Kibble",
    line: "A wallet that makes an AI agent earn its budget. Tested with a stolen key: locked in 2 seconds.",
    kind: "Smart contracts",
    live: "https://kibble-two-pi.vercel.app",
    code: github("kibble"),
  },
  {
    id: "paanai",
    name: "Paanai",
    line: "A daily pottery game that lives inside a Reddit post. Throw it, paint it, fire it together.",
    kind: "Game",
    at: "Reddit Game of the Day Hackathon",
    code: github("paanai"),
  },
  {
    id: "kanaku",
    name: "Kanaku",
    line: "Reads a small business's bank statement for a loan, and links every figure back to its row.",
    kind: "Fintech",
    at: "Arthaton 2026",
    live: "https://kanaku-sigma.vercel.app",
    code: github("kanaku"),
  },
  {
    id: "scholarshield",
    name: "ScholarShield",
    line: "Twenty rules find scholarship applications that contradict each other. People still decide.",
    kind: "Civic tech",
    code: github("scholar-shield"),
  },
  {
    id: "zyro",
    name: "Zyro",
    line: "Lets a market maker quote by what it already holds, as a native 1inch SwapVM instruction.",
    kind: "DeFi",
    at: "ETHOnline 2026",
    code: github("zyro"),
  },
  {
    id: "echo",
    name: "Echo",
    line: "An arcade game where every ten seconds you play come back as a ghost to dodge.",
    kind: "Game",
    live: "https://echo-omega-lilac-13.vercel.app",
    code: github("echo"),
  },
  {
    id: "kira",
    name: "Kira",
    line: "An engineering agent for VS Code that you talk to, and can interrupt or rewind mid-task.",
    kind: "Developer tool",
    at: "In progress",
    code: github("kira"),
  },
  {
    id: "codemap",
    name: "CodeMap",
    line: "Paste a GitHub link and get the architecture of the code back as a map you can explore.",
    kind: "Developer tool",
    live: "https://codebase-api.vercel.app",
    code: github("codemap"),
  },
  {
    id: "vaxitrack",
    name: "VaxiTrack",
    line: "Tracks every vaccine a child in India is due, and calls the parents to remind them.",
    kind: "Public health",
    at: "10th place, Ctrl+Alt+Hack",
    code: github("VaxiTrack"),
  },
  {
    id: "inboxiq",
    name: "InboxIQ",
    line: "Sorts a Gmail inbox by topic and mood, and answers questions about it in plain language.",
    kind: "AI product",
    live: "https://inbox-iq-frontend-three.vercel.app",
    code: github("InboxIQ"),
  },
  {
    id: "navilens",
    name: "NaviLens",
    line: "Chennai in augmented reality: a 3D arrow leads you to the next landmark, in English or Tamil.",
    kind: "AR guide",
    at: "Shown at the U.S. Consulate",
    code: github("NaviLens"),
  },
  {
    id: "interface",
    name: "Interface",
    line: "The website of Interface Elevation Signs, who build facades, glazing, LED displays and signs.",
    kind: "Client work",
    live: "https://interfaceelevationsandsigns.com",
    code: github("interface_elevations"),
  },
];
