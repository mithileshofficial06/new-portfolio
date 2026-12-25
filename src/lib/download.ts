/** Gets a file. A weak line cuts that off now and then, also halfway, so it is asked for up to four times. */
export async function download(url: string, init: RequestInit & { signal: AbortSignal }) {
  for (let times = 0; ; times++) {
    try {
      const answer = await fetch(url, init);
      if (!answer.ok) throw new Error(`no file at ${url}`);
      return await answer.blob();
    } catch (why) {
      if (times === 3 || init.signal.aborted) throw why;
      await new Promise((next) => setTimeout(next, 300 * 3 ** times));
    }
  }
}
