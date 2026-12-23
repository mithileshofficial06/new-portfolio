/**
 * Preparing the ring of projects keeps the graphics card and the browser busy for moments at a time.
 * That must not happen while something moves, so the desk says when nothing does, and the work is done
 * then, one small step after the other.
 */
let calm = false;
const waiting = new Set<() => void>();

export function setCalm(now: boolean) {
  calm = now;
  if (!calm) return;
  waiting.forEach((go) => go());
  waiting.clear();
}

/** A gap between two frames. */
const gap = () =>
  new Promise<void>((resolve) => {
    if ("requestIdleCallback" in window) window.requestIdleCallback(() => resolve(), { timeout: 400 });
    else setTimeout(resolve, 30);
  });

let line = Promise.resolve();

/** Resolves in a quiet moment that nobody else has been given. Do one thing in it, and ask again. */
export function calmly(signal: AbortSignal) {
  line = line.then(async () => {
    if (signal.aborted) return;
    while (!calm) await new Promise<void>((resolve) => waiting.add(resolve));
    await gap();
  });
  return line.then(() => signal.throwIfAborted());
}
