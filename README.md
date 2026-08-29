# GomiMCP

> The municipality declares. The agent interprets. The human decides.

GomiMCP is a static WebMCP demo for an OpenAI WebMCP hackathon concept. It demonstrates how one agent-facing interface can return different declared waste-disposal rules depending on the currently selected municipality.

**Important:** Midori City and Aoba City are fictional. Their test rules are derived from official municipal open-data CSVs, but must not be used as real-world disposal advice. See [data sources](docs/DATA_SOURCES.md).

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

The 14-case suite covers quantity and contents conditions, both cities, ambiguity, not-found behavior, non-fabricated collection days, and high-risk blocking.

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
