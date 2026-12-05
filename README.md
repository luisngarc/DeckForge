# DeckForge

Bring an Anki deck or write a card in Markdown. DeckForge turns it into a daily study stack with FSRS-5 spaced repetition. Your cards, media and review history stay in a local SQLite database.

[Watch the walkthrough](https://github.com/luisngarc/DeckForge/raw/refs/heads/main/docs/assets/deckforge-demo.webm) · [Run the studio](#run-locally) · [Import an Anki deck](#bring-your-collection)

![DeckForge study desk in the default dark theme](docs/assets/study-desk-dark.jpg)

**Try one card.** Open the built-in System Design deck, press **Space** to reveal the answer, then choose **1–4** to schedule its next review. [View the light theme](docs/assets/study-desk.jpg)

## Run locally

Use Node 22.23.2 or a compatible later Node 22 release.

```sh
git clone https://github.com/luisngarc/DeckForge.git
cd DeckForge
npm ci
npm run dev
```

Open the URL Vite prints. To run the production PWA locally, use `npm run build` followed by `npm run preview`. Open the app online once and let the offline cache finish installing before disconnecting. For self-hosting, run `docker compose up --build -d` and open [DeckForge on localhost](http://localhost:8080). Set `DECKFORGE_PORT` to choose another port. Remote devices require HTTPS for persistent storage and service workers. The included Nginx, Vercel and static host headers configure cross-origin isolation.

## Study and edit

Start a daily review or pick a deck. Press **Space** to reveal, **1–4** to rate, **Z** to undo and **E** to edit. The rating buttons show the next FSRS interval. Each review updates the card and its log in one SQLite transaction. Cram sessions let you practice by deck or tag without rescheduling cards.

Use **⌘/Ctrl K** for full-text search and **⌘/Ctrl B** to toggle the sidebar. In the split editor, **⌘/Ctrl Shift C** wraps a selection in a cloze deletion. Cards support Markdown, fenced code, local images and KaTeX math. Settings offers English, Spanish and two color themes.

### Sessions, sources and exam planning

Choose 5, 10 or 20 minutes on Today for a review-first session. The estimate uses your recent pace. You can finish the current card when time runs out, then stop or continue. Today also reopens interrupted sessions and editor drafts on this device. The session summary offers a short practice round with the hardest cards.

In **New card**, choose **Image occlusion**, attach a diagram and mark the regions to hide. Drag or use the position and size fields. Each region has its own schedule. Edits to a region keep its card identity.

In **Generate cards → PDF**, open **Make a card from a passage**, select the answer text and write a question. **View in my notes** opens the cited page during review. Saved PDF sources and diagrams travel with the collection in full backups. Older filename-only citations can be linked to the original document.

Open **Reading room** for a 25- or 50-minute focus block or a five-minute break. The timer and optional rain continue as you open flashcards in the room. The notebook saves on your device. Watch the ink forest grow alongside the timer. Each full focus block adds a tree to your grove. Completing a focus block leaves a bookmark with the current card and the last written line. Open it to return to the card, including a free-practice view if it has already been graded. Use the layout button beside **New deck** to switch between book covers and a compact list.

Open a deck from the shelf to see its title page and review counts. Use the ribbon to bookmark it, then choose **Bookmarked** on the shelf to find it again. During review, tap the card or press Space to turn it over. The editor preview uses the same turn. In **Settings → Sound and motion**, you can audition four local sounds, adjust their volume or reduce animations. Sounds start switched off and animations follow your device by default.

The notebook opens along a stitched spine. Write on the left page and check the card on the right. A phone displays one page at a time. Swipe sideways or use **Live preview** and **Write** to return to your last field. Pick **Vellum**, **Sage** or **Midnight** below the preview, or open **More options → Paper** during study.

Drag the upper-right corner of a study card to reveal its answer. A short pull springs back to the question. Grading turns the printed sheet to the next card, and Undo turns back. Both actions are immediate with reduced motion enabled.

Open **Exam planner** to select decks, an exam date and a daily time budget. The projection distributes currently scheduled reviews and a first pass at new cards. Use the weekly spread to jump to the exam ribbon. Margin notes show how many cards exceed the daily budget.

The study desk previews real cards in a paper stack. Open a card from the stack or choose **Free practice** on a deck. In the card browser, save a search, deck and sort order as a named divider, or tick cards and choose **Practice selection**. These practice sessions keep the review schedule intact.

## Bring your collection

- **Anki decks.** Import a local `.apkg`, inspect three sample cards, and choose whether to migrate the current review intervals. Classic SQLite and modern Zstandard collections are supported. Scheduling migration uses the available Anki interval, ease and repetition counters.
- **Markdown vault.** Export one readable file per deck and attached media in a ZIP. Compatible desktop browsers can sync a local folder. Stable note IDs preserve scheduling when card text changes.
- **Full backups.** JSON, SQLite and DeckForge CSV preserve scheduling and review history. Restoring a full backup requires confirmation. Export a backup before clearing site data or moving to another browser or origin.

## Generate from notes or a PDF

On your first visit, **Connect your AI** opens at the top of the study desk. Choose a provider and follow its link to create an API key, then return to the guide and paste it. **Find models** checks the connection without sending notes. Choose a model or enter its identifier. The key stays in the current tab and **Forget key** clears it. Ollama can use a locally installed model.

Continue to your notes, name your first deck, and paste text or select pages from a PDF. Review the proposed cards and choose **Create my deck** to save the cards you approved and start studying. You can close the guide and reopen it from the desk.

Select the pages or paste your notes, choose a provider and review the proposed cards. Approve with **A**, edit with **E**, and discard with **D**. Save the approved cards to a destination deck. **Try example notes** demonstrates the review flow offline.

PDF text extraction runs on the device. Generation sends the selected text directly to the chosen provider. The available adapters are OpenAI, Anthropic, Gemini, OpenRouter and Ollama. Provider keys are scoped to the current tab session. To use Ollama, run a local model and allow the app origin through Ollama's `OLLAMA_ORIGINS` setting.

## Storage

A dedicated worker runs SQLite WASM and FTS5. The app uses OPFS when supported and IndexedDB for fallback persistence. Study assets, fonts, math and highlighting load from the same origin. DeckForge has no account system or telemetry.

Anki users can bring their collections and progress into a keyboard-first web workspace. People coming from hosted study tools can keep the editable source of their decks alongside other Markdown notes.

## Verify

```sh
npm run typecheck
npm test
npm run build
npx playwright install chromium webkit
npm run test:e2e
npm run benchmark
```

The test suites cover scheduling and undo, local persistence, portable backups, rendering, import, mock generation, browser interactions and offline study. The database benchmark uses 10,000 cards and 25,000 reviews.

[Verification results](docs/VERIFICATION.md) · [Architecture](docs/ARCHITECTURE.md) · [File formats and scheduling](docs/FSRS_AND_APKG_SPEC.md) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · [MIT license](LICENSE)

