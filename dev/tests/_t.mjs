// a tiny test helper: t(name, fn) collects; ok / eq / near assert
export const results = [];
export function t(name, fn) { try { fn(); results.push({ name, ok: true }); } catch (err) { results.push({ name, ok: false, err: String(err?.message ?? err) }); } }
export async function ta(name, fn) { try { await fn(); results.push({ name, ok: true }); } catch (err) { results.push({ name, ok: false, err: String(err?.message ?? err) }); } }
export function ok(v, msg = "expected true") { if (!v) throw new Error(msg); }
export function eq(a, b, msg = "") { const sa = JSON.stringify(a), sb = JSON.stringify(b); if (sa !== sb) throw new Error(`${msg} ${sa} !== ${sb}`); }
export function near(a, b, eps = 1e-6, msg = "") { if (!(Math.abs(a - b) <= eps)) throw new Error(`${msg} ${a} !~ ${b}`); }
