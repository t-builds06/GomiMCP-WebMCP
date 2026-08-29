import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { gunzipSync } from "node:zlib";
import { getDisposalRule, prepareBulkyPickup, resolveItem } from "../rule-engine.js";

const loadRules = async (name) => JSON.parse(gunzipSync(await fs.readFile(new URL(`../rules/${name}.json.gz`, import.meta.url))));
const midori = await loadRules("midori");
const aoba = await loadRules("aoba");
const rule = (city, itemId, context = {}) => getDisposalRule({ itemId, ...context }, city);

test("01 Aoba umbrella x1 is non-burnable", () => assert.equal(rule(aoba, "umbrella", { quantity: 1 }).rule.category, "non_burnable"));
test("02 Aoba umbrella x10 is bulky and 400 yen", () => {
  const result = rule(aoba, "umbrella", { quantity: 10 });
  assert.equal(result.rule.category, "bulky"); assert.equal(result.rule.fee, 400); assert.equal(result.rule.reservation_required, true);
});
test("03 Midori umbrella is small metal", () => assert.equal(rule(midori, "umbrella").rule.category, "small_metal"));
test("04 Aoba mobile battery is high-risk", () => assert.equal(rule(aoba, "mobile_battery").item.risk_level, "high"));
test("05 Midori mobile battery is high-risk", () => assert.equal(rule(midori, "mobile_battery").item.risk_level, "high"));
test("06 Aoba empty spray can follows empty rule", () => assert.equal(rule(aoba, "spray_can", { contents_remaining: false }).rule.category, "recyclable"));
test("07 Aoba non-empty spray can is high-risk non-burnable", () => {
  const result = rule(aoba, "spray_can", { contents_remaining: true }); assert.equal(result.rule.category, "non_burnable"); assert.equal(result.item.risk_level, "high");
});
test("08 Midori empty spray can follows empty rule", () => assert.equal(rule(midori, "spray_can", { contents_remaining: false }).rule.category, "cans_bottles"));
test("09 Midori non-empty spray can is high-risk small metal", () => {
  const result = rule(midori, "spray_can", { contents_remaining: true }); assert.equal(result.rule.category, "small_metal"); assert.equal(result.item.risk_level, "high");
});
test("10 spray can requires contents state", () => assert.deepEqual(rule(aoba, "spray_can").required, ["contents_remaining"]));
test("11 unknown item is not found", () => assert.equal(resolveItem("存在しない品目", midori).status, "not_found"));
test("12 vague battery wording is ambiguous", () => assert.equal(resolveItem("電池", midori).status, "ambiguous"));
test("13 collection day is not fabricated", () => assert.equal(rule(aoba, "umbrella").rule.collection_day, null));
test("14 high-risk pickup is blocked", () => assert.equal(prepareBulkyPickup({ itemId: "mobile_battery" }, midori).status, "manual_review_required"));
test("15 Aoba umbrella bundle keeps the declared 400 yen fee", () => {
  const result = prepareBulkyPickup({ itemId: "umbrella", quantity: 10 }, aoba);
  assert.equal(result.status, "confirmation_required");
  assert.equal(result.pickup.total_fee, 400);
});
