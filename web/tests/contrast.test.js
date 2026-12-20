// WCAG AA contrast check of the palette in styles.css (computed, not by eye).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
function vars(block) {
  const out = {};
  for (const m of block.matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{6})/g)) out[m[1]] = m[2];
  return out;
}
const light = vars(css.slice(css.indexOf(":root"), css.indexOf("[data-theme=\"dark\"]")));
const dark = { ...light, ...vars(css.slice(css.indexOf("[data-theme=\"dark\"]"), css.indexOf("* {"))) };

const lum = (hex) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
export const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

const pairs = [
  ["ink", "bg", 4.5], ["ink", "card", 4.5], ["ink2", "bg", 4.5], ["ink2", "card", 4.5], ["ink2", "bg2", 4.5],
  ["cloud", "bg", 4.5], ["brick", "bg", 4.5],
  ["b0-ink", "b0", 4.5], ["b1-ink", "b1", 4.5], ["b2-ink", "b2", 4.5], ["b3-ink", "b3", 4.5],
  // band colours as graphics against the page (WCAG 1.4.11 non-text: 3:1)
  ["b0", "card", 3], ["b2", "card", 3], ["b3", "card", 3],
];

for (const [name, theme] of [["light", light], ["dark", dark]]) {
  test(`contrast (${name} theme)`, () => {
    const fails = [];
    for (const [fg, bg, min] of pairs) {
      const r = ratio(theme[fg], theme[bg]);
      if (r < min) fails.push(`${fg} on ${bg}: ${r.toFixed(2)} < ${min}`);
    }
    assert.deepEqual(fails, []);
  });
}

test("white text on header and buttons (light)", () => {
  assert.ok(ratio("#ffffff", light.paddy) >= 4.5);
  assert.ok(ratio("#2a1d12", light.mustard) >= 4.5);
});
