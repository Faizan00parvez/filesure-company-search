# FileSure Company Search

[Open the live search](https://faizan00parvez.github.io/filesure-company-search/) | [AI chat transcripts](ai-chats/)

Search 600 fictional Indian companies by registered name, former name or company number (CIN). The React and TypeScript app reads the supplied CSV in the browser. Search works without a backend or API key.

## Try these searches

| Search | What to check |
| --- | --- |
| [Manthan Logistics in Telangana](https://faizan00parvez.github.io/filesure-company-search/?q=Manthan+Logistics&states=Telangana&statuses=Active) | Two active companies share the same legal name. Compare the last six CIN digits, incorporation dates and capital. |
| [Everline Foods](https://faizan00parvez.github.io/filesure-company-search/?q=Everline+Foods) | A former name leads to Quillon Agro India Private Limited. |
| [haborly trading](https://faizan00parvez.github.io/filesure-company-search/?q=haborly+trading) | The correction keeps the second word and lets you switch back to the original spelling. |

## Company lookup

Search by current name, former name or CIN. Try **Manthan Logistics**, filter to Telangana and Active, and compare the two records ending in 100685 and 157129. Identical names emphasize the registration digits and differing fields directly in the list. **Everline Foods** shows how a former name leads to the current record.

Open a row for the exact capital, copy actions and a comparison with a similar company. Desktop details float over the list; phones use a native dialog. Use / to search, arrow keys to navigate desktop results, Enter to select and Escape to dismiss details. Search, state, status and sort are stored in the URL. Only use sample data; pasted queries can appear in browser history.

Typo recovery starts at three letters. Try `aro` to find Aarohan while typing. A missing letter in the prefix counts as one mistake, and the rest of the unfinished word adds no penalty. For a three-letter query that already matches a sector, the list keeps those matches and offers a close company name under **Also try**. For example, `tra` shows Trading records and offers Tarangini.

The fallback checks current and former names, keeps later words intact and skips numeric identifiers. Try `haborly trading`. The typed text remains editable. **Search instead** disables automatic corrections until you edit or reset the query.

## Search Engine Architecture

All parsing, normalization, indexing, and ranking live in `src/lib/csv.ts` and `src/lib/search.ts` with zero runtime search dependencies.

### Pre-indexing (`src/lib/csv.ts`)

An RFC-4180 CSV parser (supporting UTF-8 BOM, CRLF/LF/CR newlines, quoted fields, and escaped quotes) loads `src/data/companies.csv` once on startup. Each row is validated against known statuses and numeric capital values, then enriched with precomputed `normalizedCin`, `normalizedName`, `compactName`, `coreName`, token arrays, `entityType` (`Private`/`Public`), `incorporatedYear`, `exactNameCount`, and `coreFamilyKey`.

### Ordered Match Tiers (`src/types/company.ts`)

Each company is evaluated against CIN, current `name`, and `old_name`; only its highest-ranked tier is kept:

| Rank | Tier | Description |
| --- | --- | --- |
| 1 | `exact_cin` | Exact 21-char match after stripping separators and uppercasing |
| 2 | `partial_cin` | CIN prefix from the first digit after U/L, registration number prefix or last 5Ã¢â‚¬â€œ6 digits |
| 3 | `fuzzy_cin` | Damerau-Levenshtein distance <= 2 after position-aware OCR repair |
| 4 | `exact_name` | Full normalized or compact match on `name` (distinguishes `Private Limited` vs `Limited`) |
| 5 | `exact_old_name` | Full normalized or compact match on `old_name` |
| 6 | `core_name` | Exact match on `name` after stripping trailing legal suffixes |
| 7 | `core_old_name` | Exact match on `old_name` after stripping trailing legal suffixes |
| 8 | `token_name` | Name token prefixes, including a single letter in a multi-word query. A lone initial searches the start of current and former names. |
| 9 | `fuzzy_name` | All query tokens match `name` with at least one fuzzy token |
| 10 | `token_old_name` | All query tokens match `old_name` exactly or by prefix |
| 11 | `fuzzy_old_name` | All query tokens match `old_name` with at least one fuzzy token |

Ties within the same tier break deterministically by `fuzzyEdits` ascending, whole-name prefixes first, token `coverage` descending, `Active` status first, alphabetical `name`, and finally `company_number`.

### Key Matching Rules

- **Length-gated Damerau-Levenshtein:** Restricted Damerau-Levenshtein (handles adjacent transpositions as 1 edit) is capped at distance `0` for tokens <= 3 chars, `1` for 4-7 chars, and `2` for 8+ chars. Short tokens like `"ag"` match prefixes (`Agro`) without false-matching `Packaging`.
- **Phonetic folding:** For tokens of length >= 5, `ph -> f` and `y -> i` are folded as a fallback distance check (handles e.g. `Zefirus` -> `Zephyrus` and `Sahiadri` -> `Sahyadriya`).
- **Whitespace-free compound matching:** Adjacent query tokens are tested as a joined string (`blue` + `peak` -> `bluepeak`) alongside compact full-field comparisons so split compound brand names resolve cleanly.
- **Position-aware CIN OCR repair:** For 21-char CIN candidates, repairs digit positions (`1-5`, `8-11`, `15-20`: `O->0`, `I/L->1`, `S->5`) and letter positions (`0`, `6-7`, `12-14`: `0->O`, `1->I`) before checking edit distance.
- **Embedded CIN extraction:** On inputs longer than 30 characters, scans for a valid 21-character CIN pattern (`[LU]\d{5}[A-Z]{2}\d{4}[A-Z]{3}\d{6}`). If none is found and the input exceeds 140 characters, it slices the query to 80 characters and returns a `long_query_truncated` notice.

### Why Linear Scan Over Heavy Indexing

For 600 pre-indexed records, a direct linear scan avoids inverted-index build complexity, keeps fuzzy edit-distance and adjacent-token matching trivial to reason about, guarantees deterministic ranking, and adds zero extra bundle weight. Even worst-case 1,000-character pasted strings execute in a few milliseconds on the main thread.

## Local Development, Testing & CI

Requires Node.js 22.12 or later.

```bash
npm ci
npm run dev        # Start local Vite dev server
npm run typecheck  # Strict TypeScript check (tsc --noEmit)
npm test           # Run Vitest unit & edge-case tests
npm run build      # Production bundle output to dist/
npm run preview    # Preview the built dist/ bundle locally
```

GitHub Actions (`.github/workflows/ci.yml`) runs on pushes to `main` and all pull requests, executing `npm ci`, `npm run typecheck`, `npm test`, and `npm run build`.

## Deployment

The app builds to a static single-page bundle in `dist/` with no backend or environment variables required.

GitHub Actions publishes the verified build to GitHub Pages on pushes to main. Pull requests run verification only. Relative asset paths keep the app usable at the repository subpath. Search state lives in the query string, so refreshing a shared link requires no server rewrites.
