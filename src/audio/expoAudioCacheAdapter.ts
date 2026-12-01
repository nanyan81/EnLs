import { createAudioPlayer } from 'expo-audio';
import { Directory, File, Paths } from 'expo-file-system';
import { AudioCachePort } from '../domain/ports';
import { AudioCacheStats } from '../domain/types';

export class ExpoAudioCacheAdapter implements AudioCachePort {
  private readonly cacheDir: Directory;
  private activePlayer: ReturnType<typeof createAudioPlayer> | null = null;

  constructor() {
    this.cacheDir = new Directory(Paths.cache, 'enls-audio-cache');
  }

  private ensureDir(): void {
    if (!this.cacheDir.exists) {
      this.cacheDir.create({ intermediates: true, idempotent: true });
    }
  }

  async getCachedUri(cacheKey: string): Promise<string | null> {
    this.ensureDir();
    const file = new File(this.cacheDir, `${cacheKey}.mp3`);
    return file.exists ? file.uri : null;
  }

  async saveAudioBytes(cacheKey: string, bytes: Uint8Array): Promise<string> {
    this.ensureDir();
    const file = new File(this.cacheDir, `${cacheKey}.mp3`);
    file.write(bytes);
    return file.uri;
  }

  async playAudioUri(uri: string, rate: number): Promise<void> {
    if (this.activePlayer) {
      try {
        this.activePlayer.release();
      } catch {
        // ignore release error
      }
      this.activePlayer = null;
    }

    const player = createAudioPlayer(uri);
    this.activePlayer = player;
    if (typeof player.setPlaybackRate === 'function' && rate !== 1.0) {
      player.setPlaybackRate(rate);
    }
    player.play();
  }

  async getCacheStats(): Promise<AudioCacheStats> {
    this.ensureDir();
    const items = this.cacheDir.list();
    let fileCount = 0;
    let totalBytes = 0;
    for (const item of items) {
      if (item instanceof File) {
        fileCount += 1;
        totalBytes += item.size ?? 0;
      }
    }
    return { fileCount, totalBytes };
  }

  async clearCache(): Promise<void> {
    if (this.cacheDir.exists) {
      this.cacheDir.delete();
    }
    this.ensureDir();
  }
}
