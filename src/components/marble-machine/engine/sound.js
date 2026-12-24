// What the machine sounds like. Everything is made here, there are no recordings. It follows the film: what moves makes a
// noise, and when the scroll rests it is quiet. `score` says when things happen, see score.json.
import { clamp, mix } from "./math.js";

const TAU = Math.PI * 2;

/** The notes of the metal teeth: five to the octave, so that any two of them sound well together. */
const note = (k) => 293.66 * 2 ** ([0, 2, 4, 7, 9][k % 5] / 12 + Math.floor(k / 5));

/** audio: an AudioContext. */
export function makeSound(audio, score) {
  const master = audio.createGain(),
    limit = audio.createDynamicsCompressor(),
    dry = audio.createGain(),
    room = audio.createConvolver(),
    wet = audio.createGain();
  master.gain.value = 0;
  limit.threshold.value = -10;
  limit.ratio.value = 12;
  limit.attack.value = 0.002;
  limit.release.value = 0.16;
  wet.gain.value = 0.22;
  dry.connect(master);
  dry.connect(room);
  room.connect(wet).connect(master);
  master.connect(limit).connect(audio.destination);

  const dice = (() => {
    let s = 7;
    return () => {
      s = (s * 16807) % 2147483647;
      return s / 2147483647;
    };
  })();
  const hiss = (seconds, make) => {
    const b = audio.createBuffer(2, Math.ceil(seconds * audio.sampleRate), audio.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c);
      for (let i = 0; i < d.length; i++) d[i] = make(i / audio.sampleRate, dice() * 2 - 1);
    }
    return b;
  };
  // a room with bare walls, about as big as a living room
  let dull = 0;
  room.buffer = hiss(1.1, (t, x) => {
    const k = Math.min(1, 0.08 + t * 1.1);
    dull += (x - dull) * (1 - k * 0.86);
    return t < 0.004 ? 0 : dull * Math.exp(-t * 6.2);
  });
  const noise = hiss(2, (_, x) => x);

  // ---------------------------------------------------------------- single sounds
  /** Tones that ring out: [how high, how loud, how long] each, as an instrument has them. */
  function ring(at, pitch, loud, tones, pan = 0) {
    const out = audio.createStereoPanner();
    out.pan.value = pan;
    out.connect(dry);
    for (const [h, a, d] of tones) {
      const f = pitch * h;
      if (f > 15000) continue;
      const o = audio.createOscillator(),
        g = audio.createGain();
      o.frequency.value = f;
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(loud * a, at + 0.0015);
      g.gain.exponentialRampToValueAtTime(loud * a * 0.001, at + d);
      o.connect(g).connect(out);
      o.start(at);
      o.stop(at + d + 0.01);
    }
  }
  /** A short burst of noise through a filter that can move. */
  function burst(at, loud, long, kind, from, to = from, q = 1, rise = 0.001) {
    const s = audio.createBufferSource(),
      f = audio.createBiquadFilter(),
      g = audio.createGain();
    s.buffer = noise;
    s.loop = true;
    f.type = kind;
    f.Q.value = q;
    f.frequency.setValueAtTime(from, at);
    f.frequency.exponentialRampToValueAtTime(to, at + long);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(loud, at + rise);
    g.gain.exponentialRampToValueAtTime(0.0001, at + long);
    s.connect(f).connect(g).connect(dry);
    s.start(at, dice() * 1.5);
    s.stop(at + long + 0.02);
  }
  /** A skin or a heavy thing: a deep tone that falls. */
  function thump(at, loud, from, to, long) {
    const o = audio.createOscillator(),
      g = audio.createGain();
    o.frequency.setValueAtTime(from, at);
    o.frequency.exponentialRampToValueAtTime(to, at + long * 0.6);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(loud, at + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, at + long);
    o.connect(g).connect(dry);
    o.start(at);
    o.stop(at + long + 0.02);
  }

  const BRASS = [
      [1, 1, 1.5],
      [2.756, 0.42, 0.7],
      [5.404, 0.2, 0.28],
      [8.93, 0.1, 0.1],
    ], // a bar that lies free
    STEEL = [
      [1, 0.8, 0.16],
      [2.31, 0.6, 0.12],
      [3.87, 0.5, 0.07],
      [6.1, 0.3, 0.04],
    ],
    WOOD = [
      [1, 1, 0.075],
      [2.4, 0.5, 0.04],
      [4.1, 0.22, 0.02],
    ],
    TOOTH = [
      [1, 1, 1.9],
      [2.002, 0.16, 0.9],
      [6.27, 0.2, 0.16],
      [17.5, 0.05, 0.03],
    ]; // a bar held at one end

  const click = (at, loud = 0.12, pitch = 1900) => {
    ring(at, pitch * mix(0.96, 1.04, dice()), loud, STEEL);
    burst(at, loud * 0.5, 0.02, "highpass", 3500);
  };
  const clack = (at, loud, pitch, pan = 0) => {
    ring(at, pitch * mix(0.94, 1.06, dice()), loud, WOOD, pan);
    burst(at, loud * 0.35, 0.014, "bandpass", 2600, 1800, 0.8);
  };
  const chime = (at, k) => {
    ring(at, [523.25, 587.33, 659.25, 783.99, 880][k], 0.2, BRASS, -0.3 + k * 0.15);
    clack(at, 0.13, 620);
  };
  const pluck = (at, k, loud) => {
    ring(at, note(k), loud, TOOTH, (k / 15 - 0.5) * 0.7);
    burst(at, loud * 0.16, 0.012, "highpass", 4200);
  };

  const e = score.events;
  /** What happens once, when the film passes it on its way forward. */
  const once = [
    [e.gate, (t) => click(t, 0.09, 1500)],
    ...e.steps.map((T, k) => [T, (t) => chime(t, k)]),
    [e.on1, (t) => click(t, 0.13, 1250)],
    [e.pad, (t) => (click(t, 0.08, 900), burst(t, 0.05, 0.09, "bandpass", 900, 500))],
    [e.down, (t) => click(t, 0.13, 1100)],
    [e.ring[0], (t) => clack(t, 0.16, 330)],
    [e.ring[1], (t) => click(t, 0.1, 1200)],
    ...e.herd.map((T, k) => [T, (t) => clack(t, 0.2, 700 + k * 17, -0.5 + k * 0.05)]),
    [e.trip, (t) => click(t, 0.12, 800)],
    [
      e.slam,
      (t) => (
        thump(t, 0.75, 120, 46, 0.42),
        ring(
          t,
          310,
          0.13,
          BRASS.map(([h, a, d]) => [h, a, d * 0.6]),
        ),
        burst(t, 0.3, 0.09, "lowpass", 1500, 300)
      ),
    ],
    [e.press, (t) => (clack(t, 0.3, 240), thump(t, 0.3, 160, 80, 0.12))],
    [
      e.open,
      (t) => {
        thump(t + 0.02, 0.8, 105, 50, 0.4); // the drum on the stage, and its cymbal
        burst(t + 0.02, 0.3, 1.9, "highpass", 5200, 3800, 0.4, 0.004);
        ring(t + 0.02, 431, 0.05, [
          [1, 1, 1.2],
          [1.483, 0.9, 1],
          [2.13, 0.8, 0.9],
          [2.94, 0.8, 0.8],
          [4.27, 0.6, 0.6],
          [6.81, 0.5, 0.5],
        ]);
        burst(t, 0.12, 0.8, "bandpass", 500, 1500, 0.7, 0.3); // the curtain
        for (let k = 0; k < 7; k++) click(t + 0.12 + k * 0.05, 0.035, 2600 + k * 120); // the letters light up
      },
    ],
    [e.rail4, (t) => click(t, 0.13, 1000)],
    [e.jump, (t) => (click(t, 0.08, 1400), burst(t, 0.12, 0.75, "bandpass", 500, 1700, 1.4, 0.35))],
    [e.land, (t) => (clack(t, 0.32, 300), click(t, 0.12, 1050), thump(t, 0.3, 140, 70, 0.14))],
    [e.out, (t) => click(t, 0.09, 1300)],
  ].sort((a, b) => a[0] - b[0]);

  // ---------------------------------------------------------------- what lasts
  const steady = (() => {
    const s = audio.createBufferSource();
    s.buffer = noise;
    s.loop = true;
    s.start();
    return s;
  })();
  /** Noise through a row of narrow filters, as if it came out of a body with these tones. */
  const body = (tones) => {
    const out = audio.createGain();
    out.gain.value = 0;
    out.connect(dry);
    const filters = tones.map(([f, q, a]) => {
      const b = audio.createBiquadFilter(),
        g = audio.createGain();
      b.type = "bandpass";
      b.frequency.value = f;
      b.Q.value = q;
      g.gain.value = a;
      steady.connect(b).connect(g).connect(out);
      return [b, f];
    });
    return {
      gain: out.gain,
      tune: (k) => filters.forEach(([b, f]) => b.frequency.setTargetAtTime(f * k, audio.currentTime, 0.05)),
    };
  };
  const onSteel = body([
      [420, 2, 0.8],
      [1130, 9, 1.4],
      [2280, 12, 1],
      [3720, 10, 0.5],
    ]),
    onWood = body([
      [96, 3, 2.2],
      [210, 5, 1.6],
      [470, 7, 0.7],
      [980, 8, 0.2],
    ]),
    chalk = body([
      [2900, 3, 1],
      [5200, 4, 0.7],
    ]);

  const drone = (() => {
    const out = audio.createGain(),
      soft = audio.createBiquadFilter();
    out.gain.value = 0;
    soft.type = "lowpass";
    soft.frequency.value = 1500;
    soft.connect(out).connect(dry);
    const motors = [148, 151.5, 155, 149.6].map((f, i) => {
      const o = audio.createOscillator(),
        g = audio.createGain();
      o.type = "sawtooth";
      o.frequency.value = f;
      g.gain.value = 0.22 + i * 0.01;
      o.connect(g).connect(soft);
      o.start();
      return [o, f];
    });
    return {
      gain: out.gain,
      tune: (k) => motors.forEach(([o, f]) => o.frequency.setTargetAtTime(f * k, audio.currentTime, 0.08)),
    };
  })();

  const table = (list, x) => {
    const i = clamp(Math.floor(x), 0, list.length - 1);
    return list[i];
  };
  const fed = (T) => {
    const x = clamp(T * 10, 0, score.feed.length - 1.001),
      i = Math.floor(x);
    return mix(score.feed[i], score.feed[i + 1], x - i);
  };

  let was = null,
    loud = false,
    ticks = 0;
  const to = (param, value, time = 0.05) => param.setTargetAtTime(value, audio.currentTime, time);
  const hush = () => [onSteel, onWood, chalk, drone].forEach((x) => to(x.gain, 0, 0.06));

  return {
    /** On or off, without a crack. */
    turn(on) {
      loud = on;
      to(master.gain, on ? 0.78 : 0, on ? 0.08 : 0.04);
      if (!on) hush();
    },
    /** The film is at T now, dt seconds after the last call. T is -1 when it cannot be seen. */
    at(T, dt) {
      if (!loud || T < 0) {
        if (was !== null) hush();
        was = null;
        return;
      }
      const from = was ?? T,
        now = audio.currentTime + 0.005;
      was = T;
      const pace = dt > 0 ? (T - from) / dt : 0, // how much of the film goes by in a second
        far = Math.abs(T - from);
      if (far > 0.5) return hush(); // a jump, not a way
      for (const [at, play] of once)
        if (from < at && at <= T) play(now + ((at - from) / Math.max(1e-6, T - from)) * dt);
      const [speed, ground] = table(score.roll, T * 20),
        v = speed * Math.abs(pace), // units a second
        level = clamp(v / 9) ** 0.8;
      to(onSteel.gain, ground === 1 ? level * 0.12 : 0);
      const round =
        T < e.ring[1] ? 0.65 + 0.35 * Math.sin(((T - e.ring[0]) / (e.ring[1] - e.ring[0])) * TAU * 2) : 1; // it comes closer and goes away again
      to(onWood.gain, ground === 2 ? level * round * 0.34 : 0);
      onSteel.tune(mix(0.8, 1.25, clamp(v / 12)));
      onWood.tune(mix(0.8, 1.3, clamp(v / 12)));
      const air = clamp((T - e.up + 0.35) / 0.4) * clamp((e.down + 0.3 - T) / 0.3);
      to(drone.gain, air * 0.085 * clamp(Math.abs(pace) / 0.35));
      drone.tune(mix(0.92, 1.22, clamp(Math.abs(pace) / 1.6)));
      const writes =
        T > 10.45 && T < 11.25 ? clamp(Math.abs(pace) / 0.5) * (Math.sin(T * 210) > -0.2 ? 1 : 0.1) : 0;
      to(chalk.gain, writes * 0.05, 0.012);
      // the paper: every hole that passes lets its tooth ring, in both directions
      const a = fed(from),
        b = fed(T);
      let n = 0;
      if (a !== b)
        for (const [s, k] of score.notes) {
          if (!((a < s && s <= b) || (b < s && s <= a)) || n++ > 7) continue;
          pluck(now + (Math.abs(s - a) / Math.abs(b - a)) * dt, k, 0.17);
        }
      // and the wheels in the box click on
      const t = Math.floor(b * 5.5);
      if (t !== ticks && b > 0.02) burst(now, 0.022, 0.012, "bandpass", 3300, 2600, 3);
      ticks = t;
    },
    close() {
      hush();
      master.disconnect();
      steady.stop();
    },
  };
}
