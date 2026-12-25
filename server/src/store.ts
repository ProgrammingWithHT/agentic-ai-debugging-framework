/** Study data in SQLite. Node's own driver, so there is nothing to compile. */
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export type Table = 'observations' | 'ratings';

export class StudyStore {
  #db: DatabaseSync;

  constructor(file: string) {
    if (file !== ':memory:') mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
    this.#db = new DatabaseSync(file);
    this.#db.exec(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS observations (id TEXT PRIMARY KEY, participant INTEGER NOT NULL, body TEXT NOT NULL, saved_at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS ratings      (id TEXT PRIMARY KEY, participant INTEGER NOT NULL, body TEXT NOT NULL, saved_at TEXT NOT NULL);
    `);
  }

  /**
   * Adds a row. An id that exists already is left as it is, so that nobody can change
   * results that were saved before. Returns false in that case.
   */
  add(table: Table, row: { id: string; participant: number }): boolean {
    const result = this.#db
      .prepare(`INSERT OR IGNORE INTO ${table} (id, participant, body, saved_at) VALUES (?, ?, ?, ?)`)
      .run(row.id, row.participant, JSON.stringify(row), new Date().toISOString());
    return result.changes > 0;
  }

  all(table: Table): unknown[] {
    return this.#db.prepare(`SELECT body FROM ${table} ORDER BY participant, saved_at`).all().map((row) => JSON.parse(String(row.body)));
  }

  count(table: Table): number {
    return Number(this.#db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get()!.n);
  }

  clear(): void {
    this.#db.exec('DELETE FROM observations; DELETE FROM ratings;');
  }

  close(): void {
    this.#db.close();
  }
}
