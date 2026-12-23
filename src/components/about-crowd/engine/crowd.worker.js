// Moves the people in a thread of its own, so that scrolling never has to wait for it.
import { makeSim } from "./sim.js";

let sim = null;
self.onmessage = ({ data }) => {
  if (data.setup) {
    sim = makeSim(data.setup);
    if (data.settle) sim.settle(data.settle);
    for (let k = 0; k < data.moments; k++) sim.step(1 / 30, data.want, data.camera, { on: false });
  } else if (data.cheer) return sim.cheer(...data.cheer);
  else
    for (let left = data.dt; left > 0.0005; left -= 0.04)
      sim.step(Math.min(left, 0.04), data.want, data.camera, data.pointer);
  const live = data.live ?? new Float32Array(sim.live.length),
    density = data.density ?? new Uint8Array(sim.density.length);
  live.set(sim.live);
  density.set(sim.density);
  self.postMessage(
    {
      live,
      density,
      act: sim.act,
      covered: sim.covered,
      clock: sim.clock,
      dais: sim.dais,
      spot: sim.spot,
      you: sim.you,
    },
    [live.buffer, density.buffer],
  );
};
