import { t, ok, eq } from "./_t.mjs";
import { seesMoment, wornBy } from "../../scripts/core/audience.mjs";

t("owners: only a player owner", () => {
  ok(seesMoment({ isGM: false, owns: true, playerOwned: true, audience: "owners" }));
  ok(!seesMoment({ isGM: true, owns: true, playerOwned: true, audience: "owners" }), "the GM owns everything: not by ownership");
  ok(!seesMoment({ isGM: false, owns: false, playerOwned: true, tokenVisible: true, audience: "owners" }));
});
t("ownersGm: the GM sees player characters only", () => {
  ok(seesMoment({ isGM: true, owns: true, playerOwned: true, audience: "ownersGm" }));
  ok(!seesMoment({ isGM: true, owns: true, playerOwned: false, audience: "ownersGm" }), "an NPC's blow is not a screen effect");
  ok(!seesMoment({ isGM: false, owns: false, playerOwned: true, tokenVisible: true, audience: "ownersGm" }));
});
t("all: every seat that sees the token of a player character", () => {
  ok(seesMoment({ isGM: false, owns: false, playerOwned: true, tokenVisible: true, audience: "all" }));
  ok(!seesMoment({ isGM: false, owns: false, playerOwned: true, tokenVisible: false, audience: "all" }));
  ok(!seesMoment({ isGM: false, owns: false, playerOwned: false, tokenVisible: true, audience: "all" }));
  ok(seesMoment({ isGM: true, owns: true, playerOwned: true, tokenVisible: true, audience: "all" }));
});
t("unknown audience falls back to owners", () => {
  ok(!seesMoment({ isGM: true, owns: true, playerOwned: true, audience: "bogus" }));
});
t("wornBy: player -> last controlled owned token, else newest owned, else character", () => {
  const c = [{ id: "a", owns: true, playerOwned: true }, { id: "b", owns: false, playerOwned: true }, { id: "c", owns: true, playerOwned: true }];
  eq(wornBy({ isGM: false, controlled: c, lastControlled: "a", character: { id: "z" } }), "a");
  eq(wornBy({ isGM: false, controlled: c, lastControlled: "b", character: { id: "z" } }), "c");
  eq(wornBy({ isGM: false, controlled: [], character: { id: "z" } }), "z");
  eq(wornBy({ isGM: false, controlled: [], character: null }), null);
});
t("wornBy: GM wears nothing with owners, a player character's token otherwise, never an assigned character", () => {
  const c = [{ id: "pc", owns: true, playerOwned: true }, { id: "npc", owns: true, playerOwned: false }];
  eq(wornBy({ isGM: true, audience: "owners", controlled: c }), null);
  eq(wornBy({ isGM: true, audience: "ownersGm", controlled: c, lastControlled: "npc" }), "pc");
  eq(wornBy({ isGM: true, audience: "all", controlled: [], character: { id: "x" } }), null);
});
