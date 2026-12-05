# PRD — DeckForge (Local-First Spaced Repetition & AI Study Studio)

## 1. Resumen ejecutivo y problema real

La repetición espaciada es una de las técnicas más probadas de aprendizaje, pero las herramientas actuales obligan a elegir entre dos malos compromisos:

1. **Anki:** extraordinariamente potente y gratuito en escritorio, pero atrapado en una interfaz confusa de los años 2000, con menús crípticos, edición incómoda de Markdown/código, configuración opaca del algoritmo y dependencia de su base binaria propietaria para editar fuera de la app.
2. **Quizlet Plus / Brainscape / RemNote:** interfaces modernas, pero cerradas en la nube, con suscripciones crecientes, muros de pago por funciones básicas (repetición espaciada, modo offline, generación desde apuntes) y *vendor lock-in*.

**DeckForge** une lo mejor de ambos mundos: **velocidad y belleza de producto moderno tipo Linear + rigor científico de FSRS-5 + propiedad real en archivos Markdown/SQLite locales + importación directa de `.apkg` de Anki.**

### Doble objetivo del proyecto
1. **Proyecto *open-source* con comunidad y retención real:** pensado para subir a GitHub Trending, `Show HN`, `r/Anki` y `r/ObsidianMD`, donde los propios programadores y estudiantes proponen mejoras, temas y PRs.
2. **Pieza flagship de ingeniería SaaS para Upwork:** demuestra arquitectura *offline-first*, procesamiento de documentos PDF con IA en cliente + flujo de revisión *Human-in-the-Loop*, gestión de grandes colecciones (10.000+ tarjetas) y diseño UI/UX de precisión.

---

## 2. Análisis competitivo — Dónde ganamos

| Aspecto | Anki | Quizlet Plus | Mochi / RemNote | **DeckForge** |
| --- | --- | --- | --- | --- |
| **Interfaz y UX de estudio** | Anticuada (años 2000) | Moderna (con ruido/ads) | Moderna (parcialmente cerrada) | **Estudio minimalista 100% teclado-primero (< 16 ms por giro)** |
| **Algoritmo** | SM-2 por defecto (FSRS escondido) | Propietario / de pago | SM-2 / FSRS parcial | **FSRS-5 nativo desde el día 1 con vista previa de intervalos** |
| **Formato de datos** | Base binaria `.anki2` | Nube propietaria | Nube / propietario | **SQLite local + Bóveda Markdown `.md` (Git / iCloud / Syncthing / Obsidian)** |
| **Migración desde Anki** | Nativo | Muy limitada | Parcial | **Importador directo de `.apkg` (v2 / v2.1 / v2.1b zstd + media + Cloze)** |
| **PDF / Apuntes → Tarjetas IA** | Plugins rotos | De pago (~8–10 €/mes) | De pago | **Opcional BYOK (OpenAI/Anthropic/Gemini) o Ollama local + bandeja de revisión** |
| **Código y Matemáticas** | Requiere add-ons/HTML | Malo | Bueno | **Markdown nativo + resaltado de sintaxis + KaTeX LaTeX + Cloze** |
| **Precio y Privacidad** | Gratis (iOS 30 €) | Suscripción | Suscripción | **100% Open Source, local, sin cuenta obligatoria** |

---

## 3. Usuarios objetivo y casos de uso

### Persona A — Desarrollador / Ingeniero aprendiendo sistemas, entrevistas o idiomas
- **Perfil:** vive en VS Code, Git y Obsidian; quiere tarjetas con bloques de código limpios (`Rust`, `SQL`, `TypeScript`), atajos de teclado (`Space`, `1-4`, `Cmd+K`) y versionar sus mazos en un repositorio Git o carpeta sincronizada con Syncthing/iCloud.
- **Necesidad:** cero configuración tediosa, edición directa en Markdown, FSRS por defecto y velocidad instantánea.

### Persona B — Estudiante universitario / Medicina / Opositor migrando desde Anki
- **Perfil:** ya tiene mazos de 500 a 8.000 tarjetas en `.apkg` y decenas de PDFs de apuntes por examen.
- **Necesidad:** importar su `.apkg` en 5 segundos sin perder imágenes ni huecos *Cloze* (`{{c1::...}}`), generar borradores de tarjetas desde un PDF de 40 páginas con su propia clave IA u Ollama, filtrar/corregir rápido y estudiar con tranquilidad.

### Persona C — Autodidacta amante de herramientas *local-first* (`r/selfhosted`, `Show HN`)
- **Perfil:** desconfía de las suscripciones en la nube y exige que sus notas sigan siendo legibles dentro de 10 años en texto plano.
- **Necesidad:** abrir la demo en web sin registro, verificar que puede exportar o vincular una carpeta local de `.md` y levantar su instancia propia con Docker en 10 segundos.

---

## 4. Flujos principales de usuario

### Flujo 1 — Sesión de estudio sin fricción (Teclado-Primero)
1. El usuario entra en un mazo (o en `Estudiar todo`) desde la pantalla de inicio o `Cmd+K`.
2. Aparece la tarjeta centrada sobre un lienzo silencioso (`680px`), con Markdown renderizado, código resaltado, ecuaciones KaTeX o huecos *Cloze* ocultos.
3. Pulsa `Space` (o toca la tarjeta) → se revela la respuesta con transición sutil (< 160 ms).
4. Los 4 botones FSRS muestran el intervalo real calculado antes de pulsar:
   - `[1] Otra vez (10m)` · `[2] Difícil (1d)` · `[3] Bien (6d)` · `[4] Fácil (14d)`.
5. Pulsa `3` → la siguiente tarjeta aparece instantáneamente. Si se equivoca de tecla, pulsa `Z` / `Cmd+Z` para **Deshacer** restaurando el estado FSRS exacto.

### Flujo 2 — Importación directa desde Anki (`.apkg`)
1. El usuario arrastra un archivo `.apkg` a DeckForge (100% en local en el navegador; el archivo nunca se sube a ningún servidor).
2. El asistente analiza el paquete en cliente y muestra una vista previa clara: nombre del mazo, nº de notas/tarjetas, tipos detectados (`Básica`, `Invertida`, `Cloze`), archivos multimedia (imágenes/audio) y una muestra de 3 tarjetas renderizadas.
3. El usuario elige si quiere **Importar como nuevas** o **Conservar historial/progreso** (mapeando intervalos de Anki a estabilidad inicial FSRS).
4. Clic en `Importar` → listo para estudiar inmediatamente.

### Flujo 3 — PDF / Apuntes → Tarjetas con IA + Bandeja de Revisión (*Staging*)
1. El usuario abre `Generar desde PDF / Notas` y suelta un PDF (o pega texto/Markdown).
2. `pdfjs-dist` extrae el texto por páginas **en local**, muestra los capítulos/páginas detectados y permite seleccionar el rango de páginas a procesar (evita gastar tokens en portadas o bibliografía) + estilo de tarjeta (`Pregunta/Respuesta`, `Cloze`, `Mixto`) y densidad (`Esencial` / `Detallado`).
3. El motor envía los fragmentos directamente a **Ollama local** o al proveedor **BYOK** elegido, generando tarjetas candidatas en JSON estructurado.
4. **Regla de oro (Bandeja de Revisión):** las tarjetas nunca contaminan un mazo directamente. Entran a un *Staging Inbox* donde el usuario puede aprobar (`A` / `Enter`), editar al vuelo (`E`) o descartar (`D` / `Backspace`) cada tarjeta a toda velocidad antes de guardar el lote en el mazo elegido.

### Flujo 4 — Bóveda Markdown Local (Cero *Lock-in*)
1. El usuario puede vincular una carpeta local en escritorio (File System Access API) **o** exportar/importar su bóveda como ZIP de archivos `.md` + carpeta `media/`.
2. Cada mazo es un archivo Markdown legible y limpio (`decks/system-design.md`) que puede abrirse en Obsidian, editarse en VS Code y sincronizarse con Git, iCloud Drive o Syncthing.

---

## 5. Requisitos funcionales (RF)

| ID | Requisito | Prioridad |
| --- | --- | --- |
| **RF-01** | Motor de repetición espaciada **FSRS-5** (`ts-fsrs`) con 4 calificaciones (`Again / Hard / Good / Easy`), vista previa exacta de próximos intervalos, límites diarios configurables y **Deshacer (`Cmd+Z`)** sin pérdida de consistencia. | P0 |
| **RF-02** | Soporte nativo de tarjetas **Básicas (Markdown)**, **Invertidas (Basic & Reversed)** y **Cloze (`{{c1::respuesta::pista}}`)**, con resaltado de sintaxis para código, **KaTeX (LaTeX)** e imágenes incrustadas. | P0 |
| **RF-03** | Almacenamiento *local-first* dual: **SQLite WASM (OPFS + fallback IndexedDB)** como índice rápido de estudio y logs de repaso + **Bóveda Markdown (`.md`)** para exportación, importación y sincronización de carpeta local (Git/iCloud/Syncthing). | P0 |
| **RF-04** | **Importador cliente de `.apkg` de Anki** compatible con `collection.anki2`, `collection.anki21` y `collection.anki21b` (comprimido con zstd), incluyendo tarjetas Cloze, media e higiene XSS estricta. | P0 |
| **RF-05** | **Generador opcional de tarjetas desde PDF o apuntes** con extracción local de texto por rango de páginas (`pdfjs-dist`), soporte **BYOK** (OpenAI, Anthropic, Gemini, OpenRouter) + **Ollama local**, y **Bandeja de Revisión rápida** (aprobar/editar/descartar por teclado). | P0 |
| **RF-06** | Jerarquía de mazos y submazos (`Programación::Rust::Ownership`), etiquetas (`#entrevista`, `#difícil`), suspensión/enterrado de tarjetas y buscador global instantáneo (`Cmd+K`) con SQLite FTS5. | P0 |
| **RF-07** | Editor de tarjetas en pantalla dividida (*Split-Pane Markdown* + vista previa en vivo + atajo rápido `Cmd+Shift+C` para envolver selección en Cloze). | P0 |
| **RF-08** | Estadísticas útiles y limpias: mapa de calor de constancia estilo GitHub (365 días), retención real vs. objetivo FSRS, pronóstico de carga de los próximos 14 días y distribución de madurez (`Nuevas / Aprendiendo / Jóvenes / Maduras`). | P1 |
| **RF-09** | **Mazos de ejemplo precargados (Modo Demo)** para visitantes de GitHub/`Show HN` (ej. *System Design Essentials*, *TypeScript & React Internals* con código, *LaTeX Math & Cloze Showcase*) listos para estudiar en 1 clic sin registro. | P0 |
| **RF-10** | Estudio 100% manejable con teclado en desktop (`Space`, `1-4`, `Z`, `E`, `Cmd+K`) y ergonómico con pulgar en móvil (gestos opcionales y botones accesibles en zona inferior). | P0 |
| **RF-11** | Modo **Cram / Repaso filtrado** (repasar por etiqueta o antes de un examen sin alterar la programación FSRS si el usuario lo desea). | P1 |
| **RF-12** | **PWA instalable 100% offline** + `Dockerfile` / `docker-compose.yml` para `r/selfhosted`. | P0 |
| **RF-13** | Exportación completa en 1 clic: **Bóveda Markdown (`.zip`)**, **JSON**, **`.sqlite`** y **CSV**. | P0 |
| **RF-14** | Tema **Papel Día / Tinta Oscura** (con fuentes auto-alojadas) e idioma **EN / ES** (inglés por defecto para GitHub/`Show HN`). | P1 |
| **RF-15** | Detección automática de **Sanguijuelas (*Leeches*)** (tarjetas falladas repetidamente) con sugerencia para editarlas o dividirlas. | P1 |

---

## 6. Requisitos no funcionales (RNF)

- **Latencia de estudio:** pasar de una tarjeta a la siguiente o revelar el reverso en `< 16 ms` (60 fps constantes incluso con **10.000 tarjetas** cargadas en SQLite).
- **Seguridad contra `.apkg` maliciosos:** los mazos públicos de Anki contienen HTML arbitrario y scripts antiguos; **100% del HTML importado pasa por DOMPurify estricto** y CSP sin `unsafe-inline` scripts.
- **Privacidad total:** cero telemetría, cero servidores propios, cero peticiones de red durante el estudio. Las API keys BYOK jamás entran en SQLite ni en los archivos `.md` sincronizados con Git.
- **Accesibilidad:** contraste WCAG 2.1 AA en ambos temas, foco visible nítido para navegación 100% teclado, `aria-live` para revelar respuestas y soporte de `prefers-reduced-motion`.

---

## 7. Alcance: MVP vs. v2

### En MVP (para GitHub Trending, `Show HN` y portfolio Upwork)
- Estudio ultrarrápido con **FSRS-5**, Basic / Reversed / Cloze, Markdown, resaltado de código y KaTeX.
- SQLite WASM local (OPFS + fallback) + **Bóveda Markdown (`.md`)** (Folder Sync en Chromium + export/import ZIP universal).
- **Importador `.apkg` de Anki** completo en cliente (`anki2`, `anki21`, `anki21b` zstd, media y Cloze).
- **PDF / Apuntes → Tarjetas IA** (BYOK + Ollama) con selección de páginas y Bandeja de Revisión rápida (más ejemplo demo sin API key).
- Buscador `Cmd+K` (FTS5), editor split-pane, estadísticas (heatmap + pronóstico 14d), mazos demo precargados, PWA offline y Docker 1-liner.

### Fuera de MVP (v2 / roadmap comunitario)
- Optimizador de pesos FSRS personalizados en Web Worker (entrenado sobre el propio `review_logs` del usuario).
- **Oclusión de imágenes (*Image Occlusion*)** interactiva para estudiantes de anatomía/medicina.
- Plugin oficial de sincronización bidireccional con **Obsidian**.
- Empaquetado nativo **Tauri** (macOS/Windows/Linux) para acceso directo al sistema de archivos sin permisos temporales del navegador.
