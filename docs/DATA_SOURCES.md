# Data sources

The public demo uses the fictional names **Aoba City / あおば市** and **Midori City / みどり市**. The rule data is derived from real municipal open data so the demo remains realistic. It is test data and is not an official answer from either source municipality.

## Aoba City demo dataset

Derived from Bunkyo City (文京区) open data.

- Dataset page: https://www.city.bunkyo.lg.jp/b004/p006286.html
- Waste-item CSV: https://www.city.bunkyo.lg.jp/documents/6059/bunbetuhinmoku.csv
- Collection-day CSV: https://www.city.bunkyo.lg.jp/documents/6059/syusyubi.csv
- Reference PDF: https://www.city.bunkyo.lg.jp/documents/956/bunbetsuichiranr701.pdf
- Retrieved: 2026-08-29
- License: Creative Commons Attribution 4.0 International (CC BY 4.0), as stated on the dataset page
- Importer: `node scripts/import-aoba.mjs`

The importer also parses the 33 logical records in the collection-day CSV. The schedule varies by area, so town names and fixed weekdays are not attached to public item results; `collection_status` is `requires_area` and `collection_day` remains `null` until an area is supplied by a future location-aware implementation.

## Midori City demo dataset

Derived from Kawasaki City (川崎市) open data.

- Dataset page: https://www.city.kawasaki.jp/300/page/0000075059.html
- Waste-item CSV: https://www.city.kawasaki.jp/300/cmsfiles/contents/0000075/75059/GarbageSortingList_ja.csv
- Official sorting guide: https://www.city.kawasaki.jp/kurashi/category/261-1-10-2-0-0-0-0-0-0.html
- Retrieved: 2026-08-29
- License: Kawasaki City website/open-data terms; confirm the current terms on the source page before redistribution
- Importer: `node scripts/import-midori.mjs`

No collection weekday is present in the item CSV, so generated item rules use `collection_day: null`.

## Reproducibility and manual mappings

Running an importer downloads the current official CSV, keeps a local cache under `data/source/`, and regenerates a small manifest plus a compressed JSON dataset under `rules/`. The raw cache is intentionally not published. Add `--snapshot` to regenerate from an existing local cache without network access.

Manual, source-grounded mappings are intentionally limited to complex rows that need explicit conditions:

- Aoba: umbrella quantity boundary; empty/non-empty spray cans; empty/non-empty cassette gas canisters.
- Midori: umbrella canonical ID and the explicit exception that it remains small metal at 30 cm or longer; empty/non-empty spray cans.

These mappings do not add disposal facts absent from the source. Fees remain `null` when the official CSV does not specify one.
