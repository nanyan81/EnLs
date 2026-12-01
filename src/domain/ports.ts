import { AudioCacheStats, LanguageTrack, SystemVoiceOption } from './types';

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

export interface TtsSpeakOptions {
  voiceId?: string;
  rate?: number;
}

export interface TtsPort {
  speak(text: string, track: LanguageTrack, options?: TtsSpeakOptions): Promise<TtsSpeakResult>;
  stop(): Promise<void>;
  listVoices?(track: LanguageTrack): Promise<SystemVoiceOption[]>;
}

export const noopTts: TtsPort = {
  speak: async () => ({ ok: true }),
  stop: async () => {},
  listVoices: async () => [],
};

export interface AudioCachePort {
  getCachedUri(cacheKey: string): Promise<string | null>;
  saveAudioBytes(cacheKey: string, bytes: Uint8Array): Promise<string>;
  playAudioUri(uri: string, rate: number): Promise<void>;
  getCacheStats(): Promise<AudioCacheStats>;
  clearCache(): Promise<void>;
}

export class InMemoryAudioCache implements AudioCachePort {
  private readonly files = new Map<string, Uint8Array>();
  public readonly played: Array<{ uri: string; rate: number }> = [];

  async getCachedUri(cacheKey: string): Promise<string | null> {
    return this.files.has(cacheKey) ? `memory://${cacheKey}.mp3` : null;
  }

  async saveAudioBytes(cacheKey: string, bytes: Uint8Array): Promise<string> {
    this.files.set(cacheKey, bytes);
    return `memory://${cacheKey}.mp3`;
  }

  async playAudioUri(uri: string, rate: number): Promise<void> {
    this.played.push({ uri, rate });
  }

  async getCacheStats(): Promise<AudioCacheStats> {
    let totalBytes = 0;
    for (const buf of this.files.values()) {
      totalBytes += buf.byteLength;
    }
    return { fileCount: this.files.size, totalBytes };
  }

  async clearCache(): Promise<void> {
    this.files.clear();
  }
}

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
  arrayBuffer?(): Promise<ArrayBuffer>;
}

export type HttpFetchPort = (
  url: string,
  init: {
    method: string;
    headers?: Record<string, string>;
    body?: string;
    signal?: AbortSignal;
  }
) => Promise<HttpResponseLike>;

export const systemFetch: HttpFetchPort = (url, init) => fetch(url, init);
