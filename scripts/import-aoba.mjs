import { categoryResult, highRisk, loadCsv, recordsFromCsv, stableId, writeDataset } from "./import-lib.mjs";

const url = "https://www.city.bunkyo.lg.jp/documents/6059/bunbetuhinmoku.csv";
const collectionUrl = "https://www.city.bunkyo.lg.jp/documents/6059/syusyubi.csv";
const snapshot = new URL("../data/source/bunkyo-items.csv", import.meta.url);
const collectionSnapshot = new URL("../data/source/bunkyo-collection.csv", import.meta.url);
const output = new URL("../rules/aoba.json", import.meta.url);
const records = recordsFromCsv(await loadCsv(url, snapshot));
const collectionRecords = recordsFromCsv(await loadCsv(collectionUrl, collectionSnapshot));
const skippedRows = [];
const manualOverrides = ["傘", "スプレー缶（2行を条件付き1品目へ統合）", "カセットボンベ（2行を条件付き1品目へ統合）"];

function baseItem(record) {
  const name = record["品名"];
  const type = record["種別"];
  const fee = record["料金"];
  const note = record["説明"];
  const labels = type.split("、").filter(Boolean);
  let rules;
  if (labels.length === 1) {
    rules = [{ priority: 10, conditions: {}, result: categoryResult(labels[0], fee, note) }];
  } else if (labels.includes("粗大ごみ") && /30\s*(?:cm|㎝)/i.test(note)) {
    const normal = labels.find((label) => label !== "粗大ごみ");
    rules = [
      { priority: 1, conditions: { longest_side_cm: { gte: 30 } }, result: categoryResult("粗大ごみ", fee, note) },
      { priority: 2, conditions: { longest_side_cm: { lt: 30 } }, result: categoryResult(normal, null, note) }
    ];
  } else {
    rules = [{
      priority: 10,
      conditions: {},
      result: categoryResult(type, null, note)
    }];
  }
  return {
    id: stableId("aoba", "", name),
    names: { ja: name, en: null },
    aliases: [name],
    risk_level: highRisk(name, note) ? "high" : "low",
    source_row: record.__row,
    rules
  };
}

const excluded = new Set([
  "傘", "スプレー缶（使い切ったもの）", "スプレー缶（中身があるもの）",
  "カセットボンベ（使い切ったもの）", "カセットボンベ（中身があるもの）"
]);
const items = records.filter((record) => record["品名"] && !excluded.has(record["品名"])).map(baseItem);

items.push({
  id: "umbrella", names: { ja: "傘", en: "umbrella" }, aliases: ["傘", "かさ", "カサ", "umbrella", "壊れた傘"],
  risk_level: "low", source_row: records.find((r) => r["品名"] === "傘").__row,
  rules: [
    { priority: 1, conditions: { quantity: { lt: 10 } }, result: categoryResult("不燃ごみ", null, "束ねてください。10本未満は不燃ごみでお出しください。") },
    { priority: 2, conditions: { quantity: { gte: 10 } }, result: categoryResult("粗大ごみ", 400, "束ねてください。10本以上は粗大ごみです。") }
  ]
});

function contentsItem(id, baseName, emptyName, fullName) {
  const empty = records.find((r) => r["品名"] === emptyName);
  const full = records.find((r) => r["品名"] === fullName);
  return {
    id, names: { ja: baseName, en: id === "spray_can" ? "spray can" : "cassette gas canister" },
    aliases: [baseName, emptyName, fullName], risk_level: "high", source_rows: [empty.__row, full.__row],
    rules: [
      { priority: 1, conditions: { contents_remaining: false }, result: categoryResult(empty["種別"], empty["料金"], empty["説明"]) },
      { priority: 2, conditions: { contents_remaining: true }, result: categoryResult(full["種別"], full["料金"], full["説明"]) }
    ]
  };
}
items.push(contentsItem("spray_can", "スプレー缶", "スプレー缶（使い切ったもの）", "スプレー缶（中身があるもの）"));
items.push(contentsItem("cassette_canister", "カセットボンベ", "カセットボンベ（使い切ったもの）", "カセットボンベ（中身があるもの）"));

const mobile = items.find((item) => item.names.ja === "モバイルバッテリー");
if (mobile) { mobile.id = "mobile_battery"; mobile.names.en = "mobile battery"; mobile.aliases.push("power bank", "携帯バッテリー"); mobile.risk_level = "high"; }

const dataset = {
  municipality: { id: "aoba", name_ja: "あおば市", name_en: "Aoba City" },
  version: "2026-08-29", source: { type: "derived_open_data", last_verified: "2026-08-29", notice_ja: "架空自治体向けテストデータです。" },
  collection_status: "requires_area", collection_area_count: collectionRecords.length,
  collection_days: {}, items: items.sort((a, b) => a.source_row - b.source_row)
};
await writeDataset(output, dataset, {
  source_rows: records.length, collection_source_rows: collectionRecords.length,
  converted_items: items.length, skipped_rows: skippedRows, manual_overrides: manualOverrides
});
