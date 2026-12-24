"use client";

import {
  Activity,
  Fragment,
  startTransition,
  use,
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import { type Door, DoorContext, OpenContext, useDoor } from "./intro-context";

const REDUCED = "(prefers-reduced-motion: reduce)";

function onPreferenceChange(notify: () => void) {
  const media = window.matchMedia(REDUCED);
  media.addEventListener("change", notify);
  return () => media.removeEventListener("change", notify);
}

/**
 * The sections behind the desk come with the page, but bringing them to life takes a slow phone two
 * seconds. That would all pass before the first piece flies in, so they sleep until the door says
 * otherwise. The server never waits: it writes them out in full.
 */
let awake = false;
let wake = () => {};
const alarm = new Promise<void>((resolve) => {
  wake = () => {
    awake = true;
    resolve();
  };
});

const never = () => () => {};

/** False on the server, and while the browser takes over what the server wrote. */
const useScripts = () => useSyncExternalStore(never, () => true, () => false);

function Asleep({ children }: { children: React.ReactNode }) {
  const takingOver = !useScripts() && typeof window !== "undefined";
  if (takingOver && !awake) use(alarm);
  return children;
}

/**
 * The way into the site. It opens on the desk, and nothing else can be reached
 * until the visitor has gone into the computer (see desk-hero). A link straight
 * to a section, such as /#work or "Skip intro" on the desk, goes there at once.
 */
export function Entry({ children }: { children: React.ReactNode }) {
  const [door, setDoor] = useState<Door>("shut");
  const openDoor = useCallback((next: Door) => {
    wake();
    const move = () => setDoor((now) => (now === "open" ? now : next));
    // Nobody is waiting for "ready", so it gives way to whatever the visitor does.
    if (next === "ready") startTransition(move);
    else move();
  }, []);
  const still = useSyncExternalStore(
    onPreferenceChange,
    () => window.matchMedia(REDUCED).matches,
    () => false,
  );

  // A reload starts at the desk again, not halfway down the page.
  useEffect(() => {
    const before = window.history.scrollRestoration;
    window.history.scrollRestoration = "manual";
    return () => {
      window.history.scrollRestoration = before;
    };
  }, []);

  const linked = useRef<string>(null);
  useEffect(() => {
    if (door === "open") return;
    let frame = 0;
    const follow = () => {
      const id = window.location.hash.slice(1);
      if (!id || id === "top" || !document.getElementById(id)) return;
      linked.current = id;
      frame = requestAnimationFrame(() => openDoor("open"));
    };
    follow();
    window.addEventListener("hashchange", follow);
    return () => {
      window.removeEventListener("hashchange", follow);
      cancelAnimationFrame(frame);
    };
  }, [door, openDoor]);

  // A film above the section, or its own, may still give way to its stills, which are shorter. So the section
  // is held where it is until the visitor moves. The stills bring their own mark, so it is looked up each time.
  useEffect(() => {
    if (door !== "open" || !linked.current) return;
    const id = linked.current;
    linked.current = null;
    const go = () => document.getElementById(id)?.scrollIntoView({ behavior: "instant" });
    go();
    const watch = new ResizeObserver(go);
    watch.observe(document.body);
    const moves = ["wheel", "touchstart", "pointerdown", "keydown"];
    const leave = () => {
      watch.disconnect();
      moves.forEach((move) => window.removeEventListener(move, leave));
    };
    moves.forEach((move) => window.addEventListener(move, leave, { passive: true }));
    return leave;
  }, [door]);

  return (
    <OpenContext value={openDoor}>
      <DoorContext value={door}>
        {/* The server renders the sections as they are before they animate in:
            invisible. With reduced motion nothing would ever bring them out, so
            then they are mounted afresh in the browser, already in place. */}
        <Fragment key={still ? "still" : "moving"}>{children}</Fragment>
      </DoorContext>
    </OpenContext>
  );
}

/**
 * What is inside the computer, below its first screen.
 *
 * Activity lets React take it over later than the rest. Suspense would too, but then the server
 * writes it out of place, and without scripts it would never get there. If this component changed
 * in the meantime, React would throw the server's work away: all that changes is in Wall.
 */
export function Behind({ children }: { children: React.ReactNode }) {
  return (
    <Wall>
      <Activity>
        <Asleep>{children}</Asleep>
      </Activity>
    </Wall>
  );
}

function Wall({ children }: { children: React.ReactNode }) {
  const door = useDoor();
  // Not in the server's HTML, or the links would be dead without scripts.
  const scripts = useScripts();
  return (
    <div data-behind={door} inert={scripts && door !== "open"}>
      {children}
    </div>
  );
}
