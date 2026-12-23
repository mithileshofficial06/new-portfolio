// The crowd as the page sees it: moved in a thread of its own, or right here where that is not possible.
import { makeSim } from "./sim.js";

/** What the renderer and the camera need to know that never changes. */
const fixed = (cast, N, shapes) => {
  const kinds = cast.length - 1;
  return {
    N,
    kinds,
    shapes,
    ranges: Array.from({ length: kinds }, (_, k) => [
      Math.ceil((k * N) / kinds),
      Math.ceil(((k + 1) * N) / kinds),
    ]),
    youKind: cast.findIndex((c) => c.name === "Male_Adult_08"),
    MAP: 128,
    AREA: 160,
  };
};

/** first: { want, camera, settle, moments }, how things stand when the film begins, and how many moments the crowd gets to get there. here: do not use a thread. */
export async function makeCrowd({ dots, motions, cast, shapes }, first, here, pause) {
  const setup = { dots, motions, cast, shapes };
  if (!here) {
    try {
      return await away(setup, first);
    } catch (e) {
      console.warn("The crowd moves on the page itself:", e.message);
    }
  }
  const sim = makeSim(setup);
  if (first.settle) sim.settle(first.settle);
  for (let k = 0; k < first.moments; k++) {
    sim.step(1 / 30, first.want, first.camera, { on: false });
    if (k % 3 === 2) await pause();
  }
  return sim;
}

function away(setup, first) {
  const worker = new Worker(new URL("./crowd.worker.js", import.meta.url), { type: "module" });
  return new Promise((ready, failed) => {
    let busy = true,
      owed = 0,
      spare = {};
    const crowd = {
      ...fixed(setup.cast, setup.dots.count, setup.shapes),
      act: 1,
      covered: 0,
      clock: 0,
      live: null,
      density: null,
      dais: null,
      spot: null,
      you: null,
      /** Asks for the next moment. The picture is drawn with the last one that is finished. */
      step(dt, want, camera, pointer) {
        owed = Math.min(owed + dt, 0.12);
        if (busy) return;
        busy = true;
        const { live, density } = spare;
        spare = {};
        worker.postMessage(
          {
            dt: owed,
            want,
            camera: { eye: camera.eye },
            pointer: { on: pointer.on, place: pointer.place },
            live,
            density,
          },
          live ? [live.buffer, density.buffer] : [],
        );
        owed = 0;
      },
      cheer: (x, z) => worker.postMessage({ cheer: [x, z] }),
      stop: () => worker.terminate(),
    };
    const late = setTimeout(() => {
      worker.terminate();
      failed(new Error("the thread did not answer"));
    }, 15000);
    worker.onerror = (e) => {
      clearTimeout(late);
      worker.terminate();
      failed(new Error(e.message || "the thread did not start"));
    };
    worker.onmessage = ({ data }) => {
      spare = { live: crowd.live ?? undefined, density: crowd.density ?? undefined };
      Object.assign(crowd, data);
      busy = false;
      if (late) {
        clearTimeout(late);
        ready(crowd);
      }
    };
    const { want, camera, settle, moments } = first;
    worker.postMessage({ setup, want, camera: { eye: camera.eye }, settle, moments });
  });
}
