import { EnlsService } from '../enlsService';
import { ClockPort } from '../ports';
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
});
