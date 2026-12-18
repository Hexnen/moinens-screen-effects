// the CSS stand-in (no OffscreenCanvas): a lasting state set before the renderer started is drawn once it starts
import { ta, eq } from "./_t.mjs";
import { createOverlay } from "../../scripts/render/overlay.mjs";

const fakeEl = () => {
  const parts = new Map();
  return {
    dataset: {}, style: { setProperty() {} }, classList: { add() {}, toggle() {}, remove() {} }, isConnected: true,
    setAttribute() {}, after() {}, remove() {}, getBoundingClientRect: () => ({ width: 0, height: 0 }),
    querySelector(s) { if (!parts.has(s)) parts.set(s, fakeEl()); return parts.get(s); }
  };
};

await ta("css fallback: a state held before start() is on the overlay after it", async () => {
  const had = globalThis.document;
  globalThis.document = { createElement: fakeEl, getElementById: () => null, body: { prepend() {} } };
  try {
    const o = createOverlay();
    o.setStates({ dying: true });          // (the watcher draws the worn states before the idle-time start)
    eq(await o.start(), "css");
    eq(o.el.dataset.states, "dying");
    o.destroy();
  } finally { globalThis.document = had; }
});
