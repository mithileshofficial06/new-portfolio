// Small helpers that every part uses.
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const mix = (a, b, t) => a + (b - a) * t;
export const smooth = (t) => t * t * (3 - 2 * t);
export const follow = (dt, time) => 1 - Math.exp(-dt / time);

/** Goes smoothly through a table of [x, y], and stays at its first and last value outside of it. */
export function along(table, x) {
  let i = 0;
  while (i < table.length - 2 && x > table[i + 1][0]) i++;
  const [a, b] = [table[i], table[i + 1]];
  return mix(a[1], b[1], smooth(clamp((x - a[0]) / (b[0] - a[0]))));
}
