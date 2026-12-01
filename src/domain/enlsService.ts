import {
  ByokAiClient,
  DEFAULT_GEMINI_MODEL,
  DEFAULT_OPENAI_BASE_URL,
  DEFAULT_OPENAI_MODEL,
} from '../ai/aiClient';
import { STARTER_DECKS } from '../data/starterPacks';
import { applySchema } from '../storage/schema';
import { applyReviewRating, previewRatings, RatingPreview } from './fsrsScheduler';
import { parseImportPayload } from './importer';
import {
  AudioCachePort,
  ClockPort,
  DatabasePort,
  HttpFetchPort,
  InMemoryAudioCache,
  InMemorySecretStorage,
  noopTts,
  SecretStoragePort,
  systemClock,
  systemFetch,
  TtsPort,
  TtsSpeakResult,
} from './ports';
import {
  AiAutocompleteResult,
  AiConfig,
  AiProviderType,
  AudioCacheStats,
  BackupSnapshot,
  DailyBarBucket,
  DeArticle,
  Deck,
  DeckSummary,
  Entry,
  EntryDraftInput,
  EntryUpdateInput,
  FsrsState,
  HeatmapDayBucket,
  ImportFormat,
  ImportReport,
  LanguageTrack,
  RestoreBackupReport,
  ReviewQueue,
  ReviewRating,
  ReviewState,
  StudyStats,
  SubmitReviewResult,
  SystemVoiceOption,
  TrackDashboardSummary,
  TrackSettings,
  VoiceProfile,
  VoiceSourceMode,
} from './types';

interface DeckRow {
  id: string;
  language_track: LanguageTrack;
  name: string;
  is_starter: number;
  created_at: string;
  updated_at: string;
}

interface EntryRow {
  id: string;
  language_track: LanguageTrack;
  deck_id: string;
  term: string;
  meaning: string;
  example_sentence: string;
  example_translation: string;
  notes: string;
  bridge_term: string;
  de_article: DeArticle | null;
  de_plural: string;
  de_verb_forms: string;
  en_ipa: string;
  en_pos: string;
  fsrs_state: FsrsState;
  due_at: string;
  stability: number;
  difficulty: number;
  elapsed_days: number;
  scheduled_days: number;
  reps: number;
  lapses: number;
  last_review_at: string | null;
  created_at: string;
  updated_at: string;
}

interface SettingsRow {
  language_track: LanguageTrack;
  daily_new_limit: number;
  auto_play_tts: number;
}

export function toLocalDayKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function mapDeckRow(row: DeckRow): Deck {
  return {
    id: row.id,
    languageTrack: row.language_track,
    name: row.name,
    isStarter: row.is_starter === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapEntryRow(row: EntryRow, tags: string[]): Entry {
  return {
    id: row.id,
    languageTrack: row.language_track,
    deckId: row.deck_id,
    term: row.term,
    meaning: row.meaning,
    exampleSentence: row.example_sentence,
    exampleTranslation: row.example_translation,
    notes: row.notes,
    bridgeTerm: row.bridge_term,
    tags,
    deArticle: row.de_article,
    dePlural: row.de_plural,
    deVerbForms: row.de_verb_forms,
    enIpa: row.en_ipa,
    enPos: row.en_pos,
    reviewState: {
      state: row.fsrs_state,
      dueAt: row.due_at,
      stability: row.stability,
      difficulty: row.difficulty,
      elapsedDays: row.elapsed_days,
      scheduledDays: row.scheduled_days,
      reps: row.reps,
      lapses: row.lapses,
      lastReviewAt: row.last_review_at,
    },
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function hashAudioCacheKey(input: string): string {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `aud_${(hash >>> 0).toString(16)}`;
}

function defaultVoiceProfile(track: LanguageTrack): VoiceProfile {
  return {
    languageTrack: track,
    mode: 'system',
    systemVoiceId: '',
    speechRate: 1.0,
    customBaseUrl: DEFAULT_OPENAI_BASE_URL,
    customModel: 'tts-1',
    customVoice: 'alloy',
    customApiKey: '',
    audioPackBaseUrl: '',
  };
}

export class EnlsService {
  private initialized = false;
  private readonly aiClient: ByokAiClient;

  constructor(
    private readonly db: DatabasePort,
    private readonly clock: ClockPort = systemClock,
    private readonly tts: TtsPort = noopTts,
    private readonly secrets: SecretStoragePort = new InMemorySecretStorage(),
    private readonly httpFetch: HttpFetchPort = systemFetch,
    private readonly audioCache: AudioCachePort = new InMemoryAudioCache()
  ) {
    this.aiClient = new ByokAiClient(httpFetch);
  }

  async initialize(): Promise<void> {
    if (this.initialized) {
      return;
    }

    await applySchema(this.db);

    await this.db.withTransaction(async () => {
      for (const track of ['en', 'de'] as const) {
        await this.db.run(
          `INSERT OR IGNORE INTO track_settings (language_track, daily_new_limit, auto_play_tts) VALUES (?, 20, 0)`,
          [track]
        );
      }

      const seededRow = await this.db.getFirst<{ value: string }>(
        `SELECT value FROM meta WHERE key = 'starter_seeded'`
      );

      if (!seededRow) {
        const nowIso = this.clock.now().toISOString();
        for (const deckSeed of STARTER_DECKS) {
          await this.db.run(
            `INSERT INTO decks (id, language_track, name, is_starter, created_at, updated_at)
             VALUES (?, ?, ?, 1, ?, ?)`,
            [deckSeed.id, deckSeed.languageTrack, deckSeed.name, nowIso, nowIso]
          );

          for (let index = 0; index < deckSeed.entries.length; index += 1) {
            const item = deckSeed.entries[index];
            const entryId = `${deckSeed.id}-${String(index + 1).padStart(3, '0')}`;
            await this.db.run(
              `INSERT INTO entries (
                id, language_track, deck_id, term, meaning, example_sentence, example_translation,
                notes, bridge_term, de_article, de_plural, de_verb_forms, en_ipa, en_pos,
                fsrs_state, due_at, stability, difficulty, elapsed_days, scheduled_days, reps, lapses,
                last_review_at, created_at, updated_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'New', ?, 0, 0, 0, 0, 0, 0, NULL, ?, ?)`,
              [
                entryId,
                deckSeed.languageTrack,
                deckSeed.id,
                item.term,
                item.meaning,
                item.exampleSentence,
                item.exampleTranslation,
                item.notes ?? '',
                item.bridgeTerm ?? '',
                item.deArticle ?? null,
                item.dePlural ?? '',
                item.deVerbForms ?? '',
                item.enIpa ?? '',
                item.enPos ?? '',
                nowIso,
                nowIso,
                nowIso,
              ]
            );

            for (const tag of item.tags) {
              const cleanTag = tag.trim();
              if (cleanTag) {
                await this.db.run(
                  `INSERT OR IGNORE INTO entry_tags (entry_id, tag) VALUES (?, ?)`,
                  [entryId, cleanTag]
                );
              }
            }
          }
        }

        await this.db.run(`INSERT INTO meta (key, value) VALUES ('starter_seeded', '1')`);
      }
    });

    this.initialized = true;
  }

  async getSettings(track: LanguageTrack): Promise<TrackSettings> {
    const row = await this.db.getFirst<SettingsRow>(
      `SELECT language_track, daily_new_limit, auto_play_tts FROM track_settings WHERE language_track = ?`,
      [track]
    );
    if (!row) {
      return { languageTrack: track, dailyNewLimit: 20, autoPlayTts: false };
    }
    return {
      languageTrack: row.language_track,
      dailyNewLimit: row.daily_new_limit,
      autoPlayTts: row.auto_play_tts === 1,
    };
  }

  async updateSettings(
    track: LanguageTrack,
    patch: { dailyNewLimit?: number; autoPlayTts?: boolean }
  ): Promise<TrackSettings> {
    const current = await this.getSettings(track);
    const nextLimit =
      patch.dailyNewLimit !== undefined
        ? Math.max(0, Math.floor(patch.dailyNewLimit))
        : current.dailyNewLimit;
    const nextAutoPlay =
      patch.autoPlayTts !== undefined ? patch.autoPlayTts : current.autoPlayTts;

    await this.db.run(
      `INSERT INTO track_settings (language_track, daily_new_limit, auto_play_tts)
       VALUES (?, ?, ?)
       ON CONFLICT(language_track) DO UPDATE SET
         daily_new_limit = excluded.daily_new_limit,
         auto_play_tts = excluded.auto_play_tts`,
      [track, nextLimit, nextAutoPlay ? 1 : 0]
    );

    return {
      languageTrack: track,
      dailyNewLimit: nextLimit,
      autoPlayTts: nextAutoPlay,
    };
  }

  async listSystemVoices(track: LanguageTrack): Promise<SystemVoiceOption[]> {
    if (!this.tts.listVoices) {
      return [];
    }
    return this.tts.listVoices(track);
  }

  async getVoiceProfile(track: LanguageTrack): Promise<VoiceProfile> {
    const [row, apiKey] = await Promise.all([
      this.db.getFirst<{ value: string }>(`SELECT value FROM meta WHERE key = ?`, [
        `voice_profile_${track}`,
      ]),
      this.secrets.getSecret(`enls_tts_api_key_${track}`),
    ]);

    const defaults = defaultVoiceProfile(track);
    if (!row) {
      return { ...defaults, customApiKey: apiKey ?? '' };
    }

    try {
      const parsed = JSON.parse(row.value) as Partial<VoiceProfile>;
      const mode: VoiceSourceMode =
        parsed.mode === 'custom-tts' || parsed.mode === 'audio-pack' ? parsed.mode : 'system';
      const rate =
        typeof parsed.speechRate === 'number' && parsed.speechRate >= 0.5 && parsed.speechRate <= 1.5
          ? parsed.speechRate
          : 1.0;

      return {
        languageTrack: track,
        mode,
        systemVoiceId: typeof parsed.systemVoiceId === 'string' ? parsed.systemVoiceId : '',
        speechRate: rate,
        customBaseUrl:
          typeof parsed.customBaseUrl === 'string' && parsed.customBaseUrl.trim()
            ? parsed.customBaseUrl
            : defaults.customBaseUrl,
        customModel:
          typeof parsed.customModel === 'string' && parsed.customModel.trim()
            ? parsed.customModel
            : defaults.customModel,
        customVoice:
          typeof parsed.customVoice === 'string' && parsed.customVoice.trim()
            ? parsed.customVoice
            : defaults.customVoice,
        customApiKey: apiKey ?? '',
        audioPackBaseUrl:
          typeof parsed.audioPackBaseUrl === 'string' ? parsed.audioPackBaseUrl : '',
      };
    } catch {
      return { ...defaults, customApiKey: apiKey ?? '' };
    }
  }

  async updateVoiceProfile(profile: VoiceProfile): Promise<VoiceProfile> {
    const track = profile.languageTrack;
    const rate = Math.min(1.5, Math.max(0.5, Number(profile.speechRate) || 1.0));
    const cleanNonSecret = {
      mode: profile.mode,
      systemVoiceId: profile.systemVoiceId.trim(),
      speechRate: rate,
      customBaseUrl: profile.customBaseUrl.trim() || DEFAULT_OPENAI_BASE_URL,
      customModel: profile.customModel.trim() || 'tts-1',
      customVoice: profile.customVoice.trim() || 'alloy',
      audioPackBaseUrl: profile.audioPackBaseUrl.trim(),
    };

    await this.db.run(
      `INSERT INTO meta (key, value) VALUES (?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
      [`voice_profile_${track}`, JSON.stringify(cleanNonSecret)]
    );

    const cleanKey = profile.customApiKey.trim();
    if (cleanKey) {
      await this.secrets.setSecret(`enls_tts_api_key_${track}`, cleanKey);
    } else {
      await this.secrets.deleteSecret(`enls_tts_api_key_${track}`);
    }

    return {
      languageTrack: track,
      ...cleanNonSecret,
      customApiKey: cleanKey,
    };
  }

  async getAudioCacheStats(): Promise<AudioCacheStats> {
    return this.audioCache.getCacheStats();
  }

  async clearAudioCache(): Promise<void> {
    await this.audioCache.clearCache();
  }

  async speakEntryTerm(
    entry: Pick<Entry, 'term' | 'deArticle' | 'languageTrack'>,
    options?: { slow?: boolean }
  ): Promise<TtsSpeakResult> {
    const spoken =
      entry.languageTrack === 'de' && entry.deArticle
        ? `${entry.deArticle} ${entry.term}`
        : entry.term;
    return this.speakText(spoken, entry.languageTrack, options);
  }

  async speakText(
    text: string,
    track: LanguageTrack,
    options?: { slow?: boolean }
  ): Promise<TtsSpeakResult> {
    const cleanText = text.trim();
    if (!cleanText) {
      return { ok: false, message: '没有可朗读的文本' };
    }

    const profile = await this.getVoiceProfile(track);
    const rate = options?.slow ? 0.75 : profile.speechRate;

    if (profile.mode === 'custom-tts' || profile.mode === 'audio-pack') {
      const playedCustom = await this.tryPlayExternalVoice(profile, cleanText, rate);
      if (playedCustom) {
        return { ok: true };
      }
    }

    return this.tts.speak(cleanText, track, {
      voiceId: profile.systemVoiceId || undefined,
      rate,
    });
  }

  private async tryPlayExternalVoice(
    profile: VoiceProfile,
    text: string,
    rate: number
  ): Promise<boolean> {
    const cacheIdentity =
      profile.mode === 'custom-tts'
        ? `${profile.languageTrack}|tts|${profile.customBaseUrl}|${profile.customModel}|${profile.customVoice}|${text}`
        : `${profile.languageTrack}|pack|${profile.audioPackBaseUrl}|${text}`;
    const cacheKey = hashAudioCacheKey(cacheIdentity);

    try {
      const cachedUri = await this.audioCache.getCachedUri(cacheKey);
      if (cachedUri) {
        await this.audioCache.playAudioUri(cachedUri, rate);
        return true;
      }

      let response: Awaited<ReturnType<HttpFetchPort>> | null = null;
      if (profile.mode === 'custom-tts') {
        const base = profile.customBaseUrl.trim().replace(/\/+$/, '');
        if (!base) return false;
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (profile.customApiKey.trim()) {
          headers.Authorization = `Bearer ${profile.customApiKey.trim()}`;
        }
        response = await this.httpFetch(`${base}/audio/speech`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            model: profile.customModel || 'tts-1',
            input: text,
            voice: profile.customVoice || 'alloy',
            response_format: 'mp3',
          }),
        });
      } else if (profile.mode === 'audio-pack') {
        const base = profile.audioPackBaseUrl.trim().replace(/\/+$/, '');
        if (!base) return false;
        response = await this.httpFetch(
          `${base}/${profile.languageTrack}/${encodeURIComponent(text)}.mp3`,
          { method: 'GET' }
        );
      }

      if (!response || !response.ok || !response.arrayBuffer) {
        return false;
      }

      const buffer = await response.arrayBuffer();
      const bytes = new Uint8Array(buffer);
      if (bytes.byteLength === 0) {
        return false;
      }

      const uri = await this.audioCache.saveAudioBytes(cacheKey, bytes);
      await this.audioCache.playAudioUri(uri, rate);
      return true;
    } catch {
      return false;
    }
  }

  async getAiConfig(): Promise<AiConfig> {
    const [providerRow, baseUrlRow, modelRow, apiKey] = await Promise.all([
      this.db.getFirst<{ value: string }>(`SELECT value FROM meta WHERE key = 'ai_provider'`),
      this.db.getFirst<{ value: string }>(`SELECT value FROM meta WHERE key = 'ai_base_url'`),
      this.db.getFirst<{ value: string }>(`SELECT value FROM meta WHERE key = 'ai_model'`),
      this.secrets.getSecret('enls_ai_api_key'),
    ]);

    const provider: AiProviderType =
      providerRow?.value === 'openai-compatible' ? 'openai-compatible' : 'gemini';
    const defaultModel =
      provider === 'gemini' ? DEFAULT_GEMINI_MODEL : DEFAULT_OPENAI_MODEL;

    return {
      provider,
      baseUrl: baseUrlRow?.value ?? DEFAULT_OPENAI_BASE_URL,
      model: modelRow?.value ?? defaultModel,
      apiKey: apiKey ?? '',
    };
  }

  async updateAiConfig(config: AiConfig): Promise<AiConfig> {
    const provider: AiProviderType =
      config.provider === 'openai-compatible' ? 'openai-compatible' : 'gemini';
    const baseUrl = config.baseUrl.trim() || DEFAULT_OPENAI_BASE_URL;
    const model =
      config.model.trim() ||
      (provider === 'gemini' ? DEFAULT_GEMINI_MODEL : DEFAULT_OPENAI_MODEL);
    const apiKey = config.apiKey.trim();

    await this.db.withTransaction(async () => {
      await this.db.run(
        `INSERT INTO meta (key, value) VALUES ('ai_provider', ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
        [provider]
      );
      await this.db.run(
        `INSERT INTO meta (key, value) VALUES ('ai_base_url', ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
        [baseUrl]
      );
      await this.db.run(
        `INSERT INTO meta (key, value) VALUES ('ai_model', ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
        [model]
      );
    });

    if (apiKey) {
      await this.secrets.setSecret('enls_ai_api_key', apiKey);
    } else {
      await this.secrets.deleteSecret('enls_ai_api_key');
    }

    return { provider, baseUrl, model, apiKey };
  }

  async aiAutocompleteEntry(
    track: LanguageTrack,
    term: string
  ): Promise<AiAutocompleteResult> {
    const config = await this.getAiConfig();
    return this.aiClient.autocompleteEntry(config, track, term);
  }

  async aiExplainEntry(entry: Entry): Promise<string> {
    const config = await this.getAiConfig();
    return this.aiClient.explainEntry(config, entry);
  }

  async listDecks(track: LanguageTrack): Promise<Deck[]> {
    const rows = await this.db.getAll<DeckRow>(
      `SELECT id, language_track, name, is_starter, created_at, updated_at
       FROM decks
       WHERE language_track = ?
       ORDER BY is_starter DESC, created_at ASC`,
      [track]
    );
    return rows.map(mapDeckRow);
  }

  async getDashboardSummary(track: LanguageTrack): Promise<TrackDashboardSummary> {
    const now = this.clock.now();
    const nowIso = now.toISOString();
    const todayKey = toLocalDayKey(now);
    const settings = await this.getSettings(track);

    const newStudiedRow = await this.db.getFirst<{ count: number }>(
      `SELECT COUNT(*) AS count
       FROM review_logs
       WHERE language_track = ? AND local_day = ? AND was_new = 1`,
      [track, todayKey]
    );
    const newStudiedToday = newStudiedRow?.count ?? 0;

    const deckRows = await this.db.getAll<DeckRow>(
      `SELECT id, language_track, name, is_starter, created_at, updated_at
       FROM decks
       WHERE language_track = ?
       ORDER BY is_starter DESC, created_at ASC`,
      [track]
    );

    const countRows = await this.db.getAll<{
      deck_id: string;
      total_count: number;
      due_count: number;
      new_count: number;
    }>(
      `SELECT
         deck_id,
         COUNT(*) AS total_count,
         SUM(CASE WHEN fsrs_state != 'New' AND due_at <= ? THEN 1 ELSE 0 END) AS due_count,
         SUM(CASE WHEN fsrs_state = 'New' THEN 1 ELSE 0 END) AS new_count
       FROM entries
       WHERE language_track = ?
       GROUP BY deck_id`,
      [nowIso, track]
    );

    const countsByDeck = new Map(countRows.map((row) => [row.deck_id, row]));

    let dueCount = 0;
    let totalNewEntries = 0;
    let totalEntries = 0;

    const decks: DeckSummary[] = deckRows.map((deckRow) => {
      const counts = countsByDeck.get(deckRow.id);
      const deckTotal = counts?.total_count ?? 0;
      const deckDue = counts?.due_count ?? 0;
      const deckNew = counts?.new_count ?? 0;
      totalEntries += deckTotal;
      dueCount += deckDue;
      totalNewEntries += deckNew;
      return {
        deck: mapDeckRow(deckRow),
        totalEntries: deckTotal,
        dueCount: deckDue,
        newCount: deckNew,
      };
    });

    const newRemainingToday = Math.min(
      totalNewEntries,
      Math.max(0, settings.dailyNewLimit - newStudiedToday)
    );

    return {
      languageTrack: track,
      dueCount,
      newRemainingToday,
      totalNewEntries,
      dailyNewLimit: settings.dailyNewLimit,
      totalEntries,
      decks,
    };
  }

  async listEntries(
    track: LanguageTrack,
    filter?: { deckId?: string; tag?: string; search?: string }
  ): Promise<Entry[]> {
    const conditions: string[] = ['e.language_track = ?'];
    const params: (string | number | null)[] = [track];

    if (filter?.deckId) {
      conditions.push('e.deck_id = ?');
      params.push(filter.deckId);
    }

    if (filter?.search?.trim()) {
      const pattern = `%${filter.search.trim().toLowerCase()}%`;
      conditions.push('(LOWER(e.term) LIKE ? OR LOWER(e.meaning) LIKE ?)');
      params.push(pattern, pattern);
    }

    if (filter?.tag?.trim()) {
      conditions.push(
        `EXISTS (SELECT 1 FROM entry_tags et WHERE et.entry_id = e.id AND et.tag = ?)`
      );
      params.push(filter.tag.trim());
    }

    const entryRows = await this.db.getAll<EntryRow>(
      `SELECT e.*
       FROM entries e
       WHERE ${conditions.join(' AND ')}
       ORDER BY e.created_at DESC, e.id DESC`,
      params
    );

    return this.hydrateEntries(track, entryRows);
  }

  async buildReviewQueue(track: LanguageTrack, deckId?: string): Promise<ReviewQueue> {
    const now = this.clock.now();
    const nowIso = now.toISOString();
    const todayKey = toLocalDayKey(now);
    const settings = await this.getSettings(track);

    const newStudiedRow = await this.db.getFirst<{ count: number }>(
      `SELECT COUNT(*) AS count
       FROM review_logs
       WHERE language_track = ? AND local_day = ? AND was_new = 1`,
      [track, todayKey]
    );
    const newStudiedToday = newStudiedRow?.count ?? 0;
    const remainingNewQuota = Math.max(0, settings.dailyNewLimit - newStudiedToday);

    const dueParams: (string | number | null)[] = [track, nowIso];
    const deckClause = deckId ? ' AND deck_id = ?' : '';
    if (deckId) {
      dueParams.push(deckId);
    }

    const dueRows = await this.db.getAll<EntryRow>(
      `SELECT *
       FROM entries
       WHERE language_track = ? AND fsrs_state != 'New' AND due_at <= ?${deckClause}
       ORDER BY due_at ASC, created_at ASC`,
      dueParams
    );

    let newRows: EntryRow[] = [];
    if (remainingNewQuota > 0) {
      const newParams: (string | number | null)[] = [track];
      if (deckId) {
        newParams.push(deckId);
      }
      newParams.push(remainingNewQuota);

      newRows = await this.db.getAll<EntryRow>(
        `SELECT *
         FROM entries
         WHERE language_track = ? AND fsrs_state = 'New'${deckClause}
         ORDER BY created_at ASC, id ASC
         LIMIT ?`,
        newParams
      );
    }

    const combined = await this.hydrateEntries(track, [...dueRows, ...newRows]);
    return {
      languageTrack: track,
      deckId: deckId ?? null,
      dueCount: dueRows.length,
      newCount: newRows.length,
      entries: combined,
    };
  }

  getRatingPreviews(entry: Entry): RatingPreview[] {
    return previewRatings(entry.reviewState, this.clock.now());
  }

  async submitReview(entryId: string, rating: ReviewRating): Promise<SubmitReviewResult> {
    const row = await this.db.getFirst<EntryRow>(`SELECT * FROM entries WHERE id = ?`, [entryId]);
    if (!row) {
      throw new Error(`Entry not found: ${entryId}`);
    }

    const tagRows = await this.db.getAll<{ tag: string }>(
      `SELECT tag FROM entry_tags WHERE entry_id = ?`,
      [entryId]
    );
    const currentEntry = mapEntryRow(
      row,
      tagRows.map((t) => t.tag)
    );

    const now = this.clock.now();
    const nowIso = now.toISOString();
    const todayKey = toLocalDayKey(now);
    const wasNew = currentEntry.reviewState.state === 'New' ? 1 : 0;
    const nextState = applyReviewRating(currentEntry.reviewState, rating, now);

    const logId = `rev-${entryId}-${now.getTime()}-${Math.random().toString(36).slice(2, 8)}`;

    await this.db.withTransaction(async () => {
      await this.db.run(
        `UPDATE entries
         SET fsrs_state = ?,
             due_at = ?,
             stability = ?,
             difficulty = ?,
             elapsed_days = ?,
             scheduled_days = ?,
             reps = ?,
             lapses = ?,
             last_review_at = ?,
             updated_at = ?
         WHERE id = ?`,
        [
          nextState.state,
          nextState.dueAt,
          nextState.stability,
          nextState.difficulty,
          nextState.elapsedDays,
          nextState.scheduledDays,
          nextState.reps,
          nextState.lapses,
          nextState.lastReviewAt,
          nowIso,
          entryId,
        ]
      );

      await this.db.run(
        `INSERT INTO review_logs (id, entry_id, language_track, rating, was_new, reviewed_at, local_day)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [logId, entryId, currentEntry.languageTrack, rating, wasNew, nowIso, todayKey]
      );
    });

    return {
      updatedEntry: {
        ...currentEntry,
        reviewState: nextState,
        updatedAt: nowIso,
      },
      previousReviewState: currentEntry.reviewState,
      reviewLogId: logId,
      shouldRequeueInSession: rating === 1,
    };
  }

  async undoReview(
    entryId: string,
    previousReviewState: ReviewState,
    reviewLogId: string
  ): Promise<Entry> {
    const nowIso = this.clock.now().toISOString();
    await this.db.withTransaction(async () => {
      await this.db.run(
        `UPDATE entries
         SET fsrs_state = ?,
             due_at = ?,
             stability = ?,
             difficulty = ?,
             elapsed_days = ?,
             scheduled_days = ?,
             reps = ?,
             lapses = ?,
             last_review_at = ?,
             updated_at = ?
         WHERE id = ?`,
        [
          previousReviewState.state,
          previousReviewState.dueAt,
          previousReviewState.stability,
          previousReviewState.difficulty,
          previousReviewState.elapsedDays,
          previousReviewState.scheduledDays,
          previousReviewState.reps,
          previousReviewState.lapses,
          previousReviewState.lastReviewAt,
          nowIso,
          entryId,
        ]
      );
      await this.db.run(`DELETE FROM review_logs WHERE id = ?`, [reviewLogId]);
    });

    const restored = await this.getEntryById(entryId);
    if (!restored) {
      throw new Error(`Entry not found after undo: ${entryId}`);
    }
    return restored;
  }

  async createDeck(track: LanguageTrack, name: string): Promise<Deck> {
    const cleanName = name.trim();
    if (!cleanName) {
      throw new Error('牌组名称不能为空');
    }
    const nowIso = this.clock.now().toISOString();
    const id = `deck-${track}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    await this.db.run(
      `INSERT INTO decks (id, language_track, name, is_starter, created_at, updated_at)
       VALUES (?, ?, ?, 0, ?, ?)`,
      [id, track, cleanName, nowIso, nowIso]
    );
    return {
      id,
      languageTrack: track,
      name: cleanName,
      isStarter: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
  }

  async renameDeck(deckId: string, name: string): Promise<Deck> {
    const cleanName = name.trim();
    if (!cleanName) {
      throw new Error('牌组名称不能为空');
    }
    const nowIso = this.clock.now().toISOString();
    const result = await this.db.run(
      `UPDATE decks SET name = ?, updated_at = ? WHERE id = ?`,
      [cleanName, nowIso, deckId]
    );
    if (result.changes === 0) {
      throw new Error(`Deck not found: ${deckId}`);
    }
    const row = await this.db.getFirst<DeckRow>(`SELECT * FROM decks WHERE id = ?`, [deckId]);
    if (!row) {
      throw new Error(`Deck not found: ${deckId}`);
    }
    return mapDeckRow(row);
  }

  async deleteDeck(deckId: string): Promise<void> {
    await this.db.run(`DELETE FROM decks WHERE id = ?`, [deckId]);
  }

  async listTags(track: LanguageTrack): Promise<string[]> {
    const rows = await this.db.getAll<{ tag: string }>(
      `SELECT DISTINCT et.tag
       FROM entry_tags et
       INNER JOIN entries e ON e.id = et.entry_id
       WHERE e.language_track = ?
       ORDER BY et.tag ASC`,
      [track]
    );
    return rows.map((r) => r.tag);
  }

  async getEntryById(entryId: string): Promise<Entry | null> {
    const row = await this.db.getFirst<EntryRow>(`SELECT * FROM entries WHERE id = ?`, [entryId]);
    if (!row) {
      return null;
    }
    const tagRows = await this.db.getAll<{ tag: string }>(
      `SELECT tag FROM entry_tags WHERE entry_id = ?`,
      [entryId]
    );
    return mapEntryRow(
      row,
      tagRows.map((t) => t.tag)
    );
  }

  async createEntry(input: EntryDraftInput): Promise<Entry> {
    const term = input.term.trim();
    const meaning = input.meaning.trim();
    if (!term || !meaning) {
      throw new Error('词头和中文释义为必填项');
    }

    const deck = await this.db.getFirst<DeckRow>(
      `SELECT * FROM decks WHERE id = ? AND language_track = ?`,
      [input.deckId, input.languageTrack]
    );
    if (!deck) {
      throw new Error('所选牌组不存在或不属于当前语言空间');
    }

    const nowIso = this.clock.now().toISOString();
    const id = `entry-${input.languageTrack}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const uniqueTags = Array.from(
      new Set((input.tags ?? []).map((t) => t.trim()).filter(Boolean))
    );

    await this.db.withTransaction(async () => {
      await this.db.run(
        `INSERT INTO entries (
          id, language_track, deck_id, term, meaning, example_sentence, example_translation,
          notes, bridge_term, de_article, de_plural, de_verb_forms, en_ipa, en_pos,
          fsrs_state, due_at, stability, difficulty, elapsed_days, scheduled_days, reps, lapses,
          last_review_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'New', ?, 0, 0, 0, 0, 0, 0, NULL, ?, ?)`,
        [
          id,
          input.languageTrack,
          input.deckId,
          term,
          meaning,
          (input.exampleSentence ?? '').trim(),
          (input.exampleTranslation ?? '').trim(),
          (input.notes ?? '').trim(),
          (input.bridgeTerm ?? '').trim(),
          input.languageTrack === 'de' ? (input.deArticle ?? null) : null,
          input.languageTrack === 'de' ? (input.dePlural ?? '').trim() : '',
          input.languageTrack === 'de' ? (input.deVerbForms ?? '').trim() : '',
          input.languageTrack === 'en' ? (input.enIpa ?? '').trim() : '',
          input.languageTrack === 'en' ? (input.enPos ?? '').trim() : '',
          nowIso,
          nowIso,
          nowIso,
        ]
      );

      for (const tag of uniqueTags) {
        await this.db.run(`INSERT OR IGNORE INTO entry_tags (entry_id, tag) VALUES (?, ?)`, [
          id,
          tag,
        ]);
      }
    });

    const created = await this.getEntryById(id);
    if (!created) {
      throw new Error('Failed to load created entry');
    }
    return created;
  }

  async updateEntry(entryId: string, patch: EntryUpdateInput): Promise<Entry> {
    const existing = await this.getEntryById(entryId);
    if (!existing) {
      throw new Error(`Entry not found: ${entryId}`);
    }

    const nextTerm = patch.term !== undefined ? patch.term.trim() : existing.term;
    const nextMeaning = patch.meaning !== undefined ? patch.meaning.trim() : existing.meaning;
    if (!nextTerm || !nextMeaning) {
      throw new Error('词头和中文释义为必填项');
    }

    const nextDeckId = patch.deckId ?? existing.deckId;
    const nowIso = this.clock.now().toISOString();

    await this.db.withTransaction(async () => {
      await this.db.run(
        `UPDATE entries
         SET deck_id = ?,
             term = ?,
             meaning = ?,
             example_sentence = ?,
             example_translation = ?,
             notes = ?,
             bridge_term = ?,
             de_article = ?,
             de_plural = ?,
             de_verb_forms = ?,
             en_ipa = ?,
             en_pos = ?,
             updated_at = ?
         WHERE id = ?`,
        [
          nextDeckId,
          nextTerm,
          nextMeaning,
          patch.exampleSentence !== undefined
            ? patch.exampleSentence.trim()
            : existing.exampleSentence,
          patch.exampleTranslation !== undefined
            ? patch.exampleTranslation.trim()
            : existing.exampleTranslation,
          patch.notes !== undefined ? patch.notes.trim() : existing.notes,
          patch.bridgeTerm !== undefined ? patch.bridgeTerm.trim() : existing.bridgeTerm,
          existing.languageTrack === 'de'
            ? patch.deArticle !== undefined
              ? patch.deArticle
              : existing.deArticle
            : null,
          existing.languageTrack === 'de'
            ? patch.dePlural !== undefined
              ? patch.dePlural.trim()
              : existing.dePlural
            : '',
          existing.languageTrack === 'de'
            ? patch.deVerbForms !== undefined
              ? patch.deVerbForms.trim()
              : existing.deVerbForms
            : '',
          existing.languageTrack === 'en'
            ? patch.enIpa !== undefined
              ? patch.enIpa.trim()
              : existing.enIpa
            : '',
          existing.languageTrack === 'en'
            ? patch.enPos !== undefined
              ? patch.enPos.trim()
              : existing.enPos
            : '',
          nowIso,
          entryId,
        ]
      );

      if (patch.tags !== undefined) {
        await this.db.run(`DELETE FROM entry_tags WHERE entry_id = ?`, [entryId]);
        const uniqueTags = Array.from(new Set(patch.tags.map((t) => t.trim()).filter(Boolean)));
        for (const tag of uniqueTags) {
          await this.db.run(`INSERT OR IGNORE INTO entry_tags (entry_id, tag) VALUES (?, ?)`, [
            entryId,
            tag,
          ]);
        }
      }
    });

    const updated = await this.getEntryById(entryId);
    if (!updated) {
      throw new Error('Failed to load updated entry');
    }
    return updated;
  }

  async deleteEntry(entryId: string): Promise<void> {
    await this.db.run(`DELETE FROM entries WHERE id = ?`, [entryId]);
  }

  async importEntries(
    track: LanguageTrack,
    deckId: string,
    format: ImportFormat,
    rawText: string
  ): Promise<ImportReport> {
    const deck = await this.db.getFirst<DeckRow>(
      `SELECT * FROM decks WHERE id = ? AND language_track = ?`,
      [deckId, track]
    );
    if (!deck) {
      throw new Error('目标牌组不存在或不属于当前语言空间');
    }

    const parsed = parseImportPayload(format, rawText, track);
    if (parsed.validEntries.length === 0) {
      return {
        importedCount: 0,
        skippedCount: parsed.skippedCount,
        errors: parsed.errors,
      };
    }

    const nowIso = this.clock.now().toISOString();
    let importedCount = 0;

    await this.db.withTransaction(async () => {
      for (let i = 0; i < parsed.validEntries.length; i += 1) {
        const item = parsed.validEntries[i];
        const id = `imp-${track}-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`;
        await this.db.run(
          `INSERT INTO entries (
            id, language_track, deck_id, term, meaning, example_sentence, example_translation,
            notes, bridge_term, de_article, de_plural, de_verb_forms, en_ipa, en_pos,
            fsrs_state, due_at, stability, difficulty, elapsed_days, scheduled_days, reps, lapses,
            last_review_at, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'New', ?, 0, 0, 0, 0, 0, 0, NULL, ?, ?)`,
          [
            id,
            track,
            deckId,
            item.term,
            item.meaning,
            item.exampleSentence ?? '',
            item.exampleTranslation ?? '',
            item.notes ?? '',
            item.bridgeTerm ?? '',
            track === 'de' ? (item.deArticle ?? null) : null,
            track === 'de' ? (item.dePlural ?? '') : '',
            track === 'de' ? (item.deVerbForms ?? '') : '',
            track === 'en' ? (item.enIpa ?? '') : '',
            track === 'en' ? (item.enPos ?? '') : '',
            nowIso,
            nowIso,
            nowIso,
          ]
        );

        const uniqueTags = Array.from(new Set((item.tags ?? []).map((t) => t.trim()).filter(Boolean)));
        for (const tag of uniqueTags) {
          await this.db.run(`INSERT OR IGNORE INTO entry_tags (entry_id, tag) VALUES (?, ?)`, [
            id,
            tag,
          ]);
        }
        importedCount += 1;
      }
    });

    return {
      importedCount,
      skippedCount: parsed.skippedCount,
      errors: parsed.errors,
    };
  }

  async exportBackupJson(): Promise<string> {
    const [deSettings, enSettings, aiConfig, deDecks, enDecks, deEntries, enEntries] =
      await Promise.all([
        this.getSettings('de'),
        this.getSettings('en'),
        this.getAiConfig(),
        this.listDecks('de'),
        this.listDecks('en'),
        this.listEntries('de'),
        this.listEntries('en'),
      ]);

    const snapshot: BackupSnapshot = {
      schemaVersion: 1,
      exportedAt: this.clock.now().toISOString(),
      settings: {
        tracks: [deSettings, enSettings],
        ai: {
          provider: aiConfig.provider,
          baseUrl: aiConfig.baseUrl,
          model: aiConfig.model,
        },
      },
      decks: [...deDecks, ...enDecks],
      entries: [...deEntries, ...enEntries],
    };

    return JSON.stringify(snapshot, null, 2);
  }

  async restoreBackupJson(rawJson: string): Promise<RestoreBackupReport> {
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawJson.trim());
    } catch {
      throw new Error('备份文件不是有效的 JSON 格式，已取消恢复（现有数据未受影响）。');
    }

    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('备份文件结构无效，已取消恢复。');
    }

    const snap = parsed as Partial<BackupSnapshot>;
    if (snap.schemaVersion !== 1 || !Array.isArray(snap.decks) || !Array.isArray(snap.entries)) {
      throw new Error('备份文件版本不支持或缺少 decks / entries 字段，已取消恢复。');
    }

    const deckIdSet = new Set<string>();
    for (const d of snap.decks) {
      if (
        !d ||
        typeof d.id !== 'string' ||
        !d.id.trim() ||
        (d.languageTrack !== 'en' && d.languageTrack !== 'de') ||
        typeof d.name !== 'string' ||
        !d.name.trim()
      ) {
        throw new Error('备份文件包含非法牌组记录，已取消恢复。');
      }
      deckIdSet.add(d.id);
    }

    for (const e of snap.entries) {
      if (
        !e ||
        typeof e.id !== 'string' ||
        !e.id.trim() ||
        (e.languageTrack !== 'en' && e.languageTrack !== 'de') ||
        typeof e.deckId !== 'string' ||
        !deckIdSet.has(e.deckId) ||
        typeof e.term !== 'string' ||
        !e.term.trim() ||
        typeof e.meaning !== 'string' ||
        !e.meaning.trim() ||
        !e.reviewState ||
        typeof e.reviewState.dueAt !== 'string'
      ) {
        throw new Error('备份文件包含非法词条或缺失复习状态，已取消恢复。');
      }
    }

    const nowIso = this.clock.now().toISOString();

    await this.db.withTransaction(async () => {
      await this.db.run(`DELETE FROM entry_tags`);
      await this.db.run(`DELETE FROM review_logs`);
      await this.db.run(`DELETE FROM entries`);
      await this.db.run(`DELETE FROM decks`);

      for (const d of snap.decks!) {
        await this.db.run(
          `INSERT INTO decks (id, language_track, name, is_starter, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [
            d.id,
            d.languageTrack,
            d.name,
            d.isStarter ? 1 : 0,
            d.createdAt || nowIso,
            d.updatedAt || nowIso,
          ]
        );
      }

      for (const e of snap.entries!) {
        const rs = e.reviewState;
        await this.db.run(
          `INSERT INTO entries (
            id, language_track, deck_id, term, meaning, example_sentence, example_translation,
            notes, bridge_term, de_article, de_plural, de_verb_forms, en_ipa, en_pos,
            fsrs_state, due_at, stability, difficulty, elapsed_days, scheduled_days, reps, lapses,
            last_review_at, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            e.id,
            e.languageTrack,
            e.deckId,
            e.term,
            e.meaning,
            e.exampleSentence ?? '',
            e.exampleTranslation ?? '',
            e.notes ?? '',
            e.bridgeTerm ?? '',
            e.languageTrack === 'de' ? (e.deArticle ?? null) : null,
            e.languageTrack === 'de' ? (e.dePlural ?? '') : '',
            e.languageTrack === 'de' ? (e.deVerbForms ?? '') : '',
            e.languageTrack === 'en' ? (e.enIpa ?? '') : '',
            e.languageTrack === 'en' ? (e.enPos ?? '') : '',
            rs.state || 'New',
            rs.dueAt,
            Number(rs.stability) || 0,
            Number(rs.difficulty) || 0,
            Number(rs.elapsedDays) || 0,
            Number(rs.scheduledDays) || 0,
            Number(rs.reps) || 0,
            Number(rs.lapses) || 0,
            rs.lastReviewAt ?? null,
            e.createdAt || nowIso,
            e.updatedAt || nowIso,
          ]
        );

        const uniqueTags = Array.from(
          new Set((e.tags ?? []).map((t) => String(t).trim()).filter(Boolean))
        );
        for (const tag of uniqueTags) {
          await this.db.run(`INSERT OR IGNORE INTO entry_tags (entry_id, tag) VALUES (?, ?)`, [
            e.id,
            tag,
          ]);
        }
      }

      if (snap.settings?.tracks && Array.isArray(snap.settings.tracks)) {
        for (const ts of snap.settings.tracks) {
          if (ts.languageTrack === 'en' || ts.languageTrack === 'de') {
            const limit = Math.max(0, Math.floor(Number(ts.dailyNewLimit) || 20));
            await this.db.run(
              `INSERT INTO track_settings (language_track, daily_new_limit, auto_play_tts)
               VALUES (?, ?, ?)
               ON CONFLICT(language_track) DO UPDATE SET
                 daily_new_limit = excluded.daily_new_limit,
                 auto_play_tts = excluded.auto_play_tts`,
              [ts.languageTrack, limit, ts.autoPlayTts ? 1 : 0]
            );
          }
        }
      }

      if (snap.settings?.ai) {
        const ai = snap.settings.ai;
        if (ai.provider === 'gemini' || ai.provider === 'openai-compatible') {
          await this.db.run(
            `INSERT INTO meta (key, value) VALUES ('ai_provider', ?)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
            [ai.provider]
          );
        }
        if (typeof ai.baseUrl === 'string' && ai.baseUrl.trim()) {
          await this.db.run(
            `INSERT INTO meta (key, value) VALUES ('ai_base_url', ?)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
            [ai.baseUrl.trim()]
          );
        }
        if (typeof ai.model === 'string' && ai.model.trim()) {
          await this.db.run(
            `INSERT INTO meta (key, value) VALUES ('ai_model', ?)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
            [ai.model.trim()]
          );
        }
      }

      await this.db.run(
        `INSERT INTO meta (key, value) VALUES ('starter_seeded', '1')
         ON CONFLICT(key) DO UPDATE SET value = '1'`
      );
    });

    return {
      restoredDecks: snap.decks.length,
      restoredEntries: snap.entries.length,
    };
  }

  async getStudyStats(track: LanguageTrack): Promise<StudyStats> {
    const now = this.clock.now();
    const todayKey = toLocalDayKey(now);

    const dayDate = (offsetDays: number): Date => {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - offsetDays);
      return d;
    };

    const start30Key = toLocalDayKey(dayDate(29));

    const [dayCountRows, allActiveDayRows, masteredRow] = await Promise.all([
      this.db.getAll<{ local_day: string; count: number }>(
        `SELECT local_day, COUNT(*) AS count
         FROM review_logs
         WHERE language_track = ? AND local_day >= ?
         GROUP BY local_day`,
        [track, start30Key]
      ),
      this.db.getAll<{ local_day: string }>(
        `SELECT DISTINCT local_day
         FROM review_logs
         WHERE language_track = ?
         ORDER BY local_day DESC`,
        [track]
      ),
      this.db.getFirst<{ count: number }>(
        `SELECT COUNT(*) AS count
         FROM entries
         WHERE language_track = ? AND fsrs_state = 'Review' AND scheduled_days >= 21`,
        [track]
      ),
    ]);

    const countsByDay = new Map(dayCountRows.map((r) => [r.local_day, r.count]));
    const activeDaySet = new Set(allActiveDayRows.map((r) => r.local_day));

    const reviewedToday = countsByDay.get(todayKey) ?? 0;

    // Streak: consecutive days with >= 1 review ending today (or yesterday if today has 0 so far)
    let streakDays = 0;
    const startOffset = activeDaySet.has(todayKey) ? 0 : 1;
    for (let offset = startOffset; offset < 3650; offset += 1) {
      const key = toLocalDayKey(dayDate(offset));
      if (activeDaySet.has(key)) {
        streakDays += 1;
      } else {
        break;
      }
    }

    const last7Days: DailyBarBucket[] = [];
    for (let offset = 6; offset >= 0; offset -= 1) {
      const d = dayDate(offset);
      const key = toLocalDayKey(d);
      const label =
        offset === 0 ? '今' : `${d.getMonth() + 1}/${d.getDate()}`;
      last7Days.push({
        dayKey: key,
        label,
        count: countsByDay.get(key) ?? 0,
      });
    }

    const toLevel = (count: number): 0 | 1 | 2 | 3 | 4 => {
      if (count <= 0) return 0;
      if (count <= 5) return 1;
      if (count <= 15) return 2;
      if (count <= 30) return 3;
      return 4;
    };

    const last30Days: HeatmapDayBucket[] = [];
    for (let offset = 29; offset >= 0; offset -= 1) {
      const d = dayDate(offset);
      const key = toLocalDayKey(d);
      const count = countsByDay.get(key) ?? 0;
      last30Days.push({
        dayKey: key,
        count,
        level: toLevel(count),
      });
    }

    return {
      languageTrack: track,
      reviewedToday,
      streakDays,
      masteredCount: masteredRow?.count ?? 0,
      last7Days,
      last30Days,
    };
  }

  private async hydrateEntries(track: LanguageTrack, entryRows: EntryRow[]): Promise<Entry[]> {
    if (entryRows.length === 0) {
      return [];
    }

    const tagRows = await this.db.getAll<{ entry_id: string; tag: string }>(
      `SELECT et.entry_id, et.tag
       FROM entry_tags et
       INNER JOIN entries e ON e.id = et.entry_id
       WHERE e.language_track = ?`,
      [track]
    );

    const tagsByEntry = new Map<string, string[]>();
    for (const row of tagRows) {
      const list = tagsByEntry.get(row.entry_id);
      if (list) {
        list.push(row.tag);
      } else {
        tagsByEntry.set(row.entry_id, [row.tag]);
      }
    }

    return entryRows.map((row) => mapEntryRow(row, tagsByEntry.get(row.id) ?? []));
  }
}
