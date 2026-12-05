ALTER TABLE decks ADD COLUMN maximum_interval INTEGER NOT NULL DEFAULT 36500 CHECK(maximum_interval BETWEEN 1 AND 36500);
ALTER TABLE decks ADD COLUMN bury_siblings INTEGER NOT NULL DEFAULT 1 CHECK(bury_siblings IN(0,1));
ALTER TABLE decks ADD COLUMN leech_threshold INTEGER NOT NULL DEFAULT 8 CHECK(leech_threshold BETWEEN 1 AND 100);
INSERT INTO schema_migrations VALUES(3,strftime('%Y-%m-%dT%H:%M:%fZ','now'));
PRAGMA user_version=3;
