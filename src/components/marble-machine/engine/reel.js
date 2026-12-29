// The pictures of the film: loads them, has the browser's video decoder unpack the ones around the place where the
// visitor is, and keeps those ready on the graphics card. Any picture can be asked for at any time, in both directions.
//
// Every row of `gap` pictures stands alone and begins with a whole one ("k"). The rendered pictures ("p") build on each other. The
// ones between them ("b") are used by no other picture, so they are left out when the visitor scrolls fast.
import { download } from "@/lib/download";

/** How many files may be on their way at the same time. */
const LINES = 3;

/** So many pictures may be in the decoder. More would only be thrown away when the visitor turns round. */
const INSIDE = 12;

/** Forwards only somebody who goes through so many pictures in a second gets just the whole ones: they are far apart. */
const FLIGHT = 800;

/** After so many milliseconds in which nothing went in or came out, the decoder has to give out what it holds. */
const HOLD = 130;

/** This share of what the decoder can do is used, so that it never falls behind. */
const SURE = 0.8;

/**
 * gl: where the pictures are drawn. from: the folder with film.json. room: how many pictures stay on the graphics card.
 * able: about so many pictures a computer like this one can unpack in a second. place: the picture the visitor is at.
 * broken: is called when the film cannot be shown after all. after: its files are only asked for when this is over.
 */
export async function openReel({ gl, from, room, able, place: first, signal, broken, after }) {
  const film = JSON.parse(await (await download(from + "film.json", { signal, priority: "low" })).text());
  const { codec, width, height, count, kinds, order, sizes, starts } = film;
  const configs = await choose({
    codec,
    codedWidth: width,
    codedHeight: height,
    colorSpace: { primaries: "bt709", transfer: "iec61966-2-1", matrix: "bt709", fullRange: false },
  });

  // The pictures are stored in the order in which they have to be unpacked: a rendered one comes before those that lead to it.
  const many = kinds.length,
    shows = order.map((d, c) => d + c), // which picture each piece is
    piece = new Array(count), // and where each picture is
    begin = new Array(many), // where each piece begins in its file
    file = new Array(many),
    whole = new Array(many); // the piece its row begins with
  for (let c = 0, f = -1, at = 0, k = 0; c < many; c++) {
    if (c === starts[f + 1]) {
      f++;
      at = 0;
    }
    if (kinds[c] === "k") k = c;
    piece[shows[c]] = c;
    [begin[c], file[c], whole[c]] = [at, f, k];
    at += sizes[c];
  }
  const files = starts.map((c) => ({ first: shows[c], bytes: null, coming: null, tries: 0 }));

  const slots = Array.from({ length: room }, () => {
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    for (const [name, value] of [
      ["MIN_FILTER", gl.LINEAR],
      ["MAG_FILTER", gl.LINEAR],
      ["WRAP_S", gl.CLAMP_TO_EDGE],
      ["WRAP_T", gl.CLAMP_TO_EDGE],
    ])
      gl.texParameteri(gl.TEXTURE_2D, gl[`TEXTURE_${name}`], value);
    return { texture, i: -1 };
  });
  const ready = new Map(); // picture -> slot
  const inside = new Set(); // pictures in the decoder

  let decoder = null,
    use = 0, // which of the configs
    next = -1, // the piece the decoder can go on with, -1: it has to begin at a whole one
    place = first,
    way = 1, // where the visitor is, and which way they go
    rush = 0, // pictures in a second
    news = 0, // counts up whenever another picture is ready
    unpacked = 0, // so many pictures went through the decoder
    mishaps = 0,
    fine = 0, // pictures without a mishap
    busy = 0, // when a picture last went into the decoder or came out of it
    held = Boolean(after),
    over = false,
    loadedAll;
  const complete = new Promise((resolve) => (loadedAll = resolve));

  // ---------------------------------------------------------------- unpacking
  function open() {
    decoder = new VideoDecoder({ output: arrive, error: trouble });
    decoder.configure(configs[use]);
    inside.clear();
    next = -1;
  }

  /** Afterwards the decoder is closed, and feed() opens a new one. */
  function trouble(why) {
    if (over) return;
    fine = 0;
    // The browser takes a decoder away that nobody has used for a while. That is no mistake.
    if (why.name === "QuotaExceededError" || ++mishaps < 2) return;
    if (use < configs.length - 1) {
      // The graphics card says it can do it, and then does not: the processor takes over.
      use = configs.length - 1;
      mishaps = 0;
    } else if (mishaps > 3) broken(why);
  }

  // Which pictures are of use: all of them, every second one, the rendered ones, every second one of those, or only the
  // whole ones. And how many times faster the visitor can go with it than with all of them.
  const STRIDES = [1, 2, film.every, film.every * 2, film.gap],
    FASTER = [1, 1.9, 3.4, 4.2];
  let level = 0,
    stride = STRIDES[level],
    each = 1000 / able, // how many milliseconds the decoder takes for a picture when it has enough to do
    since = 0; // when it gave out the last one, or 0 if it had nothing more to do then

  /**
   * A busy computer unpacks as fast as ever, but its pictures come late. What helps is to ask for fewer of them: every
   * second one on time looks better than all of them at the wrong moment.
   */
  function hurry() {
    if (way < 0) return;
    const i = nearest(place);
    if (rush > 20 && i >= 0 && Math.abs(i - place) > Math.max(4, stride) && near(place)) each = Math.min(each * 1.04, 15);
  }

  /** Whether the files for this place, and for the way ahead, are here. */
  function near(p) {
    const here = files.findLastIndex((f) => f.first <= p);
    return [here, here + way].every((k) => !files[k] || files[k].bytes);
  }

  /** The faster the visitor goes, the more pictures are left out. A little slower is not yet a reason to change back. */
  function adapt() {
    each += (1000 / able - each) * 0.01; // a busy moment is forgotten after a while
    const can = SURE * Math.min(able * 1.5, 1000 / each),
      // backwards some have to be unpacked twice
      limit = (l) => (can * FASTER[l]) / (way > 0 ? 1 : 1 + 0.6 / STRIDES[l]);
    // Backwards every row has to be unpacked from its beginning, so there the whole ones alone go more evenly.
    const last = FASTER.length,
      most = way < 0 || rush > (level === last ? FLIGHT * 0.7 : FLIGHT) ? last : last - 1;
    while (level < most && rush > limit(level)) level++;
    level = Math.min(level, most);
    while (level > 0 && rush < limit(level - 1) * 0.7) level--;
    stride = STRIDES[level];
  }

  /** The picture closest to this one that can be shown, or -1. */
  function nearest(p) {
    let best = -1;
    for (const i of ready.keys()) if (best < 0 || Math.abs(i - p) < Math.abs(best - p)) best = i;
    return best;
  }

  /** So much less a picture is needed that already lies behind. Whoever scrolls on hardly needs those. */
  const past = () => (rush > 60 ? 4 : 1.7);

  /** How badly a picture is needed: 0 is now, more is later. */
  const later = (i) => {
    const d = (i - place) * way;
    return (d >= 0 ? d : -d * past() + 1) + (i % stride ? 1e4 : 0);
  };

  /** Just so far that everything wanted has room. More would be unpacked and thrown away again and again. */
  const reach = () => ((room - 3) * stride) / (1 + 1 / past());

  function arrive(frame) {
    const i = Math.round(frame.timestamp / 1000),
      now = performance.now();
    inside.delete(i);
    busy = now;
    if (since) each += (Math.min(now - since, 40) - each) * 0.04;
    since = inside.size > 3 ? now : 0;
    if (++fine > 400) mishaps = 0;
    // Some are only there because others build on them. Copying them would take longer than unpacking them.
    if (over || ready.has(i) || i % stride) {
      frame.close();
      return feed();
    }
    let slot = slots[0];
    for (const s of slots) {
      if (s.i < 0) {
        slot = s;
        break;
      }
      if (later(s.i) > later(slot.i)) slot = s;
    }
    if (slot.i >= 0 && later(slot.i) <= later(i)) return frame.close(); // everything here is needed more
    ready.delete(slot.i);
    gl.bindTexture(gl.TEXTURE_2D, slot.texture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, frame);
    frame.close();
    slot.i = i;
    ready.set(i, slot);
    news++;
    feed();
  }

  const loaded = (c) => c < many && files[file[c]].bytes;

  function put(c) {
    decoder.decode(
      new EncodedVideoChunk({
        type: kinds[c] === "k" ? "key" : "delta",
        timestamp: shows[c] * 1000,
        data: files[file[c]].bytes.subarray(begin[c], begin[c] + sizes[c]),
      }),
    );
    inside.add(shows[c]);
    busy = performance.now();
    unpacked++;
    next = c + 1;
  }

  /** The most needed picture that is neither here nor in the decoder. */
  function missing() {
    const far = reach(),
      here = Math.floor(place);
    let best = -1,
      need = far;
    for (let i = Math.max(0, Math.ceil(here - far)); i <= here + far && i < count; i++) {
      const c = piece[i];
      if (c === undefined || ready.has(i) || inside.has(i) || !loaded(c)) continue;
      const l = later(i);
      if (l < need) [best, need] = [i, l];
    }
    return best;
  }

  /** Whether a picture is worth unpacking on the way to another one. */
  const wanted = (c) => !ready.has(shows[c]) && later(shows[c]) < reach();

  /** The first piece after this one that others build on. */
  function following(c) {
    do c++;
    while (c < many && kinds[c] === "b");
    return c;
  }

  function feed() {
    if (over || document.hidden) return;
    if (decoder?.state !== "configured") open();
    while (inside.size < INSIDE) {
      const i = missing();
      if (i < 0) return;
      const c = piece[i],
        k = whole[c],
        goesOn = next > k && next <= c,
        alone = stride === film.gap;
      // Backwards the decoder has to begin again each time, which is worth it only for several pictures at once.
      if (!goesOn && way < 0 && rush > 60 && later(i) > reach() * 0.55) return;
      // A rendered picture leaves the decoder only when the next one goes in.
      const last = alone || kinds[c] === "b" ? c : Math.min(following(c), many - 1);
      for (let q = goesOn ? next : k; q <= last && loaded(q); q++)
        if (q === c || kinds[q] !== "b" || wanted(q)) put(q);
      if (alone || last === many - 1 || !loaded(last)) return push();
    }
  }

  /** Has the decoder give out everything it holds. After that it can only begin at a whole picture. */
  function push() {
    busy = performance.now();
    next = -1;
    decoder.flush().catch(() => {});
  }

  // ---------------------------------------------------------------- loading
  /** How far a file is from the visitor. Those behind them count more. */
  const far = (k) => {
    let here = files.length - 1;
    while (here > 0 && files[here].first > place) here--;
    return k >= here ? k - here : (here - k) * 2.5;
  };

  function load() {
    while (!over && !held) {
      let best = -1,
        last = -1, // the least needed one that is on its way
        lines = 0;
      files.forEach((f, k) => {
        if (f.coming) {
          lines++;
          if (last < 0 || far(k) > far(last)) last = k;
        } else if (!f.bytes && f.tries < 5 && (best < 0 || far(k) < far(best))) best = k;
      });
      if (best < 0) return lines || loadedAll();
      // With another film standing in, the piece the visitor looks at has the line for itself, so that it is sharp soon.
      if (after && files.some((f, k) => f.coming && far(k) === 0)) return;
      if (lines >= LINES) {
        // Whoever jumps to another place does not have to wait for what is no longer needed.
        if (far(best) > 0 || far(last) < 3) return;
        files[last].coming.abort();
        files[last].coming = null;
        files[last].tries--;
      }
      const one = files[best],
        coming = (one.coming = new AbortController());
      one.tries++;
      ask(`${from}${String(best).padStart(2, "0")}.film`, coming.signal)
        .then((answer) => answer.arrayBuffer())
        .then(
          (bytes) => (one.bytes = new Uint8Array(bytes)),
          () => coming.signal.aborted || new Promise((go) => setTimeout(go, 700 * one.tries)),
        )
        .then(() => {
          if (one.coming !== coming) return; // it was given up
          one.coming = null;
          if (over || signal.aborted) return;
          if (!one.bytes && one.tries > 4) return broken(new Error("the film does not load"));
          load();
          feed();
        });
    }
  }

  load();
  after?.then(() => {
    held = false;
    load();
  });

  return {
    film,
    /** Is over when nothing more has to be loaded. */
    all: complete,
    near,
    /** Whether the file with this picture is here. */
    has: (p) => Boolean(files[files.findLastIndex((f) => f.first <= p)]?.bytes),
    /** The visitor is at this picture and moves so many pictures in a second. */
    at(p, speed) {
      place = p;
      rush = Math.abs(speed);
      if (rush > 1.5) way = Math.sign(speed);
      hurry();
      adapt();
      load();
      feed();
      // The decoder holds the last pictures back until it is told that nothing follows.
      if (inside.size && performance.now() - busy > HOLD && decoder?.state === "configured") push();
    },
    picture: (i) => ready.get(i)?.texture,
    nearest,
    get news() {
      return news;
    },
    /** For measuring: how much of it is loaded, and what is ready. */
    state: () => ({
      files: files.filter((f) => f.bytes).length,
      of: files.length,
      ready: [...ready.keys()].sort((a, b) => a - b),
      inside: inside.size,
      mishaps,
      unpacked,
      able: Math.round(1000 / each),
      level,
    }),
    close() {
      over = true;
      files.forEach((f) => f.coming?.abort());
      if (decoder && decoder.state !== "closed") decoder.close();
      slots.forEach((s) => gl.deleteTexture(s.texture));
      ready.clear();
    },
  };
}

/**
 * What this browser can do, the best first. The graphics card unpacks twice as many pictures in the same time if it may
 * take its time with each. Where the processor has to do it, it would then hold many of them back.
 */
async function choose(config) {
  const can = [];
  for (const kind of [
    { hardwareAcceleration: "prefer-hardware", optimizeForLatency: false },
    { hardwareAcceleration: "no-preference", optimizeForLatency: true },
    { hardwareAcceleration: "prefer-software", optimizeForLatency: true },
  ]) {
    const { supported } = await VideoDecoder.isConfigSupported({ ...config, ...kind }).catch(() => ({}));
    if (supported) can.push({ ...config, ...kind });
  }
  if (!can.length) throw new Error(`this browser cannot decode ${config.codec}`);
  return can;
}

/** The film is large, so whatever else the page needs goes first. */
async function ask(url, signal) {
  const answer = await fetch(url, { signal, priority: "low" });
  if (!answer.ok) throw new Error(`${url}: ${answer.status}`);
  return answer;
}
