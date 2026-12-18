// The paddy deduction rule against the owner's checklist example:
// 2,500 kg net at 17.5% moisture and 1% impurity, bought at 14%.
//   npx tsx scripts/test-paddy-rules.mts
import assert from "node:assert/strict";
import { DEFAULT_RULE, deduct, ruleError, type PaddyRule } from "../lib/paddy-rules.ts";

const r = (p: Partial<PaddyRule>): PaddyRule => ({ ...DEFAULT_RULE, ...p });
const run = (p: Partial<PaddyRule>) => deduct(r(p), 2500, 17.5, 1);

assert.deepEqual([run({ method: "shrink" }).waterKg, run({ method: "shrink" }).payableKg], [102, 2373]);   // A
assert.deepEqual([run({ method: "perPoint" }).waterKg, run({ method: "perPoint" }).payableKg], [88, 2387]); // B
const c = run({ method: "perPoint", impurity: "allowance", allowance: 1 });
assert.deepEqual([c.dirtKg, c.payableKg], [0, 2412]);                                                      // C
const d = run({ method: "table" });                    // 17–18% band: 5.5%
assert.deepEqual([d.band?.v, d.waterKg, d.payableKg], [5.5, 138, 2337]);
const e = run({ method: "price" });                    // 17–20% band: 9% off the price, no weight off
assert.deepEqual([e.waterKg, e.priceCut, e.payableKg], [0, 9, 2475]);
const f = run({ method: "basket" });                   // 48 lb counted as a 46 lb basket
assert.deepEqual([f.waterKg, f.payableKg], [104, 2371]);

assert.equal(deduct(r({}), 2500, 13.8, 0).waterKg, 0, "dry paddy loses no water");
assert.equal(deduct(r({}), 2500, 30, 0).over, true, "wetter than the table uses its last band");
assert.equal(deduct(r({ roundKg: 0.1, method: "shrink" }), 2500, 17.5, 0).waterKg, 101.7);

assert.equal(ruleError(DEFAULT_RULE), null);
assert.equal(ruleError(r({ bands: { ...DEFAULT_RULE.bands, table: [{ upTo: 16, v: 2 }, { upTo: 15, v: 3 }] } })), "bandsRise");
assert.equal(ruleError(r({ bands: { ...DEFAULT_RULE.bands, table: [{ upTo: 15, v: 3 }, { upTo: 16, v: 2 }] } })), "bandsValue");
assert.equal(ruleError(r({ bands: { ...DEFAULT_RULE.bands, table: [] } })), "bandsEmpty");
assert.equal(ruleError(r({ method: "shrink", bands: { ...DEFAULT_RULE.bands, table: [] } })), null, "an unused table may be empty");
console.log("  paddy deduction rules: all checks pass");
