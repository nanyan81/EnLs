import { DatabasePort } from '../domain/ports';

export const SCHEMA_SQL = `
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS meta (
  key TEXT PRIMARY KEY NOT NULL,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS decks (
  id TEXT PRIMARY KEY NOT NULL,
  language_track TEXT NOT NULL CHECK (language_track IN ('en', 'de')),
  name TEXT NOT NULL,
  is_starter INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS entries (
  id TEXT PRIMARY KEY NOT NULL,
  language_track TEXT NOT NULL CHECK (language_track IN ('en', 'de')),
  deck_id TEXT NOT NULL,
  term TEXT NOT NULL,
  meaning TEXT NOT NULL,
  example_sentence TEXT NOT NULL DEFAULT '',
  example_translation TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  bridge_term TEXT NOT NULL DEFAULT '',
  de_article TEXT CHECK (de_article IN ('der', 'die', 'das') OR de_article IS NULL),
  de_plural TEXT NOT NULL DEFAULT '',
  de_verb_forms TEXT NOT NULL DEFAULT '',
  en_ipa TEXT NOT NULL DEFAULT '',
  en_pos TEXT NOT NULL DEFAULT '',
  fsrs_state TEXT NOT NULL DEFAULT 'New' CHECK (fsrs_state IN ('New', 'Learning', 'Review', 'Relearning')),
  due_at TEXT NOT NULL,
  stability REAL NOT NULL DEFAULT 0,
  difficulty REAL NOT NULL DEFAULT 0,
  elapsed_days INTEGER NOT NULL DEFAULT 0,
  scheduled_days INTEGER NOT NULL DEFAULT 0,
  reps INTEGER NOT NULL DEFAULT 0,
  lapses INTEGER NOT NULL DEFAULT 0,
  last_review_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (deck_id) REFERENCES decks(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS entry_tags (
  entry_id TEXT NOT NULL,
  tag TEXT NOT NULL,
  PRIMARY KEY (entry_id, tag),
  FOREIGN KEY (entry_id) REFERENCES entries(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS review_logs (
  id TEXT PRIMARY KEY NOT NULL,
  entry_id TEXT NOT NULL,
  study_plan_id TEXT,
  language_track TEXT NOT NULL CHECK (language_track IN ('en', 'de')),
  rating INTEGER NOT NULL CHECK (rating IN (1, 2, 3, 4)),
  was_new INTEGER NOT NULL DEFAULT 0,
  reviewed_at TEXT NOT NULL,
  local_day TEXT NOT NULL,
  FOREIGN KEY (entry_id) REFERENCES entries(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS study_plans (
  id TEXT PRIMARY KEY NOT NULL,
  language_track TEXT NOT NULL CHECK (language_track IN ('en', 'de')),
  name TEXT NOT NULL,
  daily_new_limit INTEGER NOT NULL DEFAULT 20,
  is_active INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS study_plan_decks (
  study_plan_id TEXT NOT NULL,
  deck_id TEXT NOT NULL,
  PRIMARY KEY (study_plan_id, deck_id),
  FOREIGN KEY (study_plan_id) REFERENCES study_plans(id) ON DELETE CASCADE,
  FOREIGN KEY (deck_id) REFERENCES decks(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS plan_entry_states (
  study_plan_id TEXT NOT NULL,
  entry_id TEXT NOT NULL,
  fsrs_state TEXT NOT NULL DEFAULT 'New' CHECK (fsrs_state IN ('New', 'Learning', 'Review', 'Relearning')),
  due_at TEXT NOT NULL,
  stability REAL NOT NULL DEFAULT 0,
  difficulty REAL NOT NULL DEFAULT 0,
  elapsed_days INTEGER NOT NULL DEFAULT 0,
  scheduled_days INTEGER NOT NULL DEFAULT 0,
  reps INTEGER NOT NULL DEFAULT 0,
  lapses INTEGER NOT NULL DEFAULT 0,
  last_review_at TEXT,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (study_plan_id, entry_id),
  FOREIGN KEY (study_plan_id) REFERENCES study_plans(id) ON DELETE CASCADE,
  FOREIGN KEY (entry_id) REFERENCES entries(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS track_settings (
  language_track TEXT PRIMARY KEY NOT NULL CHECK (language_track IN ('en', 'de')),
  daily_new_limit INTEGER NOT NULL DEFAULT 20,
  auto_play_tts INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_decks_track ON decks(language_track);
CREATE INDEX IF NOT EXISTS idx_entries_track_deck ON entries(language_track, deck_id);
CREATE INDEX IF NOT EXISTS idx_entries_track_state_due ON entries(language_track, fsrs_state, due_at);
CREATE INDEX IF NOT EXISTS idx_entry_tags_tag ON entry_tags(tag);
CREATE INDEX IF NOT EXISTS idx_review_logs_track_day ON review_logs(language_track, local_day, was_new);
CREATE INDEX IF NOT EXISTS idx_study_plans_track ON study_plans(language_track, is_active);
CREATE INDEX IF NOT EXISTS idx_plan_entry_states_plan_state_due ON plan_entry_states(study_plan_id, fsrs_state, due_at);
CREATE INDEX IF NOT EXISTS idx_review_logs_plan_day ON review_logs(study_plan_id, local_day, was_new);
`;

export async function applySchema(db: DatabasePort): Promise<void> {
  await db.exec(SCHEMA_SQL);
}
