"use client";

import { motion, useMotionValueEvent, useScroll } from "motion/react";
import { useEffect, useState } from "react";

import { NAV_LINKS, PROFILE } from "@/lib/content";

import { CylinderWordmark } from "./cylinder-wordmark";
import { useDoor } from "./intro-context";
import { MobileMenu } from "./mobile-menu";

function LocalClock() {
  const [time, setTime] = useState<string | null>(null);

  // Rendered client-only — the server has no business guessing the clock.
  useEffect(() => {
    const read = () =>
      setTime(
        new Intl.DateTimeFormat("en-GB", {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
          hour12: false,
          timeZone: PROFILE.timezone,
        }).format(new Date()),
      );

    read();
    const id = window.setInterval(read, 1000);
    return () => window.clearInterval(id);
  }, []);

  return (
    <span className="label hidden tabular-nums xl:inline-block">Chennai {time ?? "--:--:--"}</span>
  );
}

/** The link to the section the visitor is in, so that the menu can mark it. */
function useActiveSection(inside: boolean) {
  const [active, setActive] = useState("");

  useEffect(() => {
    if (!inside) return;

    // The last section that has come up to the middle of the window. Skills begins halfway through a film that
    // stands still on the screen: a mark without a height, and it has come when it is at the top.
    const look = () => {
      const here = NAV_LINKS.findLast(({ href }) => {
        const node = document.getElementById(href.slice(1));
        if (!node) return false;
        return node.getBoundingClientRect().top <= innerHeight * (node.offsetHeight ? 0.5 : 0.05);
      });
      setActive(here?.href ?? "");
    };

    look();
    addEventListener("scroll", look, { passive: true });
    addEventListener("resize", look);
    return () => {
      removeEventListener("scroll", look);
      removeEventListener("resize", look);
    };
  }, [inside]);

  return active;
}

export function Nav() {
  const door = useDoor();
  const ready = door === "open";
  const active = useActiveSection(ready);
  const { scrollY } = useScroll();
  const [condensed, setCondensed] = useState(false);

  // See-through over the desk, and paper as soon as the page slides under it.
  useMotionValueEvent(scrollY, "change", (latest) => {
    setCondensed(latest > window.innerHeight * 0.75);
  });

  return (
    <motion.header
      data-door={door}
      inert={!ready}
      className="fixed inset-x-0 top-0 z-100"
      initial={{ y: -80, opacity: 0 }}
      animate={ready ? { y: 0, opacity: 1 } : undefined}
      transition={{ duration: 1, ease: [0.16, 1, 0.3, 1], delay: 0.15 }}
    >
      <div
        data-bar
        className={`flex h-14 items-center justify-between px-6 transition-[background-color] duration-500 md:px-10 ${
          condensed ? "bg-void" : ""
        }`}
      >
        {/* Every letter rides its own drum, the turn travelling left to right. */}
        <a
          href="#top"
          className="text-chalk font-display text-lg leading-none font-[850] tracking-[-0.03em] [font-stretch:92%]"
        >
          <CylinderWordmark text={PROFILE.name} />
        </a>

        {/* In the ring, "/ Projects" stands next to the name: narrow windows need the room of the clock. */}
        <nav className="hidden items-center gap-6 lg:flex xl:gap-9">
          {NAV_LINKS.map((link) => {
            const isActive = active === link.href;
            return (
              <a
                key={link.href}
                href={link.href}
                aria-current={isActive ? "true" : undefined}
                className={`label relative py-2 transition-colors duration-300 ${
                  isActive ? "text-chalk" : "hover:text-chalk"
                }`}
              >
                {link.label}
                <span
                  className={`bg-ember absolute bottom-0.5 left-0 h-px w-full origin-left transition-transform duration-500 ease-out-expo ${
                    isActive ? "" : "scale-x-0"
                  }`}
                />
              </a>
            );
          })}
        </nav>

        <div className="flex items-center gap-5">
          <LocalClock />
          <a
            href={PROFILE.resume}
            target="_blank"
            className="label hover:text-chalk hidden py-2 transition-colors duration-300 lg:inline-block"
          >
            R&eacute;sum&eacute;
          </a>
          <a
            href={`mailto:${PROFILE.email}`}
            className="label text-chalk hover:bg-chalk hover:text-void border-chalk hidden border px-4 py-2 transition-colors duration-300 lg:inline-block"
          >
            Let&rsquo;s talk
          </a>
          <MobileMenu />
        </div>
      </div>
    </motion.header>
  );
}
