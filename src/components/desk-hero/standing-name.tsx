"use client";

import { useReducedMotion } from "motion/react";
import { useEffect, useRef } from "react";

import css from "./desk-hero.module.css";

/** How far a letter can lean, in degrees. */
const MOST = 15;

/** The push a letter gets when the pointer crosses it, in degrees per second. */
const PUSH = 240;

/**
 * Letters that stand on the desk like objects. Brush the pointer past them and
 * they lean the way you were going, tipping on whichever foot is in front, then
 * rock back upright. The loop only runs while something is still moving.
 */
export function StandingName({ text, live }: { text: string; live: boolean }) {
  const reduceMotion = useReducedMotion();
  const row = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const node = row.current;
    if (!node || !live || reduceMotion) return;

    const letters = [...node.querySelectorAll<HTMLElement>("[data-tilt]")];
    const angle = letters.map(() => 0);
    const speed = letters.map(() => 0);
    let boxes: DOMRect[] = [];
    let frame = 0;
    let then = 0;
    let lastX = 0;

    const tick = (now: number) => {
      const dt = Math.min((now - then) / 1000, 1 / 30);
      then = now;
      let moving = false;
      letters.forEach((letter, i) => {
        speed[i] += (-210 * angle[i] - 7.5 * speed[i]) * dt;
        angle[i] += speed[i] * dt;
        if (Math.abs(angle[i]) > MOST) {
          angle[i] = Math.sign(angle[i]) * MOST;
          speed[i] *= -0.3;
        }
        if (Math.abs(angle[i]) > 0.05 || Math.abs(speed[i]) > 0.5) moving = true;
        else angle[i] = speed[i] = 0;
        letter.style.transformOrigin = `${angle[i] > 0 ? 88 : 12}% 83.4%`;
        letter.style.transform = angle[i] ? `rotate(${angle[i].toFixed(2)}deg)` : "";
      });
      frame = moving ? requestAnimationFrame(tick) : 0;
    };

    const onEnter = (event: PointerEvent) => {
      boxes = letters.map((letter) => letter.getBoundingClientRect());
      lastX = event.clientX;
    };

    // Pushed by distance, not by event, so every mouse feels the same. A slow
    // pointer spreads the push out in time and the letter hardly stirs.
    const onMove = (event: PointerEvent) => {
      const moved = event.clientX - lastX;
      lastX = event.clientX;
      boxes.forEach((box, i) => {
        const away = Math.abs(event.clientX - (box.left + box.width / 2)) / (box.width * 0.75);
        if (away < 1) speed[i] += PUSH * (moved / box.width) * (1 - away);
      });
      if (!frame) {
        then = performance.now();
        frame = requestAnimationFrame(tick);
      }
    };

    node.addEventListener("pointerenter", onEnter);
    node.addEventListener("pointermove", onMove);
    return () => {
      node.removeEventListener("pointerenter", onEnter);
      node.removeEventListener("pointermove", onMove);
      cancelAnimationFrame(frame);
      letters.forEach((letter) => (letter.style.transform = ""));
    };
  }, [live, reduceMotion, text]);

  return (
    <>
      <span className="sr-only">{text}</span>
      <span ref={row} aria-hidden>
        {[...text].map((character, i) =>
          character === " " ? (
            <span key={i} className={css.gap} />
          ) : (
            <span key={i} data-tilt className={css.letter}>
              {character}
            </span>
          ),
        )}
      </span>
    </>
  );
}
