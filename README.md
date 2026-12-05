<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/cover-dark.jpg">
  <img src="docs/assets/cover-light.jpg" alt="DeckForge study desk showing a daily review and deck library" width="100%">
</picture>

# DeckForge

Anki on one side, a folder of Markdown on the other. DeckForge brings them to the same study desk. Import a deck, turn over a card and let FSRS schedule its next review. Cards, media and review history live in your browser.

**[Watch the walkthrough](https://github.com/luisngarc/DeckForge/raw/refs/heads/main/docs/assets/deckforge-demo.webm) · [Run with Docker](#run-with-docker) · [Read the guide](docs/GUIDE.md) · [Español](README.es.md)**

[![Build and tests](https://github.com/luisngarc/DeckForge/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/luisngarc/DeckForge/actions/workflows/ci.yml) [![License: AGPL v3 or later](https://img.shields.io/badge/license-AGPL%20v3%2B-714639)](LICENSE)

## A first review

1. Open the **System Design** sample deck and select **Study deck**.
2. Press **Space** to turn the card. Choose **1–4** to rate your recall and see the next interval. Press **Z** to undo.
3. Open **Markdown vault** to export the deck. You can read and edit the notes in a text editor.

## What you can bring to the desk

| Start with | What you can do |
| --- | --- |
| An Anki collection | Preview a local `.apkg` and choose whether to carry over its scheduling history. |
| Markdown notes | Write code blocks, equations and cloze deletions. Export one readable file per deck. |
| A PDF | Select a passage and make a card. Reopen the highlighted passage on its original page during review. |
| An exam date | Choose your decks and daily time budget. See the days when the scheduled work exceeds it. |

**Offline study.** After the first online installation, you can review cards on the same device without a connection. DeckForge keeps the study database on the current browser origin. Export a backup before clearing site data.

**Optional AI.** You choose the text and provider. PDF extraction runs on the device. Submitted passages go directly to the chosen endpoint. Ollama can run locally, and cloud-provider keys stay in the tab session.

## Run with Docker

```sh
git clone https://github.com/luisngarc/DeckForge.git
cd DeckForge
docker compose up --build -d
```

Open [localhost:8080](http://localhost:8080). Set `DECKFORGE_PORT` to use another port. For a hosted copy, deploy the repository with its included isolation and security headers. [Deploy to your Vercel account](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fluisngarc%2FDeckForge)

## Documentation

| I want to… | Read |
| --- | --- |
| Learn the study controls | [Study and edit](docs/GUIDE.md#study-and-edit) |
| Move a deck or restore a backup | [Bring your collection](docs/GUIDE.md#bring-your-collection) |
| Understand the scheduler and import formats | [FSRS and Anki](docs/FSRS_AND_APKG_SPEC.md) |
| Make a first contribution | [Contribution ideas](docs/GOOD_FIRST_ISSUES.md) |
| Work on the app | [Contributing](CONTRIBUTING.md) |
| Report a security issue privately | [Security policy](SECURITY.md) |

## License

DeckForge is available under the **GNU Affero General Public License, version 3 or later**. If you run a modified version for others over a network, offer those users the corresponding source. See the bundled [third-party notices](public/licenses/). [License](LICENSE) · [Additional permission and notices](NOTICE.md)
