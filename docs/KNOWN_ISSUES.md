# Known Issues & Technical Debt

## Spreadsheet Legacy Sheets
The workbook's `User Input`, `Scoring`, `Built For`, `You'd Enjoy`, and `Best Overall` sheets still mirror the original v1.0 spreadsheet prototype. Only `Profiles` and `Sources` are authoritative — `index.html` (`scoreSportV2` v3) is the canonical scoring engine.

## Sport Data Confidence Notes
All 171 profiles now carry an explicit `meta.evidenceTier` (`meta` / `pooled` / `cohort` / `emerging`) and `meta.bfMethod`, surfaced transparently in `openDetail()`:
- **Emerging / sparse literature (`emerging`, `τ = 1.12`):** Arm wrestling, Pickleball, Drone Racing (FPV), Parkour / Freerunning, Calisthenics, Darts, Lawn bowls, Sport shooting, Karting, and a handful of remaining male-derived female profiles (`SP14F`, `SP16F`, `SP17F`, `SP23F`–`SP28bF`, `SP45F`–`SP49F`, `SP58BF`–`SP61F`, `SP71F`–`SP75F`).
- Wider variance inflation (`τ = 1.12`) prevents sparse cohorts from producing artificial z-score cliffs.

## Non-Blocking Product Notes
- `ELITE_COMPARISONS` copy is static one-liners per profile (updated in Phases 1–4 to match current Cochrane-pooled norms).
- `S39` and `S100` have no direct external URL (`url: ""`) because they are secondary synthesis citations.

## Critical Lessons Learned (Don't Repeat)
- **Always test in a real browser** (including `390×844` mobile & Light/Dark mode) before shipping — static tests miss CSS overflow and rendering defects.
- **NEVER use `re.sub()` with JSON strings on `index.html`** — `\u` escapes in JSON crash regex substitution. Always use explicit string-index slicing (as in `export_sports.py`) or `edit_file`.
- **Keep `sport_profile_database_v1_5.xlsx` and `index.html` in sync** — every `SPORTS_DATA` ID must exist 1:1 in `REGIONAL_SCORES` and `ELITE_COMPARISONS`, and every cited `S`-code must exist in `SOURCES_MAP` with a valid `http(s)` or empty URL.
- **Bump `CACHE` in `sw.js`** whenever shipping changes to `index.html` so PWA/mobile users pick up the latest bundle.
