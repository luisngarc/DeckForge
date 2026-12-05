# DESIGN.md — Sistema de Diseño de DeckForge

## 1. Dirección artística y diferenciación

**DeckForge** está diseñado como un **estudio de concentración serena**: combina la precisión tecladista de **Linear** con la calidez legible de la **papelería japonesa** para sesiones de estudio de 30–60 minutos sin fatiga visual.

### Regla de diferenciación visual
- Completamente distinto de **Atrio** (obsidiana arquitectónica), **OpenMacros** (laboratorio verde botánico) y el resto del portfolio.
- **Sin infantilismos tipo Duolingo ni aspecto gris corporativo de los años 2000 tipo Anki.**
- Protagonismo absoluto de la **tipografía de lectura**, el **código bien formateado**, las **ecuaciones matemáticas limpias** y los **atajos de teclado visibles pero discretos (`kbd`)**.

---

## 2. Tokens de diseño (CSS Custom Properties)

```css
:root {
  /* Superficies — Daylight Paper (Default) */
  --bg-app: #faf9f6;               /* Papel algodón muy suave */
  --bg-sidebar: #f3f2ee;           /* Contraste sutil para navegación */
  --bg-card: #ffffff;              /* Tarjeta de estudio con relieve limpio */
  --bg-elevated: #ffffff;
  --bg-subtle: #eceae3;            /* Chips, fondos de código inline, keycaps */
  --bg-hover: #e5e3db;

  /* Tintas */
  --ink-primary: #18181b;          /* Tinta carbón nítida */
  --ink-secondary: #52525b;
  --ink-muted: #71717a;
  --ink-inverse: #ffffff;

  /* Bordes */
  --border-subtle: rgba(24, 24, 27, 0.08);
  --border-strong: rgba(24, 24, 27, 0.16);

  /* Acento principal (Foco de estudio y Cloze) */
  --accent-indigo: #4f46e5;        /* Índigo tinta editorial */
  --accent-indigo-hover: #4338ca;
  --accent-indigo-soft: rgba(79, 70, 229, 0.10);

  /* Escala semántica FSRS (calibrada, nunca chillona) */
  --rate-again: #dc2626;           /* 1 · Again */
  --rate-again-bg: rgba(220, 38, 38, 0.08);
  --rate-hard: #d97706;            /* 2 · Hard */
  --rate-hard-bg: rgba(217, 119, 6, 0.09);
  --rate-good: #059669;            /* 3 · Good */
  --rate-good-bg: rgba(5, 150, 105, 0.09);
  --rate-easy: #0284c7;            /* 4 · Easy */
  --rate-easy-bg: rgba(2, 132, 199, 0.09);

  /* Heatmap de actividad (5 niveles en índigo/tinta) */
  --heat-0: #eceae3;
  --heat-1: #c7d2fe;
  --heat-2: #818cf8;
  --heat-3: #4f46e5;
  --heat-4: #312e81;

  /* Tipografía (todas auto-alojadas en local) */
  --font-ui: 'Inter', system-ui, -apple-system, sans-serif;
  --font-reading-serif: 'Newsreader', Georgia, serif;   /* Opcional en tarjetas de lectura */
  --font-mono: 'JetBrains Mono', ui-monospace, monospace;

  /* Radios */
  --radius-sm: 6px;
  --radius-md: 10px;
  --radius-lg: 16px;

  /* Sombras (sutiles, como una tarjeta física sobre escritorio) */
  --shadow-card: 0 1px 2px rgba(24, 24, 27, 0.04), 0 10px 30px rgba(24, 24, 27, 0.06);
  --shadow-modal: 0 20px 60px rgba(24, 24, 27, 0.16);

  /* Motion */
  --ease-snappy: cubic-bezier(0.2, 0.8, 0.2, 1);
  --dur-flip: 160ms;
  --dur-ui: 200ms;
}

[data-theme='dark'] {
  --bg-app: #111214;               /* Tinta profunda, fatiga cero de noche */
  --bg-sidebar: #16181c;
  --bg-card: #1b1d23;
  --bg-elevated: #21242c;
  --bg-subtle: #252832;
  --bg-hover: #2d313d;

  --ink-primary: #f4f4f5;
  --ink-secondary: #a1a1aa;
  --ink-muted: #71717a;
  --ink-inverse: #111214;

  --border-subtle: rgba(255, 255, 255, 0.08);
  --border-strong: rgba(255, 255, 255, 0.16);

  --accent-indigo: #818cf8;
  --accent-indigo-hover: #6366f1;
  --accent-indigo-soft: rgba(129, 140, 248, 0.14);

  --rate-again: #f87171;
  --rate-again-bg: rgba(248, 113, 113, 0.12);
  --rate-hard: #fbbf24;
  --rate-hard-bg: rgba(251, 191, 36, 0.12);
  --rate-good: #34d399;
  --rate-good-bg: rgba(52, 211, 153, 0.12);
  --rate-easy: #38bdf8;
  --rate-easy-bg: rgba(56, 189, 248, 0.12);

  --heat-0: #22252e;
  --heat-1: #312e81;
  --heat-2: #4338ca;
  --heat-3: #6366f1;
  --heat-4: #a5b4fc;

  --shadow-card: 0 1px 2px rgba(0, 0, 0, 0.3), 0 14px 36px rgba(0, 0, 0, 0.35);
  --shadow-modal: 0 24px 64px rgba(0, 0, 0, 0.6);
}
```

---

## 3. Tipografía y renderizado de contenido técnico

| Rol | Fuente | Tamaño / Peso / Interlineado | Uso |
| --- | --- | --- | --- |
| **Pregunta en Tarjeta** | `Inter` *(o `Newsreader` si el usuario activa modo lectura)* | `1.375rem` (`22px`) · `500` · `lh 1.45` | Frente de tarjeta |
| **Respuesta / Explicación** | `Inter` | `1.0625rem` (`17px`) · `400` · `lh 1.65` | Reverso y notas extra |
| **Bloques de código** | `JetBrains Mono` | `0.875rem` (`14px`) · `400` · `lh 1.6` | Tarjetas de programación con resaltado sintáctico |
| **Ecuaciones matemáticas** | `KaTeX` (auto-alojado) | Escalado automático `1.08em` | Fórmulas `$...$` y `$$...$$` |
| **Keycaps (`kbd`)** | `JetBrains Mono` | `0.6875rem` (`11px`) · `600` | `Space`, `1`, `2`, `3`, `4`, `⌘K` |
| **Contadores y estadísticas** | `JetBrains Mono` | `tabular-nums` | `18 due · 5 new · 92.4%` |

---

## 4. Anatomía de pantallas y layouts

DeckForge es **desktop-first de productividad** (como Linear/Obsidian) pero con un **modo estudio móvil impecable** (`< 768px`) para repasar en el transporte o en el sofá.

### 4.1 Shell principal (`AppShell`)
- **Sidebar izquierdo colapsable (`248px`, `Cmd+B`):**
  - Buscador rápido trigger `Buscar o comando…` (`⌘K`).
  - Vistas globales: `Hoy (Due)`, `Estadísticas`, `Generar desde PDF`, `Importar .apkg`.
  - **Árbol de Mazos (`DeckTree`):** soporta anidación (`Computer Science / System Design`) con contadores limpios a la derecha en `tabular-nums` (azul para `Nuevas`, verde para `Pendientes`).
  - Pie del sidebar: indicador compacto del estado de la bóveda (`Local SQLite · Vault Synced` o `Exportar .md`) + acceso rápido a `Ajustes` y toggle `Claro/Oscuro`.
- **Móvil (`< 768px`):** el sidebar se convierte en un drawer deslizable y el contenido ocupa el 100% del ancho con barra superior limpia.

### 4.2 Escenario de Estudio Sin Distracciones (`StudyStage`)
**La joya de la corona de DeckForge.** Cuando el usuario empieza una sesión, el sidebar se atenúa o colapsa automáticamente para dejar foco total:
- **Barra superior minimalista (`48px`):**
  - Izquierda: `← Salir` + breadcrumb del mazo (`System Design`).
  - Centro: barra de progreso finísima (`3px`, `--accent-indigo`) + contador `12 / 24`.
  - Derecha: botones discretos `Deshacer (Z)`, `Editar (E)`, `Más (⋯)` (Suspender / Enterrar / Info FSRS de esta tarjeta).
- **Tarjeta centrada (`max-width: 680px`, `min-height: 360px`):**
  - Superficie `--bg-card` con borde `1px solid var(--border-subtle)` y `--shadow-card`.
  - **Estado Pregunta:** muestra el frente (y si es *Cloze*, el hueco aparece como pill estilizado `[ ... ]` o `[ pista ]` en `--accent-indigo-soft`).
  - **Estado Respuesta:** una línea divisoria limpia revela el reverso (en *Cloze*, el hueco se resalta en el lugar exacto con fondo suave) más bloque colapsable opcional de `Notas / Fuente` (p. ej. `"p. 14 · Distributed Systems.pdf"`).
- **Barra de evaluación fija en la base:**
  - Antes de revelar: un solo botón ancho y limpio `Mostrar respuesta` con keycap `Space`.
  - Tras revelar: 4 botones iguales con borde de color semántico en hover/focus, keycap arriba a la izquierda y **previsión exacta de FSRS** debajo:
    - `[1] Again · 10m`
    - `[2] Hard · 1d`
    - `[3] Good · 6d`
    - `[4] Easy · 14d`
- **Pantalla de sesión completada (`SessionCompleteCard`):** resumen calmado y satisfactorio: tarjetas repasadas, tiempo total, tasa de acierto de la sesión y siguiente repaso programado (sin confeti excesivo ni gamificación infantil).

### 4.3 Editor Split-Pane de Tarjetas (`CardEditorModal` / `DeckBrowser`)
- Dos columnas en desktop:
  - **Izquierda (Editor Markdown):** selector de mazo, tipo (`Basic`, `Reversed`, `Cloze`), etiquetas, barra mini de formato (negrita, bloque de código, fórmula `$$`, botón `Cloze ⌘⇧C` que envuelve el texto seleccionado en `{{c1::...}}`) y áreas de `Frente` / `Reverso`.
  - **Derecha (Vista previa exacta en tiempo real):** renderiza la tarjeta tal cual se verá al estudiar, incluyendo resaltado sintáctico y KaTeX.

### 4.4 Asistente de Importación `.apkg` (`ApkgImportModal`)
- Zona *Drag & Drop* limpia (`Arrastra cualquier mazo .apkg de Anki — se procesa 100% en tu navegador`).
- Tras analizar en cliente (< 1 s para mazos típicos):
  - Tarjeta de resumen: nombre del mazo, nº tarjetas, nº archivos multimedia, tipos encontrados y alerta transparente si algún campo HTML raro se ha saneado.
  - Mini previsualización real de 3 tarjetas.
  - Selector claro: `Empezar progreso desde cero (Recomendado)` vs `Importar intervalos actuales a FSRS`.
  - CTA `Importar 420 tarjetas`.

### 4.5 Generador PDF / Apuntes → Tarjetas + Bandeja de Revisión (`AiGeneratorView`)
- **Paso 1 — Fuente y Alcance:**
  - Soltar PDF o pegar apuntes Markdown.
  - Selector visual de páginas/secciones extraídas localmente (con estimación aproximada de tokens antes de llamar a la API).
  - Controles simples: `Tipo` (`Mixto / Q&A / Cloze`), `Cantidad objetivo` (`~15 tarjetas`), `Mazo destino`, y proveedor activo (`Ollama local` o `BYOK`). Incluye botón `Probar con apuntes de ejemplo (sin API key)` para la demo pública.
- **Paso 2 — Bandeja de Revisión Rápida (*Card Triage Inbox*):**
  - Muestra las tarjetas propuestas una por una (o en lista filtrable) con barra de atajos clara:
    - `A / Enter`: Aprobar y pasar a la siguiente.
    - `E`: Editar pregunta/respuesta al vuelo.
    - `D / Backspace`: Descartar tarjeta redundante o floja.
  - Indicador de progreso (`8 aprobadas · 2 descartadas · 5 pendientes`) y botón final `Guardar 8 tarjetas en el mazo`.

### 4.6 Panel de Estadísticas (`StatsView`)
- **Fila KPI:** `Racha actual`, `Retención real (30d)` vs `Objetivo FSRS (90%)`, `Total tarjetas maduras`, `Tiempo medio/tarjeta`.
- **Heatmap anual (365 días):** estilo GitHub con tooltip de fecha y nº de repasos.
- **Gráfico de carga futura (14 días):** barras apiladas (`Revisión` + `Aprendizaje`) para anticipar picos de estudio.
- **Distribución del mazo:** barra proporcional (`Nuevas`, `Aprendiendo`, `Jóvenes`, `Maduras`, `Suspendidas`).

---

## 5. Micro-interacciones, Teclado y Accesibilidad

1. **Paleta de Comandos (`Cmd/Ctrl + K`):** busca tarjetas por texto (FTS5), salta a cualquier mazo, crea tarjeta nueva, abre importador `.apkg` o cambia tema sin soltar el teclado.
2. **Feedback de teclado inmediato:** al pulsar `1`, `2`, `3` o `4` durante el estudio, el botón correspondiente muestra un destello de confirmación de `90ms` antes de cargar la siguiente tarjeta.
3. **Respeto a `prefers-reduced-motion: reduce`:** sustituye el flip/deslizado por intercambio limpio instantáneo.
4. **Higiene visual de código y matemáticas:** los bloques de código tienen scroll horizontal limpio dentro de la tarjeta (nunca rompen el ancho de `680px` ni desbordan en móvil `390px`).
