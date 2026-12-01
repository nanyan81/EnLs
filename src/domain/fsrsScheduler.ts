import { Card, fsrs, Grade, Rating, State } from 'ts-fsrs';
import { FsrsState, ReviewRating, ReviewState } from './types';

const scheduler = fsrs();

const STATE_TO_FSRS: Record<FsrsState, State> = {
  New: State.New,
  Learning: State.Learning,
  Review: State.Review,
  Relearning: State.Relearning,
};

const FSRS_TO_STATE: Record<State, FsrsState> = {
  [State.New]: 'New',
  [State.Learning]: 'Learning',
  [State.Review]: 'Review',
  [State.Relearning]: 'Relearning',
};

const RATING_TO_GRADE: Record<ReviewRating, Grade> = {
  1: Rating.Again,
  2: Rating.Hard,
  3: Rating.Good,
  4: Rating.Easy,
};

export interface RatingPreview {
  rating: ReviewRating;
  label: string;
  intervalText: string;
  nextState: ReviewState;
}

export function formatIntervalChinese(now: Date, due: Date): string {
  const diffMs = Math.max(0, due.getTime() - now.getTime());
  const minutes = Math.round(diffMs / 60000);
  if (minutes < 1) {
    return '<1 分钟';
  }
  if (minutes < 60) {
    return `${minutes} 分钟`;
  }
  const hours = Math.round(minutes / 60);
  if (hours < 24) {
    return `${hours} 小时`;
  }
  const days = Math.round(hours / 24);
  if (days < 30) {
    return `${days} 天`;
  }
  const months = Math.round(days / 30);
  if (months < 12) {
    return `${months} 个月`;
  }
  const years = (days / 365).toFixed(1).replace(/\.0$/, '');
  return `${years} 年`;
}

function toFsrsCard(reviewState: ReviewState): Card {
  return {
    due: new Date(reviewState.dueAt),
    stability: reviewState.stability,
    difficulty: reviewState.difficulty,
    scheduled_days: reviewState.scheduledDays,
    reps: reviewState.reps,
    lapses: reviewState.lapses,
    learning_steps: reviewState.elapsedDays, // stores FSRS v6 learning_steps
    state: STATE_TO_FSRS[reviewState.state],
    last_review: reviewState.lastReviewAt ? new Date(reviewState.lastReviewAt) : undefined,
  };
}

function fromFsrsCard(card: Card): ReviewState {
  return {
    state: FSRS_TO_STATE[card.state],
    dueAt: card.due.toISOString(),
    stability: card.stability,
    difficulty: card.difficulty,
    elapsedDays: card.learning_steps,
    scheduledDays: card.scheduled_days,
    reps: card.reps,
    lapses: card.lapses,
    lastReviewAt: card.last_review ? card.last_review.toISOString() : null,
  };
}

const RATING_LABELS: Record<ReviewRating, string> = {
  1: '重来',
  2: '困难',
  3: '良好',
  4: '简单',
};

export function previewRatings(reviewState: ReviewState, now: Date): RatingPreview[] {
  const card = toFsrsCard(reviewState);
  const outcomes = scheduler.repeat(card, now);
  return ([1, 2, 3, 4] as const).map((rating) => {
    const grade = RATING_TO_GRADE[rating];
    const nextCard = outcomes[grade].card;
    return {
      rating,
      label: RATING_LABELS[rating],
      intervalText: formatIntervalChinese(now, nextCard.due),
      nextState: fromFsrsCard(nextCard),
    };
  });
}

export function applyReviewRating(
  reviewState: ReviewState,
  rating: ReviewRating,
  now: Date
): ReviewState {
  const card = toFsrsCard(reviewState);
  const grade = RATING_TO_GRADE[rating];
  const next = scheduler.next(card, now, grade);
  return fromFsrsCard(next.card);
}
