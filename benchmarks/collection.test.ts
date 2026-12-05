import { writeFileSync } from 'node:fs'
import { it, expect } from 'vitest'
import initSqlite from '@sqlite.org/sqlite-wasm'
import { Repository } from '../src/db/repository'
import { prepareStudyQueue } from '../src/engine/studySession'

/** Actual WASM connection, migrated schema, live FTS triggers and production repository queries. */
it('benchmarks the study queue, global FTS and statistics on 10k cards and 25k reviews', async () => {
  const sqlite = await initSqlite(),
    db = new sqlite.oo1.DB(':memory:', 'c')
  const now = new Date()
  const repo = new Repository(db, sqlite, 'IndexedDB', () => now)
  try {
    await repo.initialize()
    db.exec('DELETE FROM decks; BEGIN IMMEDIATE')
    repo.saveDeck({ id: 'stress', name: 'Stress' })
    db.exec(`CREATE TEMP TABLE seq(i INTEGER PRIMARY KEY);
      INSERT INTO seq WITH RECURSIVE n(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM n WHERE i<25000) SELECT i FROM n;
      INSERT INTO notes(id,deck_id,note_type,front_md,back_md,tags_json,content_hash,created_at,updated_at)
      SELECT 'n'||i,'stress','basic',(CASE i%4 WHEN 0 THEN 'SQLite index' WHEN 1 THEN 'TypeScript closure'
        WHEN 2 THEN 'partition consensus' ELSE 'network latency' END)||' example '||i,
        'A multi-sentence explanation for concept '||i,'["technical"]','hash-'||i,'2024-01-01','2024-01-01' FROM seq WHERE i<=10000;
      INSERT INTO cards(id,note_id,deck_id,state,due_at,created_at,updated_at)
      SELECT 'c'||i,'n'||i,'stress',CASE WHEN i%100=0 THEN 1 WHEN i%5=0 THEN 0 ELSE 2 END,
        strftime('%Y-%m-%dT%H:%M:%fZ','now','start of day','-2 days','+'||(i%16)||' days'),'2024-01-01','2024-01-01' FROM seq WHERE i<=10000;
      UPDATE cards SET stability=8,difficulty=5,reps=3,scheduled_days=8,
        last_review_at=strftime('%Y-%m-%dT%H:%M:%fZ',due_at,'-8 days') WHERE state<>0;
      INSERT INTO review_logs(id,card_id,rating,state_before,stability_before,difficulty_before,due_before,scheduled_days,elapsed_days,duration_ms,reviewed_at)
      SELECT 'r'||i,'c'||(1+((i%8000)/4)*5+(i%4)),1+i%4,2,16.0,5.0,'2024-01-01',6,5,3200,
        strftime('%Y-%m-%dT%H:%M:%fZ','now','start of day','-1 day','-'||(i%365)||' days') FROM seq;
      COMMIT;`)
    expect(db.selectValue('SELECT count(*) FROM cards')).toBe(10000)
    expect(db.selectValue('SELECT count(*) FROM review_logs')).toBe(25000)
    if (process.env.DECKFORGE_BENCHMARK_DB)
      writeFileSync(process.env.DECKFORGE_BENCHMARK_DB, repo.exportSqlite(), { flag: 'wx' })
    expect(repo.queue('stress').length).toBeGreaterThan(200)
    expect(repo.search('partition consensus')).toHaveLength(30)
    function sample(operation: () => unknown) {
      const ms: number[] = []
      for (let i = 0; i < 35; i++) {
        const start = performance.now()
        operation()
        if (i >= 5) ms.push(performance.now() - start)
      }
      ms.sort((a, b) => a - b)
      return { p50: Math.round(ms[14] * 100) / 100, p95: Math.round(ms[28] * 100) / 100 }
    }
    const practiceCards = repo.queue('stress', true)
    const completed = practiceCards.slice(0, 5000).map(({ id }) => ({
      cardId: id, grade: 3 as const, previousProgress: 0,
    }))
    const preparePractice = () => prepareStudyQueue(practiceCards, practiceCards[7500].id, completed)
    expect(preparePractice()).toHaveLength(5000)
    const queue = sample(() => repo.queue('stress')),
      fts = sample(() => repo.search('partition consensus')),
      stats = sample(() => repo.stats()),
      practiceRefresh = sample(preparePractice)
    process.stdout.write(
      'SQLite WASM, 10k cards + 25k reviews, 5 warmups + 30 measured runs (ms): ' +
        JSON.stringify({ queue, fts, stats, practiceRefresh }) +
        '\n',
    )
    expect(queue.p50).toBeLessThan(20)
    expect(fts.p50).toBeLessThan(25)
    expect(stats.p50).toBeLessThan(80)
  } finally {
    db.close()
  }
}, 120000)
