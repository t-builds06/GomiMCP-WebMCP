import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import { gzipSync } from "node:zlib";

export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') { field += '"'; i += 1; }
      else if (char === '"') quoted = false;
      else field += char;
    } else if (char === '"') quoted = true;
    else if (char === ",") { row.push(field); field = ""; }
    else if (char === "\n") { row.push(field.replace(/\r$/, "")); rows.push(row); row = []; field = ""; }
    else field += char;
  }
  if (field || row.length) { row.push(field.replace(/\r$/, "")); rows.push(row); }
  return rows.filter((entry) => entry.some((value) => value !== ""));
}

export async function loadCsv(url, snapshotPath) {
  let bytes;
  if (process.argv.includes("--snapshot")) {
    bytes = await fs.readFile(snapshotPath);
  } else {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Download failed (${response.status}): ${url}`);
    bytes = Buffer.from(await response.arrayBuffer());
    await fs.mkdir(new URL("../data/source/", import.meta.url), { recursive: true });
    await fs.writeFile(snapshotPath, bytes);
  }
  return new TextDecoder("shift_jis").decode(bytes).replace(/^\uFEFF/, "");
}

export function recordsFromCsv(text) {
  const [header, ...rows] = parseCsv(text);
  return rows.map((values, index) => ({
    __row: index + 2,
    ...Object.fromEntries(header.map((key, column) => [key.trim(), values[column]?.trim() ?? ""]))
  }));
}

export function stableId(prefix, sourceId, name) {
  if (sourceId) return `${prefix}_${String(sourceId).padStart(4, "0")}`;
  const hash = createHash("sha1").update(name).digest("hex").slice(0, 10);
  return `${prefix}_${hash}`;
}

export function categoryResult(label, fee, instruction) {
  const categoryMap = {
    "可燃ごみ": "burnable", "普通ごみ": "burnable", "不燃ごみ": "non_burnable",
    "小物金属": "small_metal", "粗大ごみ": "bulky", "資源": "recyclable",
    "プラスチック（資源）": "plastic_recyclable", "プラスチック資源": "plastic_recyclable",
    "空き缶・ペットボトル": "cans_bottles", "空きびん": "glass_bottles",
    "ミックスペーパー": "mixed_paper", "資源集団回収": "community_recycling",
    "使用済み乾電池": "used_batteries", "不可": "not_collected", "その他": "special_handling",
    "不燃ごみ（水銀含有物）": "non_burnable_mercury"
  };
  return {
    category: categoryMap[label] ?? "requires_official_confirmation",
    category_label_ja: label || "公式記載を確認",
    fee: fee === "" || fee == null ? null : Number(fee),
    reservation_required: label === "粗大ごみ",
    instruction_ja: instruction || ""
  };
}

export function highRisk(name, instruction = "") {
  return /モバイルバッテリー|充電式電池|スプレー缶|カセットボンベ/.test(name)
    || /発火|キケン|破損・変形・膨張/.test(instruction);
}

export async function writeDataset(path, dataset, report) {
  await fs.mkdir(new URL("../rules/", import.meta.url), { recursive: true });
  const json = `${JSON.stringify(dataset, null, 2)}\n`;
  const compressedPath = new URL(`${path.href}.gz`);
  const compressedName = compressedPath.pathname.split("/").pop();
  await fs.writeFile(compressedPath, gzipSync(json, { level: 9 }));
  await fs.writeFile(path, `${JSON.stringify({
    format: "gzip-json",
    file: compressedName,
    municipality: dataset.municipality,
    version: dataset.version,
    item_count: dataset.items.length
  }, null, 2)}\n`);
  console.log(JSON.stringify(report, null, 2));
}
