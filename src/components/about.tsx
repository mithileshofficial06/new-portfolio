"use client";

import {
  type MotionValue,
  motion,
  useReducedMotion,
  useScroll,
  useTransform,
} from "motion/react";
import { useRef } from "react";

import { ABOUT_BODY, ABOUT_FACTS, ABOUT_STATEMENT } from "@/lib/content";

import css from "./about.module.css";

const EASE = [0.16, 1, 0.3, 1] as const;

/** A word waits as a faint print and fills with ink as the page moves up. */
function Word({ children, from, to, read }: {
  children: string;
  from: number;
  to: number;
  read: MotionValue<number>;
}) {
  const opacity = useTransform(read, [from, to], [0.16, 1]);
  return <motion.span style={{ opacity }}>{children} </motion.span>;
}

function Statement() {
  const still = useReducedMotion();
  const text = useRef<HTMLParagraphElement>(null);
  const { scrollYProgress } = useScroll({ target: text, offset: ["start 0.86", "end 0.52"] });

  const [plain, turn] = ABOUT_STATEMENT;
  const words = [...plain.split(" "), ...turn.split(" ")];
  const fill = (word: string, i: number) =>
    still ? (
      `${word} `
    ) : (
      <Word key={i} read={scrollYProgress} from={i / (words.length + 3)} to={(i + 4) / (words.length + 3)}>
        {word}
      </Word>
    );
  const split = plain.split(" ").length;

  return (
    <p ref={text} className={css.statement}>
      {words.slice(0, split).map(fill)}
      <span className={css.turn}>{words.slice(split).map((word, i) => fill(word, split + i))}</span>
    </p>
  );
}

export function About() {
  const still = useReducedMotion();
  const rise = (delay = 0) =>
    still
      ? {}
      : {
          initial: { opacity: 0, y: 28 },
          whileInView: { opacity: 1, y: 0 },
          viewport: { once: true, margin: "0px 0px -12% 0px" },
          transition: { duration: 1, ease: EASE, delay },
        };

  return (
    <section id="about" className={css.about}>
      <div className={css.inner}>
        <h2 className={css.tag}>About me</h2>
        <Statement />

        <div className={css.body}>
          {ABOUT_BODY.map((paragraph, i) => (
            <motion.p key={i} {...rise(i * 0.08)}>
              {paragraph}
            </motion.p>
          ))}
        </div>

        <dl className={css.facts}>
          {ABOUT_FACTS.map((fact, i) => (
            <motion.div key={fact.term} {...rise(i * 0.06)}>
              <dt>{fact.term}</dt>
              <dd>{fact.value}</dd>
            </motion.div>
          ))}
        </dl>
      </div>
    </section>
  );
}
