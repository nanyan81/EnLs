export type SqlBindValue = string | number | null;

export interface DatabasePort {
  exec(sql: string): Promise<void>;
  run(sql: string, params?: SqlBindValue[]): Promise<{ changes: number }>;
  getFirst<T>(sql: string, params?: SqlBindValue[]): Promise<T | null>;
  getAll<T>(sql: string, params?: SqlBindValue[]): Promise<T[]>;
  withTransaction<T>(fn: () => Promise<T>): Promise<T>;
}

export interface ClockPort {
  now(): Date;
}

export const systemClock: ClockPort = {
  now: () => new Date(),
};
