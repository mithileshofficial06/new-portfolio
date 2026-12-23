import css from "./desk-hero.module.css";
import { Photo } from "./photo";
import { SceneType } from "./scene-type";

/**
 * The first page inside the computer: the desk again, exactly as it was before
 * the click, and from here the site scrolls. It is what the monitor shows, and
 * it is still there when the camera has gone in.
 */
export function Home({
  picture,
  cue,
  live,
}: {
  picture: React.Ref<HTMLDivElement>;
  cue: React.Ref<HTMLAnchorElement>;
  live: boolean;
}) {
  return (
    <div className={css.room}>
      <div ref={picture} className={`${css.plate} ${css.side}`}>
        <Photo
          view="side"
          alt="Mithilesh at a long wooden desk, a Spider-Man mug in one hand and the other on the mouse, looking at a red computer"
        />
      </div>
      <SceneType live={live} again />
      <a ref={cue} href="#about" className={css.cue}>
        Scroll
        <span className="sr-only"> to about me</span>
      </a>
    </div>
  );
}
