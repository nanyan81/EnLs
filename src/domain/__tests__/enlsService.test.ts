import { EnlsService } from '../enlsService';
import { ClockPort } from '../ports';
import { NodeSqliteAdapter } from '../../test-utils/nodeSqliteAdapter';

function createFixedClock(iso: string): ClockPort {
  let current = new Date(iso);
  return {
    now: () => current,
  };
}

describe('EnlsService (Ticket 1: initialization, starter packs, track isolation)', () => {
  let db: NodeSqliteAdapter;
  let service: EnlsService;

  beforeEach(() => {
    db = new NodeSqliteAdapter(':memory:');
    service = new EnlsService(db, createFixedClock('2026-12-01T08:00:00.000Z'));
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

    // Simulate a fresh service instance on the same database
    const secondService = new EnlsService(db, createFixedClock('2026-12-02T08:00:00.000Z'));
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

    // English search should never return German entries
    const crossTrackSearch = await service.listEntries('en', { search: 'Apfel' });
    expect(crossTrackSearch).toHaveLength(0);
  });
});
