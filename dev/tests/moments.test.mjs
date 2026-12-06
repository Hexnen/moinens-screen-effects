import { ta, ok, eq } from "./_t.mjs";
import { createMoments, QUIET, CRIT_LATE } from "../../scripts/core/moments.mjs";

/* a fake clock with timers we advance by hand */
function clock() {
  let now = 0, id = 0; const timers = new Map();
  return {
    now: () => now, setTimer: (f, ms) => { timers.set(++id, { f, at: now + ms }); return id; }, clearTimer: (i) => timers.delete(i),
    async run(ms) { const end = now + ms; for (;;) { const due = [...timers.entries()].filter(([, x]) => x.at <= end).sort((a, b) => a[1].at - b[1].at)[0]; if (!due) break; timers.delete(due[0]); now = due[1].at; due[1].f(); await new Promise((r) => setTimeout(r, 0)); } now = end; await new Promise((r) => setTimeout(r, 0)); }
  };
}
const mk = (gate) => { const c = clock(), out = []; const m = createMoments({ ...c, gate, play: (l) => out.push(...l) }); return { c, m, out }; };

await ta("health and resolve inside QUIET make one moment: a hit and stress", async () => {
  const { c, m, out } = mk();
  m.drop("a", { stat: "health", strength: 0.5 }); await c.run(50); m.drop("a", { stat: "resolve", strength: 0.3 });
  await c.run(QUIET - 10); eq(out.length, 0, "still quiet");
  await c.run(50); eq(out.map((e) => e.kind), ["hit", "stress"]);
});
await ta("an injury in the same moment makes it a crit (worst tier)", async () => {
  const { c, m, out } = mk();
  m.drop("a", { stat: "health", strength: 0.9 }); m.crit("a", "wound"); m.crit("a", "lethal");
  await c.run(QUIET + 10); eq(out.length, 1); eq(out[0].kind, "crit"); eq(out[0].tier, "lethal"); ok(out[0].strength >= 0.9);
});
await ta("an injury that comes while the moment waits for its blow still joins it", async () => {
  let open; const gate = () => new Promise((r) => { open = r; });
  const { c, m, out } = mk(gate);
  m.drop("a", { stat: "health", strength: 0.6 }); await c.run(QUIET + 5);
  ok(m.waiting("a")); eq(m.crit("a", "grave"), "joined");
  open(); await c.run(1); eq(out.map((e) => e.kind), ["crit"]);
});
await ta("a late injury after a played hit is a follow-up wave; after CRIT_LATE a new moment", async () => {
  const { c, m, out } = mk();
  m.drop("a", { stat: "health", strength: 0.6 }); await c.run(QUIET + 5);
  eq(m.crit("a", "wound"), "followUp"); eq(out.at(-1).followUp, true);
  m.drop("b", { stat: "health", strength: 0.6 }); await c.run(QUIET + 5); await c.run(CRIT_LATE + 10);
  eq(m.crit("b", "wound"), "new"); await c.run(QUIET + 5); eq(out.at(-1).kind, "crit");
});
await ta("characters are separate", async () => {
  const { c, m, out } = mk();
  m.drop("a", { stat: "health", strength: 0.4 }); m.drop("b", { stat: "resolve", strength: 0.4 });
  await c.run(QUIET + 5); eq(out.map((e) => `${e.key}:${e.kind}`).sort(), ["a:hit", "b:stress"]);
});
await ta("a failing gate still plays", async () => {
  const { c, m, out } = mk(async () => { throw new Error("x"); });
  m.drop("a", { stat: "health", strength: 0.4 }); await c.run(QUIET + 5); eq(out.length, 1);
});
