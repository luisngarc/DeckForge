# Local release verification


## Paper desk, focus forest and provider setup, 4 December 2026

The release build passed TypeScript and 71 unit tests. Across desktop Chromium and mobile WebKit, all 87 applicable browser cases passed, including a rerun with the provider selector addressed by accessible role. The three desktop directory-picker checks were skipped on WebKit.

The current desk shows a live sample from the study queue. A procedural fibre texture, layered sheets and a locally drawn forest replace the earlier photographic and marbled interfaces. Screen checks covered the desk, review, weekly agenda, catalogue, saved reading slip, statistics ledger and provider setup at desktop and mobile widths. The room, ledger and provider form were also checked at 320 pixels with Midnight paper and at 1000 pixels with Sage paper and the light theme.

The automated checks exercise overloaded days, saved searches after an offline reload, free practice, an exact-card bookmark after grading, a break preserving the previous bookmark, growth and pause across a timed block, deck-scoped statistics, and tab-scoped credentials. Provider discovery and card generation use stubbed responses in tests. No personal API keys are needed. The accessibility audit found no WCAG A/AA rule violations in the tested snapshots.

## Facing pages and study page turns, 4 December 2026

Strict TypeScript and the production build passed. Vitest passed 65 tests. Playwright passed 69 cases across desktop Chromium and mobile WebKit, with three Chromium-only directory picker cases skipped on WebKit.

The editor opens from its central sewn binding. Geometry checks verified that the writing leaf ends where the preview leaf begins, both on desktop and in the mobile horizontal spread. Mobile controls return focus to the last writing field. The layout was inspected at 320, 390, 1120 and 1380 pixels.

The browser tests checked the distinct reveal, forward and undo animations and the immediate reduced-motion path. An offline check paused a page halfway through its turn and verified that the outgoing answer retained its emphasis and that there was one interactive study card. Axe reported no violations of its WCAG 2 A/AA and 2.1 A/AA rules across 18 combinations of study or editing, paper stock and viewport/theme.

## Notebook editor and folded cards, 4 December 2026

Strict TypeScript and the production build passed. Vitest passed 65 tests. Playwright passed 65 desktop Chromium and mobile WebKit cases, with three Chromium-only folder picker cases skipped on WebKit. Axe reported no violations of its WCAG 2 A/AA and 2.1 A/AA rules in 18 checks covering the editor and study card in all three stocks, on desktop dark, mobile dark and desktop light layouts.

The layout was inspected at 320, 390, 1120 and 1380 pixels. Touch checks covered a cancelled pull, a completed turn, larger reading type and returning from the preview to the last edited field. An offline reload preserved both paper textures. A long card containing paragraphs, an unbroken word, code and a formula stayed within the 390-pixel viewport.

A first-install PDF test delayed service worker registration until after saving a cited passage. Both desktop Chromium and mobile WebKit then rendered the original PDF page and highlighted the passage after reloading offline. The PDF reader and worker are cached on first use. The notebook release precaches 93 shell resources (3,460.24 KiB).

The binding and writing surface use two locally compressed samples from one generated material sheet. The marbled endpaper covers the binding and folded corners. A mirrored laid-paper tile takes its colour from the selected stock. [Marbled endpaper](../public/art/binder-marble.webp) · [Laid paper](../public/art/laid-paper.webp)

<details><summary>Material sheet prompt</summary>

A conservator's flatbed scan of one antique bookbinder's material specimen sheet, divided precisely at the vertical middle into two full-bleed samples edge to edge, no divider. LEFT HALF: spectacular intricate 1870s French hand-marbled book endpaper, densely combed nonpareil curling peacock feather waves with deep oxblood, lapis-black, midnight pine green, parchment and antique brass, intricate narrow warm veins, matte hand printed pigments, rich jewel tones. RIGHT HALF: one uniform sheet of blank warm pale ecru antique laid rag paper, very fine soft cotton fibres with sparse subtle flax flecks and very faint closely spaced horizontal verges, clean enough to read small text on. Square canvas, perfectly flat and orthographic with even diffuse lighting, tactile scan detail. Both samples reach every respective edge. Absolutely no page borders, no shadows, no objects, no holes, no text, no writing, no typographic marks. A single professional full-bleed material reference plate for an antique notebook interface.

</details>

## Bound decks and library illustrations, 4 December 2026

Strict TypeScript checking and the production build passed. Vitest passed 65 tests. Playwright passed 61 tests on desktop Chromium and mobile WebKit, with three Chromium-only directory picker cases skipped on WebKit. The browser suite checked both rotations, bookmark persistence, actual audio source starts, saved volume and reduced motion.

The production layout was checked at 320, 390, 1120 and 1370 pixels in Spanish, including the light theme at 1120 pixels. All four chapter illustrations decoded after disconnecting and reloading the application. The production service worker precaches 88 resources (3,328.66 KiB).

Keyboard checks covered skipping navigation, opening a deck, turning a card, grading and editing. Axe reported no violations of its WCAG 2 A/AA and 2.1 A/AA rules on the shelf, card browser, statistics, exam planner, generator, Anki import, vault, settings, deck, card front, card back and editor. Each view was tested in desktop dark, mobile dark and desktop light layouts.

The four illustrations were generated as a single copperplate sheet, then cropped into locally stored transparent WebP files. The app tints each print to suit the current theme. [Catalogue](../public/art/plate-catalogue.webp) · [Armillary sphere](../public/art/plate-orbit.webp) · [Atlas](../public/art/plate-atlas.webp) · [Quill](../public/art/plate-quill.webp)

<details><summary>Illustration prompt</summary>

Create a production illustration asset sheet of FOUR antique copperplate vignettes for a dark academia library application. Exact 2 by 2 grid, four equally sized quadrants, NO dividing lines. One complete standalone composition in each quadrant with 12 percent clear margin on every side. Flat uniform pale antique ivory paper background common to all. Fine near-black and brown etched lines, delicate cross-hatching, hand engraved at a Parisian publishing atelier circa 1870, confident silhouettes that read at thumbnail size. Upper left: a small fanned deck of library index cards propped against two closed leather books, a slender botanical sprig resting on the book. Upper right: an elegant brass armillary sphere on a small wooden base, prominent elliptical rings and tilted axis. Lower left: an old-fashioned drafting compass opened over the corner of a rolled map, one short wooden ruler. Lower right: a feather quill set diagonally in a squat faceted inkwell on a folded manuscript. Asymmetric beautiful balance within each vignette. No text, no typography, no letters, no numbers, no frames, no labels, no shadows outside the vignette, not a photograph. Square 1:1 canvas. A refined historic book plate, meticulous lines with slight lineweight variation, authentic material texture only on objects, clean pale paper field.

</details>

## Reading room and bookshelf, 4 December 2026

TypeScript and the production build passed. Vitest passed 65 tests. Playwright passed 53 desktop Chromium and mobile WebKit tests. Three Chromium-only directory picker cases were skipped on WebKit.

The room test covers switching library layout, restoring a paused clock and notebook after reloading offline, playing rain, and carrying the clock and audio into a deck. The dashboard, study card and reading room were also checked at 320, 390, 820 and 1400 pixels. The reduced-motion setting disables the panorama and card transitions. The production precache increased from 2,992.34 KiB before the visual redesign to 3,222.33 KiB with both local photograph sizes and the rain loop.

## Previous release

Checked on 3 December 2026 on an Apple Silicon Mac. The production build was served by the supplied Docker Compose configuration. The Nginx image with DeckForge was 31.8 MB as reported by Docker. The initial JavaScript entry was 81.7 kB gzipped.

## Functional checks

- TypeScript strict checking and the Vite production build passed. Vitest passed 49 tests covering migrations, scheduling, Undo, daily limits, local dates, cloze, rendering, Anki collections, PDF processing, provider contracts, vault conflicts and backup round trips.
- Playwright passed 23 browser tests across desktop Chromium (1440 × 900) and mobile WebKit (390 × 844). WebKit skipped the three directory-picker cases. The suite includes keyboard study, exact Undo, persistence across reloads, Cram, cloze editing, math, FTS5, Anki preview and media, PDF page selection, draft approval, backup restoration and concurrent tabs on IndexedDB.
- Offline tests waited for the service worker to take control, disconnected the browser, reloaded and completed a deck. Requests observed during that scenario stayed on the local origin.
- Chromium folder tests used a real origin-private directory handle to check external edits, conflicts, renames, and detachment after restoring another collection. WebKit exercised portable ZIP, CSV, JSON and SQLite backups. The three directory-picker scenarios run in Chromium.
- The Anki fixtures cover classic SQLite, Anki 2.1, and Zstandard collections with protobuf media. A fixture with inert disallowed markup tested sanitization and removal of external media. The 1,000-note import generated 1,666 cards and took 2.20 seconds from file selection through commit in Chromium.
- Provider adapters used synthetic material and simulated responses. During development, one WebKit test using a dummy model and key received HTTP 401 before its page-level mock intercepted the request. The final PDF test intercepts the browser fetch boundary. Authentication and model availability with real provider accounts remain unverified.

## Performance

The database benchmark uses SQLite WASM, 10,000 synthetic cards and 25,000 reviews. It runs each production query five times to warm up, then measures 30 runs. The browser benchmark restores the same database through the vault and measures the time from a keyboard event to the DOM change after five warmups.

| Operation | Median | 95th percentile | Target |
| --- | ---: | ---: | ---: |
| Study queue | 3.44 ms | 4.90 ms | < 20 ms |
| FTS5 search | 3.08 ms | 16.62 ms | < 25 ms |
| Statistics query | 2.00 ms | 2.51 ms | < 80 ms |
| Reveal answer | 0.26 ms | 0.43 ms | < 16 ms |
| Advance to the next question | 0.60 ms | 0.74 ms | < 16 ms |

Reopening the saved 10,000-card collection took 226 ms to display its deck. Opening Statistics from the dashboard took 18 ms to display the plotted data. The observed keyboard timings cover the interface commit. Persistent writes and browser paint have separate lifetimes. Earlier runs under heavy concurrent host load exceeded the query targets at the 95th percentile.

Lighthouse 13.7.0 scored the production dashboard 100 for performance and 100 for accessibility in both its desktop and mobile profiles. Largest contentful paint was 0.5 seconds on desktop and 1.4 seconds on mobile.

## Reproduce

```sh
npm ci
npm run typecheck
npm test
npm run build
npx playwright install chromium webkit
npm run test:e2e
```

To test against a running Docker instance, use `DECKFORGE_TEST_URL=http://localhost:8080 npm run test:e2e`. To repeat the stress test, choose a new output file and run the following against that instance.

```sh
DECKFORGE_BENCHMARK_DB=/tmp/deckforge-sample.sqlite npm run benchmark
node benchmarks/study-browser.mjs /tmp/deckforge-sample.sqlite http://localhost:8080
```

The CI workflow is prepared for the first push. The checks above ran locally. Public hosting, repository publication and community announcements are pending.

<details>
<summary>Study illustration provenance</summary>

The built-in image generator produced the [reading room photograph](../public/art/reading-room-1440.webp). The dashboard and the room share local WebP versions at 640 and 1440 pixels wide. The lamp, books and desk remain visible when the image is cropped to a banner. The optional rain loop is locally synthesized audio.

<details><summary>Image prompt</summary>

Create one cinematic architectural photograph for the hero and immersive reading room of a dark-academia study app. Wide landscape 3:2 frame composed to crop beautifully to a 2.8:1 panoramic band and portrait right-aligned crop. A real historic collegiate library reading desk at dusk in rain. On the RIGHT two thirds, an unmistakable large glowing deep emerald green glass banker's lamp with a burnished brass stem, warm pool of amber light on a walnut desk with an open ivory book and brass page weight. Tall leaded Gothic window behind it, rainy blue-green dusk, receding richly carved oak bookcases, atmospheric shadows. Left third quiet dark architectural space so interface text can overlay. Medium wide angle at desk level, extraordinary material detail, fine subtle analog grain, believable editorial architectural photography, warm highlights and deep black-green shadows, luminous enough to read even at thumbnail. Restrained composition, no people, no text, no legible letters, no watermark, no graphic overlays. Place green lamp shade at 72% across and 45% down so it stays visible in panoramic crop.

</details>
</details>
