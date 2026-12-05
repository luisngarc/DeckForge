# BACKLOG.md — Backlog Ágil de DeckForge

Organizado en **6 sprints** (Sprint 0 a Sprint 5) para construir **DeckForge** con ingeniería *local-first* impecable, rendimiento a 60 fps y lanzamiento preparado para GitHub Trending y `Show HN`.

**Convenciones:**
- **Prioridad:** `P0` (imprescindible MVP) · `P1` (alto impacto diferencial) · `P2` (post-MVP / comunidad)
- **Talla:** `S` (< 2h) · `M` (2–5h) · `L` (1 día)

---

## Sprint 0 — Cimientos, SQLite Local, Motor FSRS-5 y Sistema Visual
**Objetivo:** repositorio limpio, tokens Papel/Tinta Oscura, SQLite WASM + FTS5 y núcleo FSRS-5 100% testeado.

| ID | Historia / Tarea | Pri | Talla | Criterios de aceptación (DoD) |
| --- | --- | --- | --- | --- |
| **DF-001** | Inicializar Vite + React 19 + TypeScript strict + Vitest + Playwright + `vite-plugin-pwa`, COOP/COEP y fuentes locales (`Inter`, `Newsreader`, `JetBrains Mono`) | P0 | S | `typecheck`, `test`, `build` en verde; cero peticiones externas para fuentes; COOP/COEP configurado en dev y prod. |
| **DF-002** | Implementar `tokens.css` (Daylight Paper + Deep Ink Dark Mode) y diccionarios `EN / ES` (inglés por defecto) | P0 | S | Contraste WCAG AA en ambos temas; paleta semántica FSRS (`Again/Hard/Good/Easy`) y sin FOUC al recargar. |
| **DF-003** | Implementar SQLite WASM Worker (`src/db/worker.ts`) sobre OPFS + fallback IndexedDB y migración `001_init.sql` (`decks`, `notes`, `notes_fts`, `cards`, `review_logs`, `media_assets`) | P0 | L | Consultas de cola y FTS5 verificadas con unit tests; fallback limpio si `crossOriginIsolated === false`. |
| **DF-004** | Implementar `fsrsScheduler.ts` sobre `ts-fsrs` (vista previa de 4 intervalos, commit atómico, **Deshacer** con snapshot exacto, sibling burying y leech detection) + unit tests | P0 | M | Tests prueban progresión FSRS, formato de intervalos (`10m`, `1d`, `6d`), idempotencia de `Undo` y respeto de límites diarios. |
| **DF-005** | Implementar parser `cloze.ts` (`{{c1::answer::hint}}`) y `cardRenderer.ts` (Markdown + code highlighting modular + KaTeX lazy + DOMPurify estricto + `media://`) + unit tests | P0 | M | Renderiza múltiples Cloze (`c1`, `c2`), bloques de código, fórmulas LaTeX y neutraliza payloads XSS (`<script>`, `onerror=`, `javascript:`). |
| **DF-006** | Crear mazos demo ricos (`demoDecks.ts`: *System Design*, *TypeScript & React Internals* con código, *Math & Cloze Showcase*) cargables/borrables en 1 clic | P0 | S | Un visitante nuevo puede estudiar tarjetas de código, LaTeX y Cloze en 2 segundos sin importar ni crear nada. |

---

## Sprint 1 — Estudio Teclado-Primero, Árbol de Mazos y Editor Split-Pane
**Objetivo:** la experiencia central de estudiar y crear tarjetas supera claramente a Anki en fluidez y estética.

| ID | Historia / Tarea | Pri | Talla | Criterios de aceptación (DoD) |
| --- | --- | --- | --- | --- |
| **DF-101** | Construir `AppShell` + `DeckTree` jerárquico (submazos `::`, contadores `Nuevas / Pendientes`, crear/renombrar/borrar mazo y ajustes FSRS por mazo) | P0 | M | Sidebar colapsable (`Cmd+B`), drawer limpio en móvil (`< 768px`), contadores exactos en `tabular-nums`. |
| **DF-102** | Construir `StudyStage` (tarjeta centrada `680px`, pre-carga de tarjeta `N+1`, atajos `Space`, `1-4`, `Z` Deshacer, `E` Editar, barra de progreso y `SessionCompleteCard`) | P0 | L | Giro y avance `< 16 ms`; feedback visual sutil de tecla; funciona 100% sin ratón en desktop y cómodo con pulgar en móvil. |
| **DF-103** | Construir `CardEditorModal` Split-Pane (Markdown izquierda + preview vivo derecha, tipos `Basic / Reversed / Cloze`, atajo `Cmd+Shift+C` para envolver en Cloze, pegar/subir imágenes a `media_assets`) | P0 | M | Guardar una nota `Reversed` o `Cloze` con `c1` y `c2` crea/sincroniza automáticamente sus tarjetas hijas en SQLite sin perder el progreso FSRS existente. |
| **DF-104** | Construir `CommandPalette` (`Cmd+K`) con búsqueda global FTS5 en notas, salto a mazos y acciones rápidas + `DeckBrowser` (tabla filtrable de tarjetas con suspender/etiquetas) | P0 | M | Responde en `< 25 ms` en colecciones grandes; permite filtrar por `#tag`, `is:due`, `is:leech` o `is:suspended`. |

---

## Sprint 2 — Bóveda Markdown Local (Cero *Lock-in*) y Exportación Total
**Objetivo:** los mazos viven en archivos `.md` limpios que cualquiera puede sincronizar con Git, iCloud, Syncthing u Obsidian.

| ID | Historia / Tarea | Pri | Talla | Criterios de aceptación (DoD) |
| --- | --- | --- | --- | --- |
| **DF-201** | Implementar `markdownVault.ts` (serializador y parser bidireccional `.md` con YAML frontmatter y `<!-- card:id=... -->` + `content_hash` SHA-256) + unit tests round-trip | P0 | M | Serializar → parsear produce 100% fidelidad en Basic, Reversed, Cloze, etiquetas y referencias `media://`; editar el texto en un `.md` conserva el historial FSRS intacto. |
| **DF-202** | Integrar **Local Folder Sync** (File System Access API en Chromium desktop) con botón `Vincular carpeta local` y reconciliación segura de cambios | P0 | M | Permite elegir una carpeta de Git/iCloud/Obsidian, escribir todos los `.md` y detectar modificaciones externas limpiamente. |
| **DF-203** | Implementar exportación/importación universal de **Bóveda Markdown (`.zip`)**, **JSON**, **`.sqlite`** y **CSV** | P0 | S | Funciona en Safari, Firefox y móvil donde File System Access API no está disponible; nunca incluye claves API BYOK. |

---

## Sprint 3 — Importador Directo de `.apkg` de Anki (100% en Cliente)
**Objetivo:** migración sin fricción para cualquier usuario de Anki, sin subir sus mazos a ningún servidor.

| ID | Historia / Tarea | Pri | Talla | Criterios de aceptación (DoD) |
| --- | --- | --- | --- | --- |
| **DF-301** | Implementar `apkgImporter.ts` en Web Worker (`fflate` + `fzstd` + SQLite WASM en memoria) soportando `collection.anki2`, `collection.anki21` y `collection.anki21b` | P0 | L | Unit tests con fixtures reales/sintéticos de los 3 formatos (`anki2`, `anki21`, `anki21b`), extracción de `media` e higiene XSS con DOMPurify. |
| **DF-302** | Implementar conversión de tarjetas Basic, Reversed y Cloze de Anki + mapeo opcional de intervalos actuales a estabilidad/dificultad inicial de FSRS | P0 | M | El usuario elige `Empezar de cero` o `Conservar progreso`; las imágenes `[img]` y audio `[sound:]` se vinculan a `media_assets`. |
| **DF-303** | Construir `ApkgImportModal` (Drag & Drop, barra de progreso por fases, vista previa de 3 tarjetas renderizadas, resumen de avisos y confirmación) | P0 | M | Importar un mazo de 1.000 tarjetas no bloquea el hilo principal (UI fluida) y termina en `< 3.5 s`. |

---

## Sprint 4 — Generador PDF / Apuntes → Tarjetas con IA (BYOK + Ollama) + Estadísticas
**Objetivo:** generar borradores de tarjetas de alta calidad desde apuntes locales y ofrecer métricas claras de retención.

| ID | Historia / Tarea | Pri | Talla | Criterios de aceptación (DoD) |
| --- | --- | --- | --- | --- |
| **DF-401** | Implementar `pdfExtractor.ts` (Web Worker `pdfjs-dist` con carga diferida *lazy*, extracción por páginas y chunking inteligente con estimación de tokens) | P0 | M | Extrae texto de PDFs multipágina en local sin engordar el bundle inicial; maneja PDFs vacíos/escaneados con aviso claro. |
| **DF-402** | Implementar `keyVault.ts` (aislado de SQLite y de la bóveda `.md`) y adaptadores IA (`OpenAI`, `Anthropic`, `Gemini`, `OpenRouter`, `Ollama local`) con `AiCardBatchSchema` (Zod) | P0 | M | Valida formato JSON estricto, soporta `OLLAMA_ORIGINS` con ayuda contextual y nunca persiste claves en SQLite ni archivos `.md`. |
| **DF-403** | Construir `AiGeneratorView` (selector de rango de páginas PDF o texto pegado + **Bandeja de Revisión rápida** con `A` aprobar, `E` editar, `D` descartar, detección de duplicados y modo ejemplo sin API key) | P0 | L | El usuario revisa 15 tarjetas propuestas en < 45 s con teclado; solo las aprobadas entran al mazo destino con referencia a la página fuente. |
| **DF-404** | Construir `StatsView` (heatmap anual 365 días, retención real vs objetivo FSRS, pronóstico de carga 14 días, distribución de madurez) + modo **Cram / Repaso filtrado** | P1 | M | Gráficos SVG puros rápidos y accesibles; funciona igual de bien con 0 repasos que con 10.000. |

---

## Sprint 5 — Stress Test (10.000 Tarjetas), Seguridad XSS, Docker y Lanzamiento
**Objetivo:** rendimiento impecable a gran escala, seguridad verificada y repo irresistible para la comunidad.

| ID | Historia / Tarea | Pri | Talla | Criterios de aceptación (DoD) |
| --- | --- | --- | --- | --- |
| **DF-501** | Suite Playwright E2E (Desktop + Mobile WebKit): estudio por teclado + Deshacer, editor Cloze/LaTeX, importación `.apkg`, flujo PDF → Bandeja IA mock, export Bóveda `.md` y modo offline | P0 | M | CI en GitHub Actions en verde en Chromium y WebKit móvil. |
| **DF-502** | Benchmark de rendimiento con **10.000 tarjetas sintéticas** + auditoría de seguridad XSS con `.apkg` malicioso + auditoría "Zero Telemetry" | P0 | M | Cola diaria `< 20 ms`, búsqueda FTS5 `< 25 ms`, giro de tarjeta `< 16 ms`, `0` scripts ejecutados desde `.apkg` hostil y `0` peticiones externas en estudio. |
| **DF-503** | Configurar PWA offline completa + `Dockerfile` / `docker-compose.yml` con COOP/COEP (`nginx:alpine` `< 50 MB`) | P0 | S | `docker compose up` operativo en 1 comando; modo avión real funcional al 100%. |
| **DF-504** | Preparar lanzamiento público: `README.md` en inglés con vídeo demo 25s, comparación vs Anki/Quizlet, demo desplegada en HTTPS, `LICENSE`, `CONTRIBUTING.md`, `SECURITY.md` y 5 `good first issues` | P0 | M | Publicación lista para `Show HN`, `r/Anki`, `r/ObsidianMD`, `r/selfhosted`, `r/opensource` y X. |

---

## Ideas Post-MVP (Backlog v2 — para la comunidad GitHub)
- **DF-601 (P2):** Optimizador local de los 19 pesos de FSRS-5 en Web Worker a partir del propio `review_logs` del usuario.
- **DF-602 (P2):** Editor interactivo de **Oclusión de Imágenes (*Image Occlusion*)** para anatomía, mapas y diagramas.
- **DF-603 (P2):** Empaquetado nativo **Tauri** (macOS/Windows/Linux) para acceso silencioso permanente a la carpeta Markdown y sincronización directa con Obsidian/Git.
- **DF-604 (P2):** Sincronización cifrada E2EE opcional entre dispositivos vía WebDAV o Git push/pull ligero.
