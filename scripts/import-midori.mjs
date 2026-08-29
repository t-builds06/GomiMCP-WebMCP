import { categoryResult, highRisk, loadCsv, recordsFromCsv, stableId, writeDataset } from "./import-lib.mjs";

const url = "https://www.city.kawasaki.jp/300/cmsfiles/contents/0000075/75059/GarbageSortingList_ja.csv";
const snapshot = new URL("../data/source/kawasaki-items.csv", import.meta.url);
const output = new URL("../rules/midori.json", import.meta.url);
const records = recordsFromCsv(await loadCsv(url, snapshot));
const skippedRows = [];
const manualOverrides = ["かさ（30cm以上でも小物金属）", "スプレー缶（中身の有無を条件化）"];

function makeRules(primary, detail, note) {
  const thresholdMatch = note.match(/最長辺\s*(30|50)\s*(?:cm|㎝)/i);
  if (detail && thresholdMatch && /以上/.test(note)) {
    const threshold = Number(thresholdMatch[1]);
    const large = /未満[^。]*?(?:は|ものは)([^。/]+?)(?:として|に)/.test(note) ? primary : detail;
    const small = large === primary ? detail : primary;
    return [
      { priority: 1, conditions: { longest_side_cm: { gte: threshold } }, result: categoryResult(large, null, note) },
      { priority: 2, conditions: { longest_side_cm: { lt: threshold } }, result: categoryResult(small, null, note) }
    ];
  }
  return [{ priority: 10, conditions: {}, result: categoryResult(primary || detail, null, note) }];
}

const items = records.filter((record) => {
  if (!record["品目名"] || !record.ID) { skippedRows.push({ row: record.__row, reason: "missing ID or item name" }); return false; }
  return record["品目名"] !== "スプレー缶";
}).map((record) => {
  const name = record["品目名"];
  const note = record["出し方のポイント"];
  const aliases = [name, record["読み"], ...record["類似語"].split(/[ 　]+/)].filter(Boolean);
  return {
    id: stableId("midori", record.ID, name), names: { ja: name, en: null }, aliases: [...new Set(aliases)],
    risk_level: highRisk(name, note) ? "high" : "low", source_row: record.__row,
    rules: makeRules(record["出し方（一覧）"], record["出し方（詳細）"], note)
  };
});

const umbrella = items.find((item) => item.names.ja === "かさ");
if (umbrella) { umbrella.id = "umbrella"; umbrella.names = { ja: "傘", en: "umbrella" }; umbrella.aliases.push("傘", "umbrella", "壊れた傘"); }
const mobile = items.find((item) => item.names.ja === "モバイルバッテリー");
if (mobile) { mobile.id = "mobile_battery"; mobile.names.en = "mobile battery"; mobile.aliases.push("power bank", "携帯バッテリー"); mobile.risk_level = "high"; }

const sprayRecord = records.find((record) => record["品目名"] === "スプレー缶");
items.push({
  id: "spray_can", names: { ja: "スプレー缶", en: "spray can" },
  aliases: ["スプレー缶", "すぷれーかん", ...sprayRecord["類似語"].split(/[ 　]+/).filter(Boolean)],
  risk_level: "high", source_row: sprayRecord.__row,
  rules: [
    { priority: 1, conditions: { contents_remaining: false }, result: categoryResult("空き缶・ペットボトル", null, sprayRecord["出し方のポイント"]) },
    { priority: 2, conditions: { contents_remaining: true }, result: categoryResult("小物金属", null, sprayRecord["出し方のポイント"]) }
  ]
});

const dataset = {
  municipality: { id: "midori", name_ja: "みどり市", name_en: "Midori City" },
  version: "2026-08-29", source: { type: "derived_open_data", last_verified: "2026-08-29", notice_ja: "架空自治体向けテストデータです。" },
  collection_status: "requires_area", collection_days: {}, items: items.sort((a, b) => a.source_row - b.source_row)
};
await writeDataset(output, dataset, { source_rows: records.length, converted_items: items.length, skipped_rows: skippedRows, manual_overrides: manualOverrides });
