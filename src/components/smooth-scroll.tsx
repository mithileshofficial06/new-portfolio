"use client";

import Lenis from "lenis";
import { motion, useReducedMotion, useScroll, useSpring } from "motion/react";
import { useEffect } from "react";

import { useIntroReady } from "./intro-context";

/**
 * Inertial scrolling, plus the hairline progress bar pinned under the nav.
 * Disabled outright when the visitor has asked for reduced motion — hijacking
 * the scroll wheel is exactly what that setting is about. It starts once the
 * visitor is inside the computer: before that there is nothing to scroll.
 */
export function SmoothScroll() {
  const reduceMotion = useReducedMotion();
  const inside = useIntroReady();

  useEffect(() => {
    if (reduceMotion || !inside) return;

    const lenis = new Lenis({
      duration: 1.15,
      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      smoothWheel: true,
      touchMultiplier: 1.6,
    });

    let frame = 0;
    const raf = (time: number) => {
      lenis.raf(time);
      frame = requestAnimationFrame(raf);
    };
    frame = requestAnimationFrame(raf);

    // Let plain hash links keep working through Lenis.
    const onClick = (event: MouseEvent) => {
      const anchor = (event.target as HTMLElement)?.closest?.('a[href^="#"]');
      const href = anchor?.getAttribute("href");
      if (!href || href === "#") return;
      const target = document.querySelector(href);
      if (!target) return;
      event.preventDefault();
      // Stops at the target's own scroll margin, which leaves room for the nav.
      lenis.scrollTo(target as HTMLElement);
    };

    document.addEventListener("click", onClick);
    return () => {
      document.removeEventListener("click", onClick);
      cancelAnimationFrame(frame);
      lenis.destroy();
    };
  }, [inside, reduceMotion]);

  return null;
}

export function ScrollProgress() {
  return useIntroReady() ? <Bar /> : null;
}

function Bar() {
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, {
    stiffness: 140,
    damping: 28,
    restDelta: 0.001,
  });

  return (
    <motion.div
      aria-hidden
      className="bg-ember fixed inset-x-0 top-0 z-60 h-px origin-left"
      style={{ scaleX }}
    />
  );
}
