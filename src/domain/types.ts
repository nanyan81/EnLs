export type LanguageTrack = 'en' | 'de';

export type DeArticle = 'der' | 'die' | 'das';

export type FsrsState = 'New' | 'Learning' | 'Review' | 'Relearning';

export type ReviewRating = 1 | 2 | 3 | 4;

export type PracticeMode = 'quick-flip' | 'spelling';

export interface ReviewState {
  state: FsrsState;
  dueAt: string; // ISO-8601 UTC timestamp
  stability: number;
  difficulty: number;
  elapsedDays: number;
  scheduledDays: number;
  reps: number;
  lapses: number;
  lastReviewAt: string | null;
}

export interface Deck {
  id: string;
  languageTrack: LanguageTrack;
  name: string;
  isStarter: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Entry {
  id: string;
  languageTrack: LanguageTrack;
  deckId: string;
  term: string;
  meaning: string;
  exampleSentence: string;
  exampleTranslation: string;
  notes: string;
  bridgeTerm: string;
  tags: string[];
  deArticle: DeArticle | null;
  dePlural: string;
  deVerbForms: string;
  enIpa: string;
  enPos: string;
  reviewState: ReviewState;
  createdAt: string;
  updatedAt: string;
}

export interface DeckSummary {
  deck: Deck;
  totalEntries: number;
  dueCount: number;
  newCount: number;
}

export interface StudyPlan {
  id: string;
  languageTrack: LanguageTrack;
  name: string;
  deckIds: string[];
  dailyNewLimit: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface StudyPlanSummary {
  plan: StudyPlan;
  totalEntries: number;
  studiedEntries: number;
  dueCount: number;
  newCount: number;
  newRemainingToday: number;
}

export interface StudyPlanDraftInput {
  name: string;
  deckIds: string[];
  dailyNewLimit?: number;
}

export interface PlanEntryStateSnapshot {
  studyPlanId: string;
  entryId: string;
  reviewState: ReviewState;
  updatedAt: string;
}

export interface TrackDashboardSummary {
  languageTrack: LanguageTrack;
  dueCount: number;
  newRemainingToday: number;
  totalNewEntries: number;
  dailyNewLimit: number;
  totalEntries: number;
  decks: DeckSummary[];
  activePlan: StudyPlanSummary | null;
  plans: StudyPlanSummary[];
}

export interface TrackSettings {
  languageTrack: LanguageTrack;
  dailyNewLimit: number;
  autoPlayTts: boolean;
}

export interface ReviewQueue {
  languageTrack: LanguageTrack;
  deckId: string | null;
  studyPlanId?: string | null;
  dueCount: number;
  newCount: number;
  entries: Entry[];
}

export interface SubmitReviewResult {
  updatedEntry: Entry;
  previousReviewState: ReviewState;
  reviewLogId: string;
  studyPlanId?: string;
  shouldRequeueInSession: boolean;
}

export interface EntryDraftInput {
  languageTrack: LanguageTrack;
  deckId: string;
  term: string;
  meaning: string;
  exampleSentence?: string;
  exampleTranslation?: string;
  notes?: string;
  bridgeTerm?: string;
  tags?: string[];
  deArticle?: DeArticle | null;
  dePlural?: string;
  deVerbForms?: string;
  enIpa?: string;
  enPos?: string;
}

export type EntryUpdateInput = Partial<Omit<EntryDraftInput, 'languageTrack'>>;

export type ImportFormat = 'csv' | 'json';

export interface ImportReport {
  importedCount: number;
  skippedCount: number;
  duplicateCount?: number;
  errors: string[];
}

export interface ImportProgress {
  processed: number;
  total: number;
  importedCount: number;
  skippedCount: number;
}

export type AiProviderType = 'gemini' | 'openai-compatible';

export interface AiConfig {
  provider: AiProviderType;
  baseUrl: string;
  model: string;
  apiKey: string;
}

export interface AiAutocompleteResult {
  meaning: string;
  exampleSentence: string;
  exampleTranslation: string;
  notes: string;
  bridgeTerm: string;
  tags: string[];
  deArticle: DeArticle | null;
  dePlural: string;
  deVerbForms: string;
  enIpa: string;
  enPos: string;
}

export interface BackupSnapshot {
  schemaVersion: number;
  exportedAt: string;
  settings: {
    tracks: TrackSettings[];
    ai: {
      provider: AiProviderType;
      baseUrl: string;
      model: string;
    };
  };
  decks: Deck[];
  entries: Entry[];
  studyPlans?: StudyPlan[];
  planEntryStates?: PlanEntryStateSnapshot[];
}

export interface DailyBarBucket {
  dayKey: string;
  label: string;
  count: number;
}

export interface HeatmapDayBucket {
  dayKey: string;
  count: number;
  level: 0 | 1 | 2 | 3 | 4;
}

export interface StudyStats {
  languageTrack: LanguageTrack;
  reviewedToday: number;
  streakDays: number;
  masteredCount: number;
  last7Days: DailyBarBucket[];
  last30Days: HeatmapDayBucket[];
}

export type VoiceSourceMode = 'system' | 'custom-tts' | 'audio-pack';

export interface SystemVoiceOption {
  identifier: string;
  name: string;
  language: string;
}

export interface VoiceProfile {
  languageTrack: LanguageTrack;
  mode: VoiceSourceMode;
  systemVoiceId: string;
  speechRate: number;
  customBaseUrl: string;
  customModel: string;
  customVoice: string;
  customApiKey: string;
  audioPackBaseUrl: string;
}

export interface AudioCacheStats {
  fileCount: number;
  totalBytes: number;
}

export interface RestoreBackupReport {
  restoredDecks: number;
  restoredEntries: number;
}
