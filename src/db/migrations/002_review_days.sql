-- Materialize local civil days at the time reviews are recorded. An indexed
-- point update per review avoids a local-time conversion for every historical
-- log whenever the dashboard opens. Deletion covers Undo and cascading deletes.
CREATE TABLE review_days(
  day TEXT PRIMARY KEY,
  reviews INTEGER NOT NULL,
  attempts INTEGER NOT NULL,
  remembered INTEGER NOT NULL,
  duration_ms INTEGER NOT NULL
);
ALTER TABLE review_logs ADD COLUMN local_day TEXT;
CREATE TRIGGER review_day_add AFTER INSERT ON review_logs BEGIN
  UPDATE review_logs SET local_day=coalesce(new.local_day,date(new.reviewed_at,'localtime')) WHERE id=new.id;
  INSERT INTO review_days VALUES(coalesce(new.local_day,date(new.reviewed_at,'localtime')),1,new.state_before=2,new.state_before=2 AND new.rating<>1,new.duration_ms)
  ON CONFLICT(day) DO UPDATE SET reviews=reviews+1,attempts=attempts+excluded.attempts,
    remembered=remembered+excluded.remembered,duration_ms=duration_ms+excluded.duration_ms;
END;
CREATE TRIGGER review_day_delete AFTER DELETE ON review_logs BEGIN
  UPDATE review_days SET reviews=reviews-1,attempts=attempts-(old.state_before=2),
    remembered=remembered-(old.state_before=2 AND old.rating<>1),duration_ms=duration_ms-old.duration_ms WHERE day=old.local_day;
  DELETE FROM review_days WHERE day=old.local_day AND reviews=0;
END;
CREATE INDEX idx_cards_maturity ON cards(suspended,state,scheduled_days);
CREATE INDEX idx_cards_forecast ON cards(max(due_at,coalesce(buried_until,'')),state) WHERE state<>0 AND suspended=0;

UPDATE review_logs SET local_day=date(reviewed_at,'localtime') WHERE local_day IS NULL;
INSERT INTO review_days(day,reviews,attempts,remembered,duration_ms)
SELECT local_day,count(*),sum(state_before=2),sum(state_before=2 AND rating<>1),sum(duration_ms)
FROM review_logs GROUP BY local_day;
INSERT INTO schema_migrations VALUES(2,strftime('%Y-%m-%dT%H:%M:%fZ','now'));
PRAGMA user_version=2;
