# FSRS_AND_APKG_SPEC.md — FSRS-5, Importador `.apkg`, Bóveda Markdown y PDF → IA

Este documento concreta las especificaciones técnicas exactas de los cuatro algoritmos/formatos críticos de **DeckForge** para evitar ambigüedades al implementarlos.

---

## 1. Motor de Repetición Espaciada FSRS-5 (`src/engine/fsrsScheduler.ts`)

DeckForge utiliza **`ts-fsrs`** (implementación oficial en TypeScript del algoritmo abierto **FSRS-5**) con configuración limpia por mazo:

### 1.1 Parámetros por defecto
- `request_retention`: `0.90` (editable por mazo entre `0.75` y `0.97`).
- `maximum_interval`: `36500` (100 años, configurable).
- `enable_fuzz`: `true` (dispersa ligeramente las fechas futuras para evitar "avalanchas" de 300 tarjetas en un mismo día).
- `enable_short_term`: `true` (pasos intra-día de aprendizaje/reaprendizaje gestionados por FSRS).

### 1.2 Flujo de una revisión y vista previa de botones
1. Al cargar una tarjeta `card` en `StudyStage`, se invoca `fsrs.repeat(card, now)` **en modo lectura**.
2. Esto devuelve los 4 resultados candidatos (`Rating.Again`, `Rating.Hard`, `Rating.Good`, `Rating.Easy`), de los que se formatea la etiqueta humana para cada botón:
   - `< 60 min` → `10m`
   - `< 24 h` → `12h`
   - `< 30 d` → `6d`
   - `< 365 d` → `2.4mo`
   - `>= 365 d` → `1.3y`
3. Al calificar la tarjeta:
   - Se guarda en memoria un `UndoSnapshot` con la fila `cards` previa + `reviewLogId`.
   - En una **única transacción SQLite**, se actualiza `cards` con los nuevos valores (`state`, `due_at`, `stability`, `difficulty`, `reps`, `lapses`, `last_review_at`) y se inserta el registro inmutable en `review_logs`.
4. **Deshacer (`Cmd+Z` / `Z`):** en una transacción SQLite, restaura la fila `cards` exacta desde el snapshot y elimina la fila correspondiente de `review_logs`, recolocando la tarjeta al inicio de la cola activa.
5. **Detección de *Leeches* (Sanguijuelas):** cuando `lapses >= 8` (umbral configurable) y es múltiplo de 4, se marca etiqueta discreta `leech` y se muestra un aviso no intrusivo: *"Esta tarjeta te cuesta repetidamente — ¿quieres simplificarla o dividirla?"*.

### 1.3 Prioridad de la cola diaria
1. **Aprendizaje / Reaprendizaje vencidas** (`state IN (1, 3)` y `due_at <= now`) — prioridad máxima.
2. **Intercalado configurable de Revisión (`state = 2, due_at <= now`) y Nuevas (`state = 0`)** respetando `new_cards_per_day` y `max_reviews_per_day` del mazo (contabilizado según `review_logs` del día local).
3. **Burying de hermanos (*Sibling Burying* opcional, activado por defecto):** si una nota *Cloze* (`c1`, `c2`) o *Reversed* genera dos tarjetas, al repasar `c1` se entierra `c2` hasta el día siguiente (`buried_until`) para no estropear el recuerdo activo.

---

## 2. Importador Directo de `.apkg` de Anki (`src/engine/apkgImporter.ts`)

El importador corre en un Web Worker **100% en local** y soporta todas las variantes activas de exportación de Anki:

### 2.1 Detección y descompresión
Un `.apkg` es un archivo ZIP que contiene una base SQLite y un manifiesto de media:
1. Descomprimir con `fflate`.
2. Detectar el fichero de colección por orden de prioridad:
   - **`collection.anki21b`** (Anki 23.10+): descomprimir primero con **`fzstd`** (Zstandard) antes de abrirlo con SQLite WASM en memoria.
   - **`collection.anki21`** (Anki 2.1): abrir directamente con SQLite WASM.
   - **`collection.anki2`** (Anki clásico): abrir directamente con SQLite WASM.
3. Leer manifiesto `media`:
   - En formato clásico es un JSON (`{"0": "cell.png", "1": "pronunciation.mp3"}`).
   - En formato nuevo (`.anki21b` / protobuf `MediaEntries`) puede estar comprimido en zstd/protobuf; incluir un decoder ligero para extraer el mapa `index -> filename` y guardar cada binario en `media_assets`.

### 2.2 Extracción de mazos, notas, Cloze y media
- Leer `decks` y `models` (desde `col.decks`/`col.models` en `anki2/21` o desde las tablas `decks` y `notetypes` en esquema nuevo `anki21b`).
- Separar `notes.flds` usando el separador ASCII `\x1f` (Unit Separator).
- Detectar tipo de nota:
  - Si el modelo es Cloze (`type === 1`) o el texto contiene `{{c\d+::`: crear nota `note_type = 'cloze'` y generar una tarjeta por cada índice `cN` único encontrado.
  - Si tiene 2 plantillas inversas (Basic & Reversed): `note_type = 'reversed'`.
  - En otro caso: `note_type = 'basic'` (campo 0 → `front_md`, campo 1 → `back_md`, campos extra → `extra_md`).
- **Conversión e higiene XSS estricta:**
  - Convertir etiquetas seguras comunes (`<br>`, `<div>`, `<b>`, `<i>`, `<code>`, `<pre>`, `<img>`, `[sound:file.mp3]`) a Markdown limpio o HTML mínimo permitido.
  - Reescribir `<img src="foo.png">` → `![](media://foo.png)` resolviendo contra `media_assets`.
  - Pasar **obligatoriamente** el resultado por **DOMPurify** prohibiendo `<script>`, `<iframe>`, `on*` handlers, `javascript:` URLs y `<style>` maliciosos.
- **Migración opcional del progreso a FSRS:**
  - Si el usuario elige *"Conservar progreso"* y la tarjeta Anki tiene `type = 2` (Review) con `ivl > 0`: inicializar `state = 2 (Review)`, `stability = max(1, ivl)`, `difficulty = clamp(5 + (2500 - factor)/500, 1, 10)`, `reps = card.reps`, `lapses = card.lapses`, y `due_at` relativo a la fecha de hoy.
  - Si elige *"Empezar de cero"*: todas las tarjetas entran en `state = 0 (New)`.

---

## 3. Formato Canónico de la Bóveda Markdown (`src/engine/markdownVault.ts`)

Para garantizar **cero *vendor lock-in*** y compatibilidad limpia con **Git, iCloud, Syncthing y Obsidian**, cada mazo se serializa a un archivo `.md` legible y determinista:

```markdown
---
deck: Computer Science / System Design
slug: computer-science/system-design
desired_retention: 0.9
new_cards_per_day: 20
max_reviews_per_day: 200
format_version: 1
---

<!-- card:id=0193f1a2-9c8b-7a10-8123-000000000001 type=basic tags=distributed,consensus -->
## Q
What is the main trade-off described by the **CAP theorem** during a network partition?

## A
A distributed data store must choose between **Consistency** (every read receives the most recent write) and **Availability** (every non-failing node returns a non-error response).

## Extra
Source: *Designing Data-Intensive Applications*, Ch. 9.

---

<!-- card:id=0193f1a2-9c8b-7a10-8123-000000000002 type=cloze tags=databases,sql -->
In PostgreSQL, {{c1::MVCC (Multi-Version Concurrency Control)::concurrency model}} allows readers to never block {{c2::writers}}, and writers to never block readers.
```

### Reglas de sincronización SQLite ↔ Carpeta Markdown
1. **Separación contenido vs. programación:** los archivos `.md` guardan el contenido humano limpio (sin ensuciar los `git diff` cada vez que repasas una tarjeta); el estado FSRS y los `review_logs` viven en `.deckforge/state.sqlite` (o en un `schedule.json` opcional dentro de la carpeta si el usuario activa *Sync Schedule*).
2. **Detección por `content_hash` (SHA-256):** si el usuario edita una pregunta en VS Code/Obsidian y vuelve a abrir DeckForge, el `id` del comentario HTML mantiene intacto todo su historial FSRS y actualiza solo el texto.
3. **Portabilidad universal:** en Chromium Desktop usa la **File System Access API** para leer/escribir directamente en la carpeta vinculada; en Safari/Firefox/móvil ofrece `Exportar Bóveda (.zip)` e `Importar Bóveda (.zip)` con la misma estructura exacta de archivos `.md` + `media/`.

---

## 4. Generador de Tarjetas desde PDF / Apuntes con IA (BYOK + Ollama)

### 4.1 Extracción y chunking local (`pdfExtractor.ts`)
1. Cargar `pdfjs-dist` bajo demanda en Web Worker.
2. Extraer texto página por página (`pages: Array<{ pageNumber: number; text: string; charCount: number }>`).
3. El usuario selecciona el rango de páginas (ej. `Páginas 4–12`) y ve la estimación aproximada de tokens antes de confirmar.
4. Agrupar texto en bloques de `~2.500–3.500` palabras respetando saltos de párrafo/página para no cortar definiciones por la mitad.

### 4.2 Esquema Zod de salida estructurada (`AiGeneratedCardsSchema`)

```ts
import { z } from 'zod';

export const GeneratedCardSchema = z.object({
  note_type: z.enum(['basic', 'cloze']),
  front_md: z.string().min(5).max(1000),
  back_md: z.string().max(1500).default(''), // vacío si es cloze pura
  extra_md: z.string().max(400).optional(),  // cita de página/contexto
  tags: z.array(z.string().max(32)).max(5).default([]),
});

export const AiCardBatchSchema = z.object({
  cards: z.array(GeneratedCardSchema).min(1).max(40),
});
```

### 4.3 System Prompt pedagógico (Principio de tarjetas atómicas)
El prompt instruye al LLM (OpenAI, Anthropic, Gemini, OpenRouter u Ollama local) a seguir las reglas de oro de *SuperMemo / Andy Matuschak*:
- **Una idea atómica por tarjeta:** prohibido crear tarjetas con 6 párrafos de respuesta.
- **Preguntas precisas e inequívocas:** sin dependencias vagas del tipo *"¿Qué menciona el texto anterior?"*.
- **Uso inteligente de Cloze (`{{c1::...}}`):** solo para términos clave, fórmulas o relaciones concretas, nunca tapando palabras triviales.
- **Formato técnico real:** usar bloques Markdown con lenguaje (` ```ts `, ` ```sql `) y LaTeX (`$...$`) cuando corresponda.
- **Citar origen:** añadir la página de origen en `extra_md` (ej. `"p. 7"`).
- **Deduplicación en bandeja:** antes de mostrar la *Staging Inbox*, detectar tarjetas casi idénticas (por similitud de tokens contra el mazo destino) y marcarlas con un aviso discreto `Posible duplicado`.
