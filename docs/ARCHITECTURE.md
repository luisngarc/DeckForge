# ARCHITECTURE.md — Arquitectura Técnica de DeckForge

## 1. Principios técnicos

1. **Estudio a 60 fps y 100% *Local-First*:** toda la cola de repaso, el motor **FSRS-5** y la búsqueda FTS5 corren localmente en cliente sobre **SQLite WASM (OPFS)** sin esperar nunca a una API remota.
2. **Doble representación sin *Lock-in* (SQLite + Markdown):**
   - **SQLite** es el motor operativo de alto rendimiento (consultas de cola, `review_logs`, FTS5, estadísticas de 10.000+ tarjetas en milisegundos).
   - **Markdown (`.md`)** es el formato abierto y legible por humanos para propiedad total, Git, Obsidian, iCloud Drive y Syncthing.
3. **Importación `.apkg` y extracción de PDFs 100% en cliente:** los archivos del usuario jamás salen de su máquina al importarse o parsearse. Solo los fragmentos de texto seleccionados voluntariamente viajan al proveedor BYOK o a **Ollama local** si el usuario pide generar tarjetas con IA.
4. **Seguridad estricta frente a mazos externos:** los `.apkg` compartidos en internet suelen contener HTML antiguo o scripts; todo contenido importado se sanea con **DOMPurify** antes de guardarse y al renderizarse.

---

## 2. Stack recomendado

| Capa | Elección recomendada | Por qué |
| --- | --- | --- |
| **Framework** | **Vite + React 19 + TypeScript (strict)** | Arranque veloz, soporte limpio de Web Workers/WASM, despliegue estático y Docker ligero. |
| **Algoritmo Spaced Repetition** | **`ts-fsrs`** (implementación oficial abierta de FSRS-5 en TypeScript) | Matemáticamente fiel a FSRS, mantenida por la comunidad abierta, 0 dependencias pesadas y determinista. |
| **Base de datos local** | **`@sqlite.org/sqlite-wasm` (Worker + OPFS)** + fallback automático a **`IndexedDB`** | Rendimiento nativo con FTS5 para 10.000+ tarjetas y logs históricos de repaso. |
| **Parser `.apkg` (Anki)** | **`fflate`** (unzip rápido) + **`fzstd`** (descompresión `.anki21b`) + **SQLite WASM en memoria** | Soporta los 3 formatos históricos y actuales de Anki (`anki2`, `anki21`, `anki21b` zstd) 100% en navegador. |
| **Renderizado de Tarjetas** | **`marked` / `markdown-it`** + **`shiki` (o `highlight.js` modular)** + **`katex`** + **`dompurify`** | Markdown rápido, código con colores nítidos, fórmulas matemáticas exactas y protección XSS total. |
| **Extracción PDF local** | **`pdfjs-dist`** (en Web Worker, carga diferida *lazy*) | Extrae texto por página en cliente sin subir PDFs privados a terceros y sin engordar el bundle inicial. |
| **Bóveda Markdown Sync** | **File System Access API** (Chromium desktop) + **`fflate` ZIP Vault** (universal Safari/Firefox/móvil) | Permite editar mazos directamente en carpetas sincronizadas con Git/iCloud/Syncthing o exportar/importar paquetes `.md` portables. |
| **Validación y Testing** | **`zod`** + **`Vitest`** + **`Playwright`** | Valida esquemas de IA/backups/Markdown y prueba flujos reales con teclado y móvil. |

---

## 3. Diagrama de arquitectura

```mermaid
flowchart TB
    subgraph Client["Navegador / PWA (100% Local-First)"]
        UI["React 19 Study Studio\n(StudyStage, Split Editor, Inbox, Stats)"]
        FSRS["FSRS-5 Engine\n(ts-fsrs + Undo Stack)"]
        DBWorker["SQLite WASM Worker\n(OPFS / IndexedDB + FTS5)"]
        MDVault["Markdown Vault Sync\n(Folder Access API / ZIP .md)"]
        ApkgWorker["Anki .apkg Parser Worker\n(fflate + fzstd + SQLite mem + DOMPurify)"]
        PdfWorker["PDF Extractor Worker\n(pdfjs-dist lazy chunking)"]
        KeyVault["Isolated BYOK Key Vault\n(sessionStorage / localStorage)"]
    end

    subgraph Sync["Sincronización del Usuario (Opcional)"]
        Folder["Carpeta Local\n(Git / iCloud / Syncthing / Obsidian)"]
    end

    subgraph AI["Generador IA Opcional"]
        Ollama["Ollama Local\n(localhost:11434)"]
        BYOK["OpenAI / Anthropic / Gemini / OpenRouter"]
    end

    UI <--> FSRS
    FSRS <--> DBWorker
    DBWorker <--> MDVault
    MDVault <--> Folder
    UI --> ApkgWorker --> DBWorker
    UI --> PdfWorker
    PdfWorker -. "Chunks elegidos" .-> Ollama
    PdfWorker -. "Chunks elegidos" .-> BYOK
    KeyVault -. "Header API key" .-> BYOK
```

---

## 4. Modelo de datos SQLite (`src/db/migrations/001_init.sql`)

```sql
PRAGMA foreign_keys = ON;

CREATE TABLE schema_migrations (
  version INTEGER PRIMARY KEY,
  applied_at TEXT NOT NULL
);

-- Mazos con soporte de jerarquía (parent_id o path "CS::Systems")
CREATE TABLE decks (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,                 -- ej. "computer-science/system-design"
  description TEXT DEFAULT '',
  parent_id TEXT REFERENCES decks(id) ON DELETE CASCADE,
  desired_retention REAL NOT NULL DEFAULT 0.90,
  new_cards_per_day INTEGER NOT NULL DEFAULT 20,
  max_reviews_per_day INTEGER NOT NULL DEFAULT 200,
  markdown_file TEXT,                        -- Ruta relativa en bóveda .md
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- Notas (la fuente de contenido; 1 nota puede generar 1 o N tarjetas, p. ej. Reversed o Cloze c1/c2)
CREATE TABLE notes (
  id TEXT PRIMARY KEY,
  deck_id TEXT NOT NULL REFERENCES decks(id) ON DELETE CASCADE,
  note_type TEXT NOT NULL CHECK (note_type IN ('basic', 'reversed', 'cloze')),
  front_md TEXT NOT NULL,
  back_md TEXT NOT NULL DEFAULT '',
  extra_md TEXT NOT NULL DEFAULT '',         -- Notas, fuente PDF ("p. 14")
  tags_json TEXT NOT NULL DEFAULT '[]',      -- JSON array de etiquetas
  source_ref TEXT,                           -- ej. "anki:<nid>" o "pdf:distributed.pdf#p14"
  content_hash TEXT NOT NULL,                -- Para detección de cambios con bóveda Markdown
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE VIRTUAL TABLE notes_fts USING fts5(
  front_md,
  back_md,
  extra_md,
  tags_json,
  content='notes',
  content_rowid='rowid'
);

-- Tarjetas programables por FSRS-5
CREATE TABLE cards (
  id TEXT PRIMARY KEY,
  note_id TEXT NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
  deck_id TEXT NOT NULL REFERENCES decks(id) ON DELETE CASCADE,
  ordinal INTEGER NOT NULL DEFAULT 0,        -- 0 = normal, 1 = reversed, o índice Cloze (1, 2, 3...)
  -- Estado FSRS-5 (mapeo 1:1 con Card de ts-fsrs)
  state INTEGER NOT NULL DEFAULT 0,          -- 0=New, 1=Learning, 2=Review, 3=Relearning
  due_at TEXT NOT NULL,                      -- ISO timestamp UTC
  stability REAL NOT NULL DEFAULT 0,
  difficulty REAL NOT NULL DEFAULT 0,
  elapsed_days INTEGER NOT NULL DEFAULT 0,
  scheduled_days INTEGER NOT NULL DEFAULT 0,
  reps INTEGER NOT NULL DEFAULT 0,
  lapses INTEGER NOT NULL DEFAULT 0,
  last_review_at TEXT,
  -- Gestión de estudio
  suspended INTEGER NOT NULL DEFAULT 0,
  buried_until TEXT,                         -- Fecha YYYY-MM-DD
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX idx_cards_study_queue ON cards(deck_id, suspended, state, due_at);
CREATE INDEX idx_cards_note ON cards(note_id);

-- Historial inmutable de repasos (para estadísticas, heatmap, deshacer y futuro optimizador FSRS)
CREATE TABLE review_logs (
  id TEXT PRIMARY KEY,
  card_id TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  rating INTEGER NOT NULL CHECK (rating IN (1, 2, 3, 4)), -- 1=Again, 2=Hard, 3=Good, 4=Easy
  state_before INTEGER NOT NULL,
  stability_before REAL NOT NULL,
  difficulty_before REAL NOT NULL,
  due_before TEXT NOT NULL,
  scheduled_days INTEGER NOT NULL,
  elapsed_days INTEGER NOT NULL,
  duration_ms INTEGER NOT NULL DEFAULT 0,
  reviewed_at TEXT NOT NULL
);

CREATE INDEX idx_revlogs_date ON review_logs(reviewed_at);

-- Archivos multimedia locales (imágenes/audio de tarjetas o importados de .apkg)
CREATE TABLE media_assets (
  id TEXT PRIMARY KEY,
  filename TEXT NOT NULL UNIQUE,
  mime_type TEXT NOT NULL,
  data BLOB NOT NULL,
  byte_size INTEGER NOT NULL,
  created_at TEXT NOT NULL
);

-- Preferencias locales (NUNCA guardar API keys BYOK aquí)
CREATE TABLE app_settings (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL
);
```

---

## 5. Estrategia de rendimiento y carga diferida (*Code Splitting*)

Para mantener un arranque fulminante pese a incluir parser `.apkg`, `pdfjs-dist`, KaTeX y resaltado de código:
1. **Bundle inicial mínimo (`< 110 KB` gzip):** solo React, shell, `ts-fsrs`, Markdown ligero y cliente RPC hacia el DB Worker.
2. **Carga diferida (*Dynamic Import*) bajo demanda:**
   - `pdfjs-dist` solo se carga cuando el usuario abre `Generar desde PDF`.
   - `fflate` + `fzstd` + parser `.apkg` solo se cargan al abrir `Importar .apkg`.
   - `katex` se carga en el primer render que detecta `$` / `$$`.
   - Lenguajes de resaltado de código se cargan bajo demanda por lenguaje presente en la tarjeta.
3. **Pre-carga de la siguiente tarjeta en cola:** mientras el usuario piensa la tarjeta `N`, se prepara en memoria el HTML/Markdown de la tarjeta `N+1` para lograr giros y avances en `< 16 ms`.

---

## 6. Estructura de carpetas recomendada (al implementar)

```text
DeckForge/
├── docs/                          # Especificación completa (ya creada)
├── public/
│   ├── _headers                   # COOP/COEP + caché inmutable
│   └── fonts/                     # Inter, Newsreader, JetBrains Mono (auto-alojadas)
├── src/
│   ├── main.tsx
│   ├── App.tsx
│   ├── styles/
│   │   ├── tokens.css
│   │   └── studio.css
│   ├── db/
│   │   ├── worker.ts              # SQLite WASM + OPFS / IndexedDB fallback
│   │   ├── client.ts              # RPC tipado
│   │   ├── migrations/
│   │   │   └── 001_init.sql
│   │   └── repositories/          # decksRepo, notesRepo, cardsRepo, statsRepo, mediaRepo
│   ├── engine/
│   │   ├── fsrsScheduler.ts       # Wrapper ts-fsrs + preview de 4 botones + Undo snapshot
│   │   ├── cloze.ts               # Parser/renderer {{c1::answer::hint}}
│   │   ├── cardRenderer.ts        # Markdown + Code + KaTeX + DOMPurify + media://
│   │   ├── markdownVault.ts       # Serializador/parser .md con frontmatter + Folder Sync / ZIP
│   │   ├── apkgImporter.ts        # Worker unzip + zstd + lectura anki2/21/21b + saneamiento
│   │   └── demoDecks.ts           # Mazos demo ricos (System Design, TS/React, Math/Cloze)
│   ├── services/
│   │   ├── pdfExtractor.ts        # pdfjs-dist por páginas + chunking inteligente
│   │   └── ai/
│   │       ├── types.ts           # Contrato proveedor + Zod schema de tarjetas generadas
│   │       ├── prompt.ts          # Prompt pedagógico (regla atómica, anti-relleno)
│   │       ├── keyVault.ts        # Aislado de SQLite y de la bóveda .md
│   │       └── providers.ts       # OpenAI / Anthropic / Gemini / OpenRouter / Ollama
│   ├── components/
│   │   ├── AppShell.tsx
│   │   ├── DeckTree.tsx
│   │   ├── StudyStage.tsx
│   │   ├── CardEditorModal.tsx
│   │   ├── CommandPalette.tsx     # Cmd+K (FTS5 + acciones)
│   │   ├── ApkgImportModal.tsx
│   │   ├── AiGeneratorView.tsx    # PDF + Staging Inbox rápido
│   │   ├── StatsView.tsx          # Heatmap 365d + pronóstico 14d
│   │   └── SettingsView.tsx
│   └── i18n/
│       └── strings.ts             # EN (default) / ES
├── tests/
│   ├── unit/
│   ├── fixtures/                  # Mini .apkg sintéticos (v2, v2.1, v2.1b) y PDFs de prueba
│   └── e2e/
├── Dockerfile                     # Nginx + COOP/COEP
├── docker-compose.yml
└── README.md
```

---

## 7. Presupuesto de rendimiento

| Métrica | Objetivo |
| --- | --- |
| JS inicial (gzip, excl. workers diferidos) | `< 110 KB` |
| Giro / avance de tarjeta durante estudio | `< 16 ms` |
| Consulta de cola diaria con 10.000 tarjetas | `< 20 ms` |
| Búsqueda `Cmd+K` FTS5 sobre 10.000 notas | `< 25 ms` |
| Importación de `.apkg` de 1.000 tarjetas (sin vídeo) | `< 3.5 s` en cliente |
| Lighthouse Performance / Accessibility | `>= 95` / `>= 98` |
