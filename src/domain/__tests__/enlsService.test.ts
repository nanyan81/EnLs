import { EnlsService } from '../enlsService';
import { ClockPort, TtsPort } from '../ports';
import { NodeSqliteAdapter } from '../../test-utils/nodeSqliteAdapter';

function createMutableClock(iso: string): ClockPort & { advanceHours: (hours: number) => void } {
  let current = new Date(iso);
  return {
    now: () => current,
    advanceHours: (hours: number) => {
      current = new Date(current.getTime() + hours * 3600 * 1000);
    },
  };
}

describe('EnlsService (Tickets 1 & 2: initialization, queue, FSRS scheduling)', () => {
  let db: NodeSqliteAdapter;
  let clock: ReturnType<typeof createMutableClock>;
  let service: EnlsService;

  beforeEach(() => {
    db = new NodeSqliteAdapter(':memory:');
    clock = createMutableClock('2026-12-01T08:00:00.000Z');
    service = new EnlsService(db, clock);
  });

  afterEach(() => {
    db.close();
  });

  it('seeds ~40 German A1 and ~40 English starter entries on first initialization', async () => {
    await service.initialize();

    const deSummary = await service.getDashboardSummary('de');
    const enSummary = await service.getDashboardSummary('en');

    expect(deSummary.decks).toHaveLength(1);
    expect(deSummary.decks[0].deck.name).toBe('德语 A1 核心示例');
    expect(deSummary.totalEntries).toBe(40);
    expect(deSummary.newRemainingToday).toBe(20);
    expect(deSummary.dueCount).toBe(0);

    expect(enSummary.decks).toHaveLength(1);
    expect(enSummary.decks[0].deck.name).toBe('英语高频核心示例');
    expect(enSummary.totalEntries).toBe(40);
    expect(enSummary.newRemainingToday).toBe(20);
    expect(enSummary.dueCount).toBe(0);

    const deEntries = await service.listEntries('de');
    const articles = new Set(deEntries.map((e) => e.deArticle).filter(Boolean));
    expect(articles).toEqual(new Set(['der', 'die', 'das']));
    expect(deEntries.some((e) => e.deVerbForms.length > 0)).toBe(true);

    const enEntries = await service.listEntries('en');
    expect(enEntries.every((e) => e.enIpa.length > 0 && e.enPos.length > 0)).toBe(true);
    expect(enEntries.every((e) => e.reviewState.state === 'New')).toBe(true);
  });

  it('is idempotent and does not re-seed starter entries if user deletes them', async () => {
    await service.initialize();
    await db.run('DELETE FROM entries WHERE language_track = ?', ['de']);

    const secondService = new EnlsService(db, clock);
    await secondService.initialize();

    const deSummary = await secondService.getDashboardSummary('de');
    expect(deSummary.totalEntries).toBe(0);

    const enSummary = await secondService.getDashboardSummary('en');
    expect(enSummary.totalEntries).toBe(40);
  });

  it('keeps Language Tracks strictly isolated and supports filtering', async () => {
    await service.initialize();

    const deVerbs = await service.listEntries('de', { tag: '动词' });
    expect(deVerbs.length).toBeGreaterThan(0);
    expect(deVerbs.every((e) => e.languageTrack === 'de')).toBe(true);

    const apfelSearch = await service.listEntries('de', { search: '苹果' });
    expect(apfelSearch.map((e) => e.term)).toEqual(['Apfel']);

    const crossTrackSearch = await service.listEntries('en', { search: 'Apfel' });
    expect(crossTrackSearch).toHaveLength(0);
  });

  it('builds ReviewQueue respecting daily new limit, advances FSRS state, and resurfaces due entries across days', async () => {
    await service.initialize();

    const initialQueue = await service.buildReviewQueue('de');
    expect(initialQueue.dueCount).toBe(0);
    expect(initialQueue.newCount).toBe(20);
    expect(initialQueue.entries).toHaveLength(20);

    const first = initialQueue.entries[0];
    const previews = service.getRatingPreviews(first);
    expect(previews.map((p) => p.rating)).toEqual([1, 2, 3, 4]);

    // Rate "Again" -> should requeue in session and consume 1 new slot
    const againResult = await service.submitReview(first.id, 1);
    expect(againResult.shouldRequeueInSession).toBe(true);
    expect(againResult.updatedEntry.reviewState.state).not.toBe('New');

    // Rate second entry "Easy" -> scheduled into future days, not requeued
    const second = initialQueue.entries[1];
    const easyResult = await service.submitReview(second.id, 4);
    expect(easyResult.shouldRequeueInSession).toBe(false);
    expect(new Date(easyResult.updatedEntry.reviewState.dueAt).getTime()).toBeGreaterThan(
      clock.now().getTime()
    );

    const summaryAfterTwo = await service.getDashboardSummary('de');
    expect(summaryAfterTwo.newRemainingToday).toBe(18);

    // Advance clock by 14 days: both reviewed entries become due, and daily new quota resets to 20
    clock.advanceHours(14 * 24);
    const nextDayQueue = await service.buildReviewQueue('de');
    expect(nextDayQueue.dueCount).toBeGreaterThanOrEqual(2);
    expect(nextDayQueue.newCount).toBe(20);
    expect(nextDayQueue.entries.slice(0, nextDayQueue.dueCount).map((e) => e.id)).toEqual(
      expect.arrayContaining([first.id, second.id])
    );
  });

  it('updates daily new limit per Language Track and speaks via TtsPort with graceful fallback', async () => {
    const speakMock = jest.fn(async () => ({ ok: true }));
    const tts: TtsPort = { speak: speakMock, stop: async () => {} };
    const ttsService = new EnlsService(db, clock, tts);
    await ttsService.initialize();

    await ttsService.updateSettings('de', { dailyNewLimit: 5, autoPlayTts: true });
    const deSummary = await ttsService.getDashboardSummary('de');
    const enSummary = await ttsService.getDashboardSummary('en');
    expect(deSummary.dailyNewLimit).toBe(5);
    expect(deSummary.newRemainingToday).toBe(5);
    expect(enSummary.dailyNewLimit).toBe(20);

    const queue = await ttsService.buildReviewQueue('de');
    expect(queue.newCount).toBe(5);

    const deNoun = queue.entries[0];
    await ttsService.speakEntryTerm(deNoun);
    expect(speakMock).toHaveBeenCalledWith(`${deNoun.deArticle} ${deNoun.term}`, 'de', {
      voiceId: undefined,
      rate: 1,
    });

    speakMock.mockResolvedValueOnce({ ok: false, message: '缺少德语语音包' } as never);
    const failRes = await ttsService.speakEntryTerm(deNoun);
    expect(failRes.ok).toBe(false);
    expect(failRes.message).toBe('缺少德语语音包');
  });

  it('supports Deck and Entry CRUD and makes newly created entries schedulable', async () => {
    await service.initialize();

    const customDeck = await service.createDeck('de', '日常随手记');
    const renamedDeck = await service.renameDeck(customDeck.id, '日常德语笔记');
    expect(renamedDeck.name).toBe('日常德语笔记');

    const created = await service.createEntry({
      languageTrack: 'de',
      deckId: customDeck.id,
      term: 'Fenster',
      meaning: '窗户',
      deArticle: 'das',
      dePlural: 'die Fenster',
      tags: ['家居', 'A1'],
    });
    expect(created.reviewState.state).toBe('New');
    expect(created.tags).toEqual(expect.arrayContaining(['家居', 'A1']));

    const queue = await service.buildReviewQueue('de', customDeck.id);
    expect(queue.entries.map((e) => e.id)).toEqual([created.id]);

    const updated = await service.updateEntry(created.id, {
      meaning: '窗户；窗口',
      tags: ['建筑'],
    });
    expect(updated.meaning).toBe('窗户；窗口');
    expect(updated.tags).toEqual(['建筑']);

    await service.deleteEntry(created.id);
    expect(await service.getEntryById(created.id)).toBeNull();

    await service.deleteDeck(customDeck.id);
    const decks = await service.listDecks('de');
    expect(decks.some((d) => d.id === customDeck.id)).toBe(false);
  });

  it('imports UTF-8 CSV and JSON batches leniently, skipping malformed rows without aborting', async () => {
    await service.initialize();
    const deck = await service.createDeck('de', '导入测试');

    const csvPayload = [
      '\uFEFFterm,meaning,deArticle,dePlural,tags,exampleSentence',
      'Krankenhaus,医院,das,die Krankenhäuser,"地点,医疗","Das Krankenhaus ist groß."',
      ',缺少词头,der,,,',
      'Bahn,火车;轨道,,,,',
    ].join('\n');

    const csvReport = await service.importEntries('de', deck.id, 'csv', csvPayload);
    expect(csvReport.importedCount).toBe(2);
    expect(csvReport.skippedCount).toBe(1);
    expect(csvReport.errors).toHaveLength(1);

    const jsonPayload = JSON.stringify([
      { term: 'Zeitung', meaning: '报纸', deArticle: 'die', tags: ['日常', 'A1'] },
      { term: 'missingMeaning' },
    ]);
    const jsonReport = await service.importEntries('de', deck.id, 'json', jsonPayload);
    expect(jsonReport.importedCount).toBe(1);
    expect(jsonReport.skippedCount).toBe(1);

    const imported = await service.listEntries('de', { deckId: deck.id });
    expect(imported).toHaveLength(3);
    expect(imported.every((e) => e.reviewState.state === 'New')).toBe(true);

    const queue = await service.buildReviewQueue('de', deck.id);
    expect(queue.entries).toHaveLength(3);
  });

  it('exports a complete JSON backup across both tracks while excluding API keys', async () => {
    await service.initialize();
    await service.updateAiConfig({
      provider: 'gemini',
      baseUrl: 'https://api.openai.com/v1',
      model: 'gemini-2.5-flash',
      apiKey: 'super-secret-api-key-12345',
    });

    const entries = await service.listEntries('de');
    await service.submitReview(entries[0].id, 3);

    const json = await service.exportBackupJson();
    expect(json).not.toContain('super-secret-api-key-12345');

    const snapshot = JSON.parse(json) as {
      schemaVersion: number;
      decks: Array<{ languageTrack: string }>;
      entries: Array<{ id: string; reviewState: { reps: number } }>;
      settings: { ai: Record<string, unknown> };
    };
    expect(snapshot.schemaVersion).toBe(1);
    expect(snapshot.decks).toHaveLength(2);
    expect(snapshot.entries).toHaveLength(80);
    expect(snapshot.settings.ai.apiKey).toBeUndefined();

    const reviewed = snapshot.entries.find((e) => e.id === entries[0].id);
    expect(reviewed?.reviewState.reps).toBe(1);
  });

  it('atomically rolls back FSRS ReviewState and review_logs on undoReview', async () => {
    await service.initialize();
    const queueBefore = await service.buildReviewQueue('de');
    const target = queueBefore.entries[0];

    const res = await service.submitReview(target.id, 3);
    expect((await service.getDashboardSummary('de')).newRemainingToday).toBe(19);
    expect(res.updatedEntry.reviewState.reps).toBe(1);

    const restored = await service.undoReview(
      target.id,
      res.previousReviewState,
      res.reviewLogId
    );
    expect(restored.reviewState.state).toBe('New');
    expect(restored.reviewState.reps).toBe(0);
    expect((await service.getDashboardSummary('de')).newRemainingToday).toBe(20);
  });

  it('computes per-LanguageTrack study stats including streak, 7-day bars, and 30-day heatmap', async () => {
    await service.initialize();
    const deEntries = await service.listEntries('de');

    // Day 1: review 2 German entries
    await service.submitReview(deEntries[0].id, 3);
    await service.submitReview(deEntries[1].id, 4);

    // Day 2: advance 24h, review 1 German entry
    clock.advanceHours(24);
    await service.submitReview(deEntries[2].id, 3);

    const deStats = await service.getStudyStats('de');
    expect(deStats.reviewedToday).toBe(1);
    expect(deStats.streakDays).toBe(2);
    expect(deStats.last7Days).toHaveLength(7);
    expect(deStats.last7Days[6].count).toBe(1);
    expect(deStats.last7Days[5].count).toBe(2);
    expect(deStats.last30Days).toHaveLength(30);
    expect(deStats.last30Days[29].level).toBe(1);

    // English track remains completely isolated at 0
    const enStats = await service.getStudyStats('en');
    expect(enStats.reviewedToday).toBe(0);
    expect(enStats.streakDays).toBe(0);
  });

  it('restores a full JSON backup atomically while preserving SecureStore keys and rejecting malformed files', async () => {
    await service.initialize();
    await service.updateSettings('de', { dailyNewLimit: 15, autoPlayTts: true });
    await service.updateAiConfig({
      provider: 'gemini',
      baseUrl: 'https://api.openai.com/v1',
      model: 'gemini-2.5-flash',
      apiKey: 'keep-my-local-key',
    });

    const customDeck = await service.createDeck('de', '旅行德语');
    const customEntry = await service.createEntry({
      languageTrack: 'de',
      deckId: customDeck.id,
      term: 'Flughafen',
      meaning: '机场',
      deArticle: 'der',
      tags: ['出行'],
    });
    await service.submitReview(customEntry.id, 4);

    const exportedJson = await service.exportBackupJson();

    // Corrupt local data: delete custom deck and reset settings
    await service.deleteDeck(customDeck.id);
    await service.updateSettings('de', { dailyNewLimit: 5, autoPlayTts: false });

    // Malformed backup must be rejected without touching existing data
    await expect(service.restoreBackupJson('{broken json')).rejects.toThrow('不是有效的 JSON');
    await expect(service.restoreBackupJson(JSON.stringify({ schemaVersion: 99 }))).rejects.toThrow(
      '版本不支持'
    );
    expect((await service.getSettings('de')).dailyNewLimit).toBe(5);

    // Valid backup restores deck, entry, tags, FSRS reps, and track settings
    const report = await service.restoreBackupJson(exportedJson);
    expect(report.restoredDecks).toBe(3);
    expect(report.restoredEntries).toBe(81);

    const restoredEntry = await service.getEntryById(customEntry.id);
    expect(restoredEntry?.term).toBe('Flughafen');
    expect(restoredEntry?.tags).toEqual(['出行']);
    expect(restoredEntry?.reviewState.reps).toBe(1);
    expect((await service.getSettings('de')).dailyNewLimit).toBe(15);
    expect((await service.getAiConfig()).apiKey).toBe('keep-my-local-key');
  });
});
