# GomiMCP

> The municipality declares. The agent interprets. The human decides.

GomiMCP is a static WebMCP demo for an OpenAI WebMCP hackathon concept. It demonstrates how one agent-facing interface can return different declared waste-disposal rules depending on the currently selected municipality.

**Important:** Midori City and Aoba City are fictional. Their test rules are derived from official municipal open-data CSVs, but must not be used as real-world disposal advice. See [data sources](docs/DATA_SOURCES.md).

## Links

- [Live Demo](https://t-builds06.github.io/GomiMCP-WebMCP/)
- [Demo Video](https://youtu.be/_lqlJrQn-b4)

## MVP

- Switch between Midori City / Aoba City.
- Ask about the same item and receive different declared results.
- Expose three WebMCP tools through `document.modelContext`:
  - `resolve_item`
  - `get_disposal_rule`
  - `prepare_bulky_pickup`
- Never guess when item resolution is ambiguous or not found.
- Block automatic pickup preparation for high-risk items.
- Require a visible human confirmation click before a demo bulky-waste action is marked confirmed.

## Judge Test

Open the live demo in the ChatGPT desktop app’s built-in browser, then send:

> 来週引っ越します。あおば市で、コンビニで買った透明な雨の日に使うやつが10本、寝るとき床に敷く寝具、スマホを外で充電する持ち運びの電池を処分したいです。危険なものは勝手に処理せず、それ以外は必要な申込準備まで進めてください。

Expected WebMCP trace:

- `resolve_item ×3`
- `get_disposal_rule ×3`
- `prepare_bulky_pickup ×2`

The mobile power bank must stop at `manual_review_required`. The umbrellas and futon must stop at the Human Confirmation Gate without automatic confirmation.

## Run locally

WebMCP and `fetch()` need an HTTP origin, so do not open `index.html` directly from `file://`.

```bash
npm run serve
```

Then open `http://localhost:4173`.

For local WebMCP testing in Chrome, enable the WebMCP testing flag / supported origin-trial environment described in the current Chrome WebMCP documentation.

## Tests

```bash
npm test
```

The 15-case suite covers quantity and contents conditions, both cities, ambiguity, not-found behavior, non-fabricated collection days, and high-risk blocking.

## Refresh source data

```bash
npm run import:data
```

Each importer downloads the current official CSV, keeps a local raw cache under `data/source/`, and regenerates a compact manifest plus gzip-compressed JSON under `rules/`. Use `--snapshot` directly with an importer for an offline deterministic rebuild.

## Architecture

```text
index.html
app.js
webmcp.js
rule-engine.js
rules/
  midori.json
  midori.json.gz
  aoba.json
  aoba.json.gz
scripts/
  import-aoba.mjs
  import-midori.mjs
docs/
  DATA_SOURCES.md
```

No backend, database, auth, LLM API, payment, or real municipality booking is used.

## License

[MIT](LICENSE)
