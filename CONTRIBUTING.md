# Contributing to DeckForge

Use Node 22.23.2 or a compatible later Node 22 release. Run `npm ci` and `npm run dev` to open a local workspace with the three sample decks. Data belongs to the browser profile and origin you use.

For a change to study behavior, exercise the keyboard and touch flows. For a storage or import change, test an existing collection and verify that card IDs, attached media and review history survive a round trip. Add a regression test for the case you change. Use synthetic decks and documents in fixtures.

Before submitting a pull request, run `npm run typecheck`, `npm test`, `npm run build`, and `npm run test:e2e`. Install browser binaries with `npx playwright install chromium webkit`. Explain what the user sees, how you verified it, and any remaining limitations.

See [the backlog](docs/BACKLOG.md) for ideas, including new translations, keyboard navigation options and additional color themes.

[First contribution ideas](docs/GOOD_FIRST_ISSUES.md) include a scope and a way to verify each change.
