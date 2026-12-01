import { EnlsService } from '../enlsService';
import {
  HttpFetchPort,
  InMemoryAudioCache,
  InMemorySecretStorage,
  systemClock,
  TtsPort,
} from '../ports';
import { NodeSqliteAdapter } from '../../test-utils/nodeSqliteAdapter';

describe('VoiceProfile, custom TTS cache, slow playback, and fallback (v1.1-4)', () => {
  let db: NodeSqliteAdapter;
  let secrets: InMemorySecretStorage;
  let audioCache: InMemoryAudioCache;

  beforeEach(() => {
    db = new NodeSqliteAdapter(':memory:');
    secrets = new InMemorySecretStorage();
    audioCache = new InMemoryAudioCache();
  });

  afterEach(() => {
    db.close();
  });

  it('fetches custom TTS audio once, caches locally for replay, and supports 0.75x slow playback', async () => {
    const speakMock = jest.fn(async () => ({ ok: true }));
    const tts: TtsPort = { speak: speakMock, stop: async () => {} };
    const fakeBytes = new Uint8Array([1, 2, 3, 4]).buffer;
    const fakeFetch: HttpFetchPort = jest.fn(async () => ({
      ok: true,
      status: 200,
      text: async () => '',
      arrayBuffer: async () => fakeBytes,
    }));

    const service = new EnlsService(db, systemClock, tts, secrets, fakeFetch, audioCache);
    await service.initialize();

    await service.updateVoiceProfile({
      languageTrack: 'de',
      mode: 'custom-tts',
      systemVoiceId: '',
      speechRate: 1.0,
      customBaseUrl: 'https://tts.example.com/v1',
      customModel: 'kokoro-v1',
      customVoice: 'de_female_1',
      customApiKey: 'tts-secret-key',
      audioPackBaseUrl: '',
    });

    // Ensure custom TTS API key is never leaked in backup JSON
    const backup = await service.exportBackupJson();
    expect(backup).not.toContain('tts-secret-key');

    // First play: fetches over HTTP and caches
    const entries = await service.listEntries('de');
    await service.speakEntryTerm(entries[0]);
    expect(fakeFetch).toHaveBeenCalledTimes(1);
    expect(speakMock).not.toHaveBeenCalled();
    expect(audioCache.played).toHaveLength(1);
    expect(audioCache.played[0].rate).toBe(1.0);

    // Second play (slow 0.75x): hits local cache without calling HTTP again
    await service.speakEntryTerm(entries[0], { slow: true });
    expect(fakeFetch).toHaveBeenCalledTimes(1);
    expect(audioCache.played).toHaveLength(2);
    expect(audioCache.played[1].rate).toBe(0.75);

    const stats = await service.getAudioCacheStats();
    expect(stats.fileCount).toBe(1);
    expect(stats.totalBytes).toBe(4);

    await service.clearAudioCache();
    expect((await service.getAudioCacheStats()).fileCount).toBe(0);
  });

  it('falls back seamlessly to offline system TTS when custom TTS fails', async () => {
    const speakMock = jest.fn(async () => ({ ok: true }));
    const tts: TtsPort = { speak: speakMock, stop: async () => {} };
    const failingFetch: HttpFetchPort = jest.fn(async () => ({
      ok: false,
      status: 503,
      text: async () => 'Service Unavailable',
    }));

    const service = new EnlsService(db, systemClock, tts, secrets, failingFetch, audioCache);
    await service.initialize();

    await service.updateVoiceProfile({
      languageTrack: 'de',
      mode: 'custom-tts',
      systemVoiceId: 'de-DE-local-1',
      speechRate: 0.9,
      customBaseUrl: 'https://offline.local/v1',
      customModel: 'tts-1',
      customVoice: 'alloy',
      customApiKey: '',
      audioPackBaseUrl: '',
    });

    const res = await service.speakText('Guten Morgen', 'de', { slow: true });
    expect(res.ok).toBe(true);
    expect(speakMock).toHaveBeenCalledWith('Guten Morgen', 'de', {
      voiceId: 'de-DE-local-1',
      rate: 0.75,
    });
  });
});
