import { LanguageTrack } from './types';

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

export interface TtsSpeakResult {
  ok: boolean;
  message?: string;
}

export interface TtsPort {
  speak(text: string, track: LanguageTrack): Promise<TtsSpeakResult>;
  stop(): Promise<void>;
}

export const noopTts: TtsPort = {
  speak: async () => ({ ok: true }),
  stop: async () => {},
};

export interface SecretStoragePort {
  getSecret(key: string): Promise<string | null>;
  setSecret(key: string, value: string): Promise<void>;
  deleteSecret(key: string): Promise<void>;
}

export class InMemorySecretStorage implements SecretStoragePort {
  private readonly store = new Map<string, string>();

  async getSecret(key: string): Promise<string | null> {
    return this.store.get(key) ?? null;
  }

  async setSecret(key: string, value: string): Promise<void> {
    this.store.set(key, value);
  }

  async deleteSecret(key: string): Promise<void> {
    this.store.delete(key);
  }
}

export interface HttpResponseLike {
  ok: boolean;
  status: number;
  text(): Promise<string>;
}

export type HttpFetchPort = (
  url: string,
  init: {
    method: string;
    headers: Record<string, string>;
    body: string;
    signal?: AbortSignal;
  }
) => Promise<HttpResponseLike>;

export const systemFetch: HttpFetchPort = (url, init) => fetch(url, init);
