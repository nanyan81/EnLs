import { EnlsService } from '../enlsService';
import { ClockPort } from '../ports';
import { NodeSqliteAdapter } from '../../test-utils/nodeSqliteAdapter';

function createClock(iso: string): ClockPort {
  const current = new Date(iso);
  return { now: () => current };
}

describe('Issues #16, #17, #18, #19: Import progress/dedup, Deck deletion, Study Plans', () => {
  let db: NodeSqliteAdapter;
  let service: EnlsService;

  beforeEach(async () => {
    db = new NodeSqliteAdapter(':memory:');
    service = new EnlsService(db, createClock('2026-12-03T08:00:00.000Z'));
    await service.initialize();
  });

  afterEach(() => {
    db.close();
  });

  it('#16 & #17: emits batch progress and deduplicates by (term, meaning) within target Deck while preserving polysemy', async () => {
    const deckA = await service.createDeck('en', 'CET6');
    const deckB = await service.createDeck('en', 'Other');

    const payload = JSON.stringify([
      { term: 'address', meaning: '地址' },
      { term: 'address', meaning: '着手处理（问题）' },
      { term: 'Address ', meaning: '地址' }, // intra-file duplicate (case + whitespace)
      { term: 'sample', meaning: '样本' },
    ]);

    const progressUpdates: number[] = [];
    const firstReport = await service.importEntries('en', deckA.id, 'json', payload, {
      batchSize: 2,
      onProgress: (p) => progressUpdates.push(p.processed),
    });

    expect(progressUpdates).toEqual([2, 4]);
    expect(firstReport.importedCount).toBe(3);
    expect(firstReport.skippedCount).toBe(1);
    expect(firstReport.duplicateCount).toBe(1);

    // Re-importing same payload into deckA skips all 4
    const secondReport = await service.importEntries('en', deckA.id, 'json', payload);
    expect(secondReport.importedCount).toBe(0);
    expect(secondReport.skippedCount).toBe(4);
    expect(secondReport.duplicateCount).toBe(4);

    // Importing into deckB succeeds independently
    const crossDeckReport = await service.importEntries('en', deckB.id, 'json', payload);
    expect(crossDeckReport.importedCount).toBe(3);
  });

  it('#18: deletes any Deck (including starter) and does not re-seed on initialize', async () => {
    const decks = await service.listDecks('en');
    const starter = decks.find((d) => d.isStarter);
    expect(starter).toBeDefined();

    await service.deleteDeck(starter!.id);
    expect(await service.listDecks('en')).toHaveLength(0);

    const secondService = new EnlsService(db, createClock('2026-12-03T09:00:00.000Z'));
    await secondService.initialize();
    expect(await secondService.listDecks('en')).toHaveLength(0);
  });

  it('#19: isolates FSRS ReviewState per StudyPlan, preserves state on deck uncheck/recheck, and supports undo & backup', async () => {
    const deck = await service.createDeck('en', '六级词表');
    await service.importEntries(
      'en',
      deck.id,
      'json',
      JSON.stringify([
        { term: 'abandonment', meaning: '放弃' },
        { term: 'mitigate', meaning: '缓解' },
      ])
    );

    const planA = await service.createStudyPlan('en', {
      name: '一轮刷词',
      deckIds: [deck.id],
      dailyNewLimit: 10,
    });
    const planB = await service.createStudyPlan('en', {
      name: '考前二刷',
      deckIds: [deck.id],
      dailyNewLimit: 30,
    });

    await service.setActiveStudyPlan('en', planA.id);
    const queueA1 = await service.buildReviewQueue('en');
    expect(queueA1.studyPlanId).toBe(planA.id);
    expect(queueA1.entries).toHaveLength(2);

    const reviewed = await service.submitReview(queueA1.entries[0].id, 4, planA.id);
    expect(reviewed.updatedEntry.reviewState.state).not.toBe('New');

    // Plan B still sees both entries as New
    await service.setActiveStudyPlan('en', planB.id);
    const queueB = await service.buildReviewQueue('en');
    expect(queueB.studyPlanId).toBe(planB.id);
    expect(queueB.entries).toHaveLength(2);
    expect(queueB.entries.every((e) => e.reviewState.state === 'New')).toBe(true);

    // Unchecking deck in Plan A excludes entries, re-checking restores progress
    await service.updateStudyPlan(planA.id, { deckIds: [] });
    const emptyQueueA = await service.buildReviewQueue('en', { studyPlanId: planA.id });
    expect(emptyQueueA.entries).toHaveLength(0);

    await service.updateStudyPlan(planA.id, { deckIds: [deck.id] });
    const restoredQueueA = await service.buildReviewQueue('en', { studyPlanId: planA.id });
    expect(restoredQueueA.entries).toHaveLength(1); // 1 remaining New entry

    // Undo in Plan A restores it back to New
    await service.undoReview(
      reviewed.updatedEntry.id,
      reviewed.previousReviewState,
      reviewed.reviewLogId,
      planA.id
    );
    const afterUndoQueueA = await service.buildReviewQueue('en', { studyPlanId: planA.id });
    expect(afterUndoQueueA.entries).toHaveLength(2);

    // Backup & Restore preserves StudyPlans
    const backup = await service.exportBackupJson();
    const report = await service.restoreBackupJson(backup);
    expect(report.restoredDecks).toBeGreaterThan(0);
    const plansAfterRestore = await service.listStudyPlans('en');
    expect(plansAfterRestore.some((p) => p.name === '一轮刷词')).toBe(true);
    expect(plansAfterRestore.some((p) => p.name === '考前二刷')).toBe(true);
  });
});
