import { PROFILE } from "@/lib/content";

import css from "./desk-hero.module.css";
import { StandingName } from "./standing-name";

/**
 * The only words on the first screen, all to the right of me. The two roles are
 * set in the faces they work in, and the name stands on the table. Inside the
 * computer they are there `again`: the page has one <h1>, so there the name says
 * that it is a heading in another way.
 */
export function SceneType({ live, again = false }: { live: boolean; again?: boolean }) {
  const Name = again ? "p" : "h1";
  return (
    <div className={css.type} data-shown data-deep={-0.04} data-comes="0.7 0.6">
      <div className={css.column}>
        <p className={css.available}>Available for projects</p>

        <p className={css.roles}>
          <span className={css.developer}>Developer</span>{" "}
          <span className={css.and}>&amp;</span>{" "}
          <span className={css.designer}>Designer</span>
        </p>

        <Name className={css.name} {...(again && { role: "heading", "aria-level": 1 })}>
          <StandingName text={PROFILE.name} live={live} />
        </Name>
      </div>
    </div>
  );
}
