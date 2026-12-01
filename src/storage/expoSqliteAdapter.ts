import * as SQLite from 'expo-sqlite';
import { DatabasePort, SqlBindValue } from '../domain/ports';

export class ExpoSqliteAdapter implements DatabasePort {
  private readonly dbPromise: Promise<SQLite.SQLiteDatabase>;

  constructor(databaseName = 'enls.db') {
    this.dbPromise = SQLite.openDatabaseAsync(databaseName);
  }

  async exec(sql: string): Promise<void> {
    const db = await this.dbPromise;
    await db.execAsync(sql);
  }

  async run(sql: string, params: SqlBindValue[] = []): Promise<{ changes: number }> {
    const db = await this.dbPromise;
    const result = await db.runAsync(sql, params);
    return { changes: result.changes };
  }

  async getFirst<T>(sql: string, params: SqlBindValue[] = []): Promise<T | null> {
    const db = await this.dbPromise;
    return db.getFirstAsync<T>(sql, params);
  }

  async getAll<T>(sql: string, params: SqlBindValue[] = []): Promise<T[]> {
    const db = await this.dbPromise;
    return db.getAllAsync<T>(sql, params);
  }

  async withTransaction<T>(fn: () => Promise<T>): Promise<T> {
    const db = await this.dbPromise;
    let output!: T;
    await db.withTransactionAsync(async () => {
      output = await fn();
    });
    return output;
  }
}
