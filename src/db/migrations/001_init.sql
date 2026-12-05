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
CREATE TRIGGER notes_insert AFTER INSERT ON notes BEGIN
  INSERT INTO notes_fts(rowid,front_md,back_md,extra_md,tags_json)
  VALUES(new.rowid,new.front_md,new.back_md,new.extra_md,new.tags_json);
END;
CREATE TRIGGER notes_delete AFTER DELETE ON notes BEGIN
  INSERT INTO notes_fts(notes_fts,rowid,front_md,back_md,extra_md,tags_json)
  VALUES('delete',old.rowid,old.front_md,old.back_md,old.extra_md,old.tags_json);
END;
CREATE TRIGGER notes_update AFTER UPDATE ON notes BEGIN
  INSERT INTO notes_fts(notes_fts,rowid,front_md,back_md,extra_md,tags_json)
  VALUES('delete',old.rowid,old.front_md,old.back_md,old.extra_md,old.tags_json);
  INSERT INTO notes_fts(rowid,front_md,back_md,extra_md,tags_json)
  VALUES(new.rowid,new.front_md,new.back_md,new.extra_md,new.tags_json);
END;
CREATE INDEX idx_review_card ON review_logs(card_id, reviewed_at);
CREATE INDEX idx_notes_deck ON notes(deck_id);
CREATE INDEX idx_deck_parent ON decks(parent_id);
INSERT INTO schema_migrations VALUES(1,strftime('%Y-%m-%dT%H:%M:%fZ','now'));
PRAGMA user_version=1;

