// The toll milling fee rule on one sample batch.
//   npx tsx scripts/test-toll-rules.mts
import assert from "node:assert/strict";
import { DEFAULT_TOLL, tollError, tollFee, type TollRule } from "../lib/toll-rules.ts";

const r = (p: Partial<TollRule>): TollRule => ({ ...DEFAULT_TOLL, roundKs: 1, ...p });
// 74 baskets milled into 980 kg head rice, 150 kg broken, 210 kg bran.
const b = { paddyTins: 74, headKg: 980, brokenKg: 150, branKg: 210, dried: false };

assert.equal(tollFee(r({}), b).cash, Math.round((980 / 49) * 1450));                           // 20 bags × 1,450 = 29,000
assert.equal(tollFee(r({ countBroken: true }), b).cash, Math.round((1130 / 49) * 1450));         // broken counts too
assert.equal(tollFee(r({ basis: "paddyTin", rate: 900 }), b).cash, 66600);                      // the old 900 a basket
assert.equal(tollFee(r({ basis: "riceKg", rate: 30 }), b).cash, 29400);
const d = tollFee(r({ dryingFee: 100 }), { ...b, dried: true });
assert.deepEqual([d.milling, d.drying, d.cash], [29000, 7400, 36400]);
assert.deepEqual(d.kind, { value: 150 * 1200 + 210 * 500, pays: 7400 }, "in kind still pays drying in cash");
assert.deepEqual(d.hybrid, { value: 105000, pays: 0 }, "bran worth more than the fee: pays nothing");
assert.equal(tollFee({ ...DEFAULT_TOLL }, b).cash, 29000, "rounds to 10 Ks");

assert.equal(tollError(DEFAULT_TOLL), null);
assert.equal(tollError(r({ settles: [] })), "settles");
assert.equal(tollError(r({ kindKeeps: [] })), "keeps");
assert.equal(tollError(r({ settles: ["cash"], kindKeeps: [] })), null, "an unused keep list may be empty");
assert.equal(tollError(r({ rate: 0 })), "rate");
assert.equal(tollError(r({ bagKg: 5 })), "bagKg");
console.log("  toll milling fee rules: all checks pass");
