/**
 * A weak line cuts downloads off now and then. Next never asks again for the scripts that start the page, so
 * without one of them it would stay shut for good. Here every script, stylesheet and picture that gets lost is
 * asked for again, three times. If a script still does not come, the page opens the way it does where scripts
 * are switched off: what is in <noscript> is plain text for this browser, until it is put in as HTML.
 *
 * It goes into the page as text (see layout.tsx), so that it runs before everything else. That is why it cannot
 * use anything from outside.
 */
export function askAgain() {
  const asked = new Map<unknown, { first: Element; times: number }>();
  /** Nothing has come to life yet: see Wall in entry.tsx. */
  const shut = () => document.querySelector("[data-behind='shut']:not([inert])");

  /** Asks for it once more in a moment. After three times it returns the element that was there first. */
  const again = (lost: Element) => {
    const url = lost.getAttribute("src") ?? lost.getAttribute("href") ?? "";
    const key = lost instanceof HTMLImageElement ? lost : url;
    const { first, times } = asked.get(key) ?? { first: lost, times: 0 };
    if (lost !== first) lost.remove();
    if (times === 3) return first;
    asked.set(key, { first, times: times + 1 });
    setTimeout(() => {
      if (lost instanceof HTMLImageElement) {
        // Safari does not ask twice for the same address, so it gets a new one.
        lost.src = `${(lost.currentSrc || url).split("?")[0]}?${times}`;
        lost.removeAttribute("srcset");
        return;
      }
      const next = document.createElement(lost.tagName);
      for (const { name, value } of lost.attributes) next.setAttribute(name, value);
      first.after(next);
    }, 300 * 3 ** times);
  };

  const onLost = (event: Event) => {
    const lost = event.target;
    if (!event.isTrusted || !(lost instanceof Element)) return;
    if (!lost.matches("script[src], link[rel=stylesheet], img[src]")) return;
    const first = again(lost);
    if (lost.tagName !== "SCRIPT") return;
    if (!first) {
      // Whoever waits for the script would give up on it now.
      event.stopImmediatePropagation();
    } else if (shut()) {
      for (const part of document.querySelectorAll("noscript")) part.outerHTML = part.textContent;
      document.querySelector(":target")?.scrollIntoView();
    } else if (lost !== first) {
      first.dispatchEvent(new Event("error"));
    }
  };
  addEventListener("error", onLost, true);

  // Safari comes here only after the stylesheets, and does not tell what was lost until then.
  for (const image of document.images) {
    if (image.complete && image.src && !image.naturalWidth) again(image);
  }
  for (const sheet of document.querySelectorAll<HTMLLinkElement>("link[rel=stylesheet]")) {
    try {
      void sheet.sheet?.cssRules;
    } catch {
      again(sheet); // it is one of ours, so it can only be locked because it is broken
    }
  }
  // A lost script leaves no trace, but the page does not come to life. To run the others twice does no harm.
  addEventListener("load", () => {
    setTimeout(() => {
      if (shut()) document.querySelectorAll("script[src]:not([nomodule])").forEach(again);
    }, 3000);
  });
}
