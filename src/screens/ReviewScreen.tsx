import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { GermanCharBar } from '../components/GermanCharBar';
import { EnlsService } from '../domain/enlsService';
import { evaluateSpelling, SpellingEvaluation } from '../domain/spelling';
import { DeArticle, Entry, LanguageTrack, PracticeMode, ReviewRating, ReviewState } from '../domain/types';
import { COLORS, getArticleColor } from '../theme/colors';
import { EntryEditorScreen } from './EntryEditorScreen';

interface UndoRecord {
  entryId: string;
  previousReviewState: ReviewState;
  reviewLogId: string;
  wasRequeued: boolean;
  queueSnapshot: Entry[];
}

export interface ReviewScreenProps {
  service: EnlsService;
  languageTrack: LanguageTrack;
  deckId?: string;
  onFinish: () => void;
}

const ARTICLES: DeArticle[] = ['der', 'die', 'das'];

const RATING_COLORS: Record<ReviewRating, string> = {
  1: COLORS.danger,
  2: COLORS.warning,
  3: COLORS.primary,
  4: COLORS.success,
};

export function ReviewScreen({
  service,
  languageTrack,
  deckId,
  onFinish,
}: ReviewScreenProps) {
  const [queue, setQueue] = useState<Entry[]>([]);
  const [loading, setLoading] = useState(true);
  const [practiceMode, setPracticeMode] = useState<PracticeMode>('quick-flip');
  const [revealed, setRevealed] = useState(false);
  const [selectedArticle, setSelectedArticle] = useState<DeArticle | null>(null);
  const [spellingInput, setSpellingInput] = useState('');
  const [spellingResult, setSpellingResult] = useState<SpellingEvaluation | null>(null);
  const [autoPlayTts, setAutoPlayTts] = useState(false);
  const [ttsWarning, setTtsWarning] = useState<string | null>(null);
  const [aiExplanation, setAiExplanation] = useState<string | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [completedCount, setCompletedCount] = useState(0);
  const [undoStack, setUndoStack] = useState<UndoRecord[]>([]);
  const [editingEntry, setEditingEntry] = useState<Entry | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const loadQueue = useCallback(async () => {
    setLoading(true);
    try {
      await service.initialize();
      const [result, settings] = await Promise.all([
        service.buildReviewQueue(languageTrack, deckId),
        service.getSettings(languageTrack),
      ]);
      setQueue(result.entries);
      setAutoPlayTts(settings.autoPlayTts);
      setRevealed(false);
      setSelectedArticle(null);
      setTtsWarning(null);
      setCompletedCount(0);
    } finally {
      setLoading(false);
    }
  }, [service, languageTrack, deckId]);

  useEffect(() => {
    void loadQueue();
  }, [loadQueue]);

  const currentEntry = queue[0] ?? null;
  const isGermanNoun = Boolean(
    currentEntry && currentEntry.languageTrack === 'de' && currentEntry.deArticle !== null
  );

  const previews = useMemo(() => {
    if (!currentEntry || !revealed) {
      return [];
    }
    return service.getRatingPreviews(currentEntry);
  }, [currentEntry, revealed, service]);

  const handleSpeakTerm = useCallback(
    async (slow = false) => {
      if (!currentEntry) return;
      const res = await service.speakEntryTerm(currentEntry, { slow });
      setTtsWarning(res.ok ? null : (res.message ?? '语音朗读不可用'));
    },
    [currentEntry, service]
  );

  const handleSpeakExample = useCallback(async () => {
    if (!currentEntry?.exampleSentence) return;
    const res = await service.speakText(currentEntry.exampleSentence, currentEntry.languageTrack);
    setTtsWarning(res.ok ? null : (res.message ?? '语音朗读不可用'));
  }, [currentEntry, service]);

  const handleAiExplain = useCallback(async () => {
    if (!currentEntry || aiLoading) return;
    setAiLoading(true);
    setAiError(null);
    try {
      const text = await service.aiExplainEntry(currentEntry);
      setAiExplanation(text);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'AI 讲解失败');
    } finally {
      setAiLoading(false);
    }
  }, [currentEntry, aiLoading, service]);

  useEffect(() => {
    if (revealed && autoPlayTts && currentEntry) {
      void handleSpeakTerm();
    }
  }, [revealed, autoPlayTts, currentEntry, handleSpeakTerm]);

  const handleSelectArticle = (article: DeArticle) => {
    if (revealed || !currentEntry) {
      return;
    }
    setSelectedArticle(article);
    setRevealed(true);
  };

  const handleFlip = () => {
    if (!revealed && !isGermanNoun && practiceMode === 'quick-flip') {
      setRevealed(true);
    }
  };

  const handleTogglePracticeMode = () => {
    setPracticeMode((prev) => (prev === 'quick-flip' ? 'spelling' : 'quick-flip'));
    if (!revealed) {
      setSpellingInput('');
      setSpellingResult(null);
      setSelectedArticle(null);
    }
  };

  const handleSubmitSpelling = () => {
    if (revealed || !currentEntry) {
      return;
    }
    const evaluation = evaluateSpelling(spellingInput, currentEntry.term);
    setSpellingResult(evaluation);
    setRevealed(true);
  };

  const handleInsertGermanChar = (char: string) => {
    setSpellingInput((prev) => prev + char);
  };

  const handleRate = async (rating: ReviewRating) => {
    if (!currentEntry || submitting) {
      return;
    }
    setSubmitting(true);
    try {
      const queueSnapshot = queue;
      const {
        updatedEntry,
        previousReviewState,
        reviewLogId,
        shouldRequeueInSession,
      } = await service.submitReview(currentEntry.id, rating);

      setUndoStack((prev) => [
        ...prev,
        {
          entryId: currentEntry.id,
          previousReviewState,
          reviewLogId,
          wasRequeued: shouldRequeueInSession,
          queueSnapshot,
        },
      ]);

      setQueue((prev) => {
        const rest = prev.slice(1);
        if (!shouldRequeueInSession) {
          return rest;
        }
        const insertIndex = Math.min(3, rest.length);
        return [...rest.slice(0, insertIndex), updatedEntry, ...rest.slice(insertIndex)];
      });
      if (!shouldRequeueInSession) {
        setCompletedCount((c) => c + 1);
      }
      setRevealed(false);
      setSelectedArticle(null);
      setSpellingInput('');
      setSpellingResult(null);
      setTtsWarning(null);
      setAiExplanation(null);
      setAiError(null);
    } finally {
      setSubmitting(false);
    }
  };

  const handleUndo = async () => {
    if (undoStack.length === 0 || submitting) {
      return;
    }
    const last = undoStack[undoStack.length - 1];
    setSubmitting(true);
    try {
      const restored = await service.undoReview(
        last.entryId,
        last.previousReviewState,
        last.reviewLogId
      );
      setUndoStack((prev) => prev.slice(0, -1));
      setQueue([restored, ...last.queueSnapshot.slice(1)]);
      if (!last.wasRequeued) {
        setCompletedCount((c) => Math.max(0, c - 1));
      }
      setRevealed(false);
      setSelectedArticle(null);
      setSpellingInput('');
      setSpellingResult(null);
      setTtsWarning(null);
      setAiExplanation(null);
      setAiError(null);
    } finally {
      setSubmitting(false);
    }
  };

  if (editingEntry) {
    return (
      <EntryEditorScreen
        service={service}
        languageTrack={languageTrack}
        initialEntry={editingEntry}
        onSaved={(saved) => {
          setQueue((prev) => prev.map((item) => (item.id === saved.id ? saved : item)));
          setEditingEntry(null);
        }}
        onDeleted={() => {
          const deletedId = editingEntry.id;
          setQueue((prev) => prev.filter((item) => item.id !== deletedId));
          setEditingEntry(null);
          setRevealed(false);
          setSelectedArticle(null);
          setSpellingInput('');
          setSpellingResult(null);
          setAiExplanation(null);
          setAiError(null);
        }}
        onCancel={() => setEditingEntry(null)}
      />
    );
  }

  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={COLORS.primary} />
        <Text style={styles.mutedText}>正在准备复习队列...</Text>
      </View>
    );
  }

  if (!currentEntry) {
    return (
      <View style={styles.container}>
        <View style={styles.topBar}>
          <Pressable testID="review-back-button" onPress={onFinish}>
            <Text style={styles.backText}>← 返回首页</Text>
          </Pressable>
          {undoStack.length > 0 ? (
            <Pressable
              testID="review-undo-button"
              style={styles.modeToggleBtn}
              onPress={() => void handleUndo()}
            >
              <Text style={styles.modeToggleText}>撤回上一条</Text>
            </Pressable>
          ) : null}
        </View>
        <View style={styles.centered}>
          <Text testID="review-complete-title" style={styles.completeTitle}>
            {completedCount > 0 ? '本轮复习已完成！' : '当前没有待复习词条'}
          </Text>
          <Text style={styles.mutedText}>
            {completedCount > 0
              ? `本次共完成 ${completedCount} 个词条的间隔重复调度。`
              : '今日待复习与新词配额已全部完成。'}
          </Text>
          <Pressable
            testID="review-done-home-button"
            style={styles.primaryButton}
            onPress={onFinish}
          >
            <Text style={styles.primaryButtonText}>回到学习首页</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  const articleIsCorrect =
    isGermanNoun && selectedArticle !== null && selectedArticle === currentEntry.deArticle;
  const articleColor = getArticleColor(currentEntry.deArticle);

  return (
    <View style={styles.container}>
      <View style={styles.topBar}>
        <Pressable testID="review-back-button" onPress={onFinish}>
          <Text style={styles.backText}>← 返回</Text>
        </Pressable>
        <Text testID="review-queue-counter" style={styles.counterText}>
          剩余 {queue.length} · 已完成 {completedCount}
        </Text>
        <View style={styles.topRightActions}>
          <Pressable
            testID="review-undo-button"
            disabled={undoStack.length === 0 || submitting}
            style={[
              styles.modeToggleBtn,
              undoStack.length === 0 && styles.modeToggleBtnDisabled,
            ]}
            onPress={() => void handleUndo()}
          >
            <Text
              style={[
                styles.modeToggleText,
                undoStack.length === 0 && styles.modeToggleTextDisabled,
              ]}
            >
              撤回
            </Text>
          </Pressable>
          <Pressable
            testID="practice-mode-toggle"
            style={styles.modeToggleBtn}
            onPress={handleTogglePracticeMode}
          >
            <Text style={styles.modeToggleText}>
              {practiceMode === 'quick-flip' ? '切换拼写' : '切换速刷'}
            </Text>
          </Pressable>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent}>
        <Pressable
          testID="review-card-surface"
          style={styles.card}
          onPress={handleFlip}
          disabled={revealed || isGermanNoun || practiceMode === 'spelling'}
        >
          <View style={styles.cardFront}>
            {practiceMode === 'spelling' && !revealed ? (
              <View style={styles.spellingFront}>
                <Text testID="spelling-prompt-meaning" style={styles.spellingPrompt}>
                  {currentEntry.meaning}
                </Text>
                <Text style={styles.hintText}>
                  {currentEntry.deArticle
                    ? `请拼写德语名词（${currentEntry.deArticle}）`
                    : currentEntry.enPos
                      ? `请拼写英语词条（${currentEntry.enPos}）`
                      : '请拼写对应词条'}
                </Text>
                <TextInput
                  testID="spelling-input"
                  style={styles.spellingInput}
                  value={spellingInput}
                  onChangeText={setSpellingInput}
                  placeholder="在此输入拼写..."
                  autoCapitalize="none"
                  autoCorrect={false}
                  onSubmitEditing={handleSubmitSpelling}
                />
                {languageTrack === 'de' && (
                  <GermanCharBar onInsert={handleInsertGermanChar} />
                )}
              </View>
            ) : (
              <>
                {revealed && currentEntry.deArticle ? (
                  <Text
                    testID="revealed-term-with-article"
                    style={[styles.termText, { color: articleColor }]}
                  >
                    {currentEntry.deArticle} {currentEntry.term}
                  </Text>
                ) : (
                  <Text testID="card-front-term" style={styles.termText}>
                    {currentEntry.term}
                  </Text>
                )}

                {!revealed && isGermanNoun && (
                  <Text testID="german-noun-hint" style={styles.hintText}>
                    请选择名词冠词（der / die / das）
                  </Text>
                )}

                {!revealed && !isGermanNoun && (
                  <Text testID="quick-flip-hint" style={styles.hintText}>
                    点击卡片显示释义与例句
                  </Text>
                )}
              </>
            )}

            <View style={styles.ttsButtonRow}>
              <Pressable
                testID="tts-speak-term-button"
                style={({ pressed }) => [styles.ttsChip, pressed && styles.pressed]}
                onPress={() => void handleSpeakTerm(false)}
              >
                <Text style={styles.ttsChipText}>🔊 朗读词条</Text>
              </Pressable>
              <Pressable
                testID="tts-speak-slow-button"
                style={({ pressed }) => [styles.ttsChip, pressed && styles.pressed]}
                onPress={() => void handleSpeakTerm(true)}
              >
                <Text style={styles.ttsChipText}>🐢 0.75x 慢速</Text>
              </Pressable>
            </View>

            {ttsWarning ? (
              <Text testID="tts-warning-banner" style={styles.ttsWarningText}>
                {ttsWarning}
              </Text>
            ) : null}
          </View>

          {revealed && (
            <View testID="card-back" style={styles.cardBack}>
              {spellingResult && (
                <View
                  testID="spelling-feedback-banner"
                  style={[
                    styles.feedbackBanner,
                    spellingResult.isCorrect ? styles.feedbackCorrect : styles.feedbackWrong,
                  ]}
                >
                  <Text
                    style={[
                      styles.feedbackText,
                      { color: spellingResult.isCorrect ? COLORS.success : COLORS.danger },
                    ]}
                  >
                    {spellingResult.isCorrect
                      ? '拼写正确！'
                      : spellingResult.caseOnlyMismatch
                        ? `字母正确，注意大小写：${spellingResult.expectedTerm}`
                        : `拼写有误，标准答案：${spellingResult.expectedTerm}`}
                  </Text>
                </View>
              )}

              {practiceMode === 'quick-flip' && isGermanNoun && selectedArticle && (
                <View
                  testID="article-feedback-banner"
                  style={[
                    styles.feedbackBanner,
                    articleIsCorrect ? styles.feedbackCorrect : styles.feedbackWrong,
                  ]}
                >
                  <Text
                    style={[
                      styles.feedbackText,
                      { color: articleIsCorrect ? COLORS.success : COLORS.danger },
                    ]}
                  >
                    {articleIsCorrect
                      ? `冠词正确：${currentEntry.deArticle}`
                      : `你选了 ${selectedArticle}，正确冠词为 ${currentEntry.deArticle}`}
                  </Text>
                </View>
              )}

              <Text testID="card-meaning" style={styles.meaningText}>
                {currentEntry.meaning}
              </Text>

              {(currentEntry.enIpa || currentEntry.enPos) && (
                <Text style={styles.metaText}>
                  {[currentEntry.enPos, currentEntry.enIpa].filter(Boolean).join(' · ')}
                </Text>
              )}

              {currentEntry.dePlural ? (
                <Text style={styles.metaText}>复数：{currentEntry.dePlural}</Text>
              ) : null}

              {currentEntry.deVerbForms ? (
                <Text style={styles.metaText}>三态：{currentEntry.deVerbForms}</Text>
              ) : null}

              {currentEntry.exampleSentence ? (
                <View style={styles.exampleBox}>
                  <View style={styles.exampleHeader}>
                    <Text style={[styles.exampleSentence, { flex: 1 }]}>
                      {currentEntry.exampleSentence}
                    </Text>
                    <Pressable
                      testID="tts-speak-example-button"
                      onPress={() => void handleSpeakExample()}
                    >
                      <Text style={styles.ttsExampleText}>🔊</Text>
                    </Pressable>
                  </View>
                  {currentEntry.exampleTranslation ? (
                    <Text style={styles.exampleTranslation}>
                      {currentEntry.exampleTranslation}
                    </Text>
                  ) : null}
                </View>
              ) : null}

              {currentEntry.bridgeTerm ? (
                <Text style={styles.bridgeText}>英德对照：{currentEntry.bridgeTerm}</Text>
              ) : null}

              {currentEntry.notes ? (
                <Text style={styles.notesText}>笔记：{currentEntry.notes}</Text>
              ) : null}

              <View style={styles.aiSection}>
                <View style={styles.backActionRow}>
                  <Pressable
                    testID="review-ai-explain-button"
                    disabled={aiLoading}
                    style={({ pressed }) => [styles.aiExplainBtn, pressed && styles.pressed]}
                    onPress={() => void handleAiExplain()}
                  >
                    <Text style={styles.aiExplainBtnText}>
                      {aiLoading ? 'AI 思考中...' : '✨ AI 讲一下'}
                    </Text>
                  </Pressable>
                  <Pressable
                    testID="review-edit-entry-button"
                    style={({ pressed }) => [styles.editInlineBtn, pressed && styles.pressed]}
                    onPress={() => setEditingEntry(currentEntry)}
                  >
                    <Text style={styles.editInlineBtnText}>✏️ 编辑词条</Text>
                  </Pressable>
                </View>
                {aiExplanation ? (
                  <Text testID="review-ai-explanation" style={styles.aiExplanationText}>
                    {aiExplanation}
                  </Text>
                ) : null}
                {aiError ? (
                  <Text testID="review-ai-error" style={styles.aiErrorText}>
                    {aiError}
                  </Text>
                ) : null}
              </View>
            </View>
          )}
        </Pressable>
      </ScrollView>

      <View style={styles.bottomDock}>
        {!revealed && practiceMode === 'spelling' && (
          <Pressable
            testID="submit-spelling-button"
            style={({ pressed }) => [styles.revealButton, pressed && styles.pressed]}
            onPress={handleSubmitSpelling}
          >
            <Text style={styles.revealButtonText}>提交拼写</Text>
          </Pressable>
        )}

        {!revealed && practiceMode === 'quick-flip' && isGermanNoun && (
          <View testID="article-choice-row" style={styles.articleRow}>
            {ARTICLES.map((article) => {
              const color = getArticleColor(article);
              return (
                <Pressable
                  key={article}
                  testID={`article-btn-${article}`}
                  style={({ pressed }) => [
                    styles.articleButton,
                    { backgroundColor: color },
                    pressed && styles.pressed,
                  ]}
                  onPress={() => handleSelectArticle(article)}
                >
                  <Text style={styles.articleButtonText}>{article}</Text>
                </Pressable>
              );
            })}
          </View>
        )}

        {!revealed && practiceMode === 'quick-flip' && !isGermanNoun && (
          <Pressable
            testID="reveal-answer-button"
            style={({ pressed }) => [styles.revealButton, pressed && styles.pressed]}
            onPress={handleFlip}
          >
            <Text style={styles.revealButtonText}>显示答案</Text>
          </Pressable>
        )}

        {revealed && (
          <View testID="rating-buttons-row" style={styles.ratingRow}>
            {previews.map((item) => (
              <Pressable
                key={item.rating}
                testID={`rating-btn-${item.rating}`}
                disabled={submitting}
                style={({ pressed }) => [
                  styles.ratingButton,
                  { borderColor: RATING_COLORS[item.rating] },
                  pressed && styles.pressed,
                ]}
                onPress={() => void handleRate(item.rating)}
              >
                <Text style={[styles.ratingLabel, { color: RATING_COLORS[item.rating] }]}>
                  {item.label}
                </Text>
                <Text style={styles.ratingInterval}>{item.intervalText}</Text>
              </Pressable>
            ))}
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
    backgroundColor: COLORS.surface,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  backText: {
    fontSize: 15,
    fontWeight: '600',
    color: COLORS.primary,
  },
  counterText: {
    fontSize: 13,
    color: COLORS.textSecondary,
    fontWeight: '500',
  },
  modeToggleBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: COLORS.surfaceMuted,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  topRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  modeToggleBtnDisabled: {
    opacity: 0.45,
  },
  modeToggleText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.primary,
  },
  modeToggleTextDisabled: {
    color: COLORS.textSecondary,
  },
  backActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  editInlineBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
    backgroundColor: COLORS.surfaceMuted,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  editInlineBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  spellingFront: {
    width: '100%',
    alignItems: 'center',
  },
  spellingPrompt: {
    fontSize: 24,
    fontWeight: '700',
    color: COLORS.textPrimary,
    textAlign: 'center',
  },
  spellingInput: {
    width: '100%',
    marginTop: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 18,
    color: COLORS.textPrimary,
    backgroundColor: COLORS.background,
    textAlign: 'center',
  },
  scrollContent: {
    padding: 16,
    flexGrow: 1,
  },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: 16,
    padding: 20,
    borderWidth: 1,
    borderColor: COLORS.border,
    minHeight: 260,
    justifyContent: 'center',
  },
  cardFront: {
    alignItems: 'center',
    paddingVertical: 16,
  },
  termText: {
    fontSize: 32,
    fontWeight: '700',
    color: COLORS.textPrimary,
    textAlign: 'center',
  },
  hintText: {
    fontSize: 13,
    color: COLORS.textSecondary,
    marginTop: 12,
  },
  cardBack: {
    marginTop: 18,
    paddingTop: 18,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  feedbackBanner: {
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 8,
    marginBottom: 12,
  },
  feedbackCorrect: {
    backgroundColor: '#DCFCE7',
  },
  feedbackWrong: {
    backgroundColor: '#FEE2E2',
  },
  feedbackText: {
    fontSize: 14,
    fontWeight: '600',
    textAlign: 'center',
  },
  meaningText: {
    fontSize: 22,
    fontWeight: '700',
    color: COLORS.textPrimary,
    marginBottom: 8,
  },
  metaText: {
    fontSize: 14,
    color: COLORS.textSecondary,
    marginBottom: 4,
  },
  exampleBox: {
    backgroundColor: COLORS.surfaceMuted,
    borderRadius: 10,
    padding: 12,
    marginTop: 10,
  },
  exampleHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  ttsExampleText: {
    fontSize: 16,
    paddingHorizontal: 4,
  },
  ttsButtonRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 14,
  },
  ttsChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: COLORS.surfaceMuted,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  ttsChipText: {
    fontSize: 13,
    color: COLORS.primary,
    fontWeight: '600',
  },
  ttsWarningText: {
    marginTop: 8,
    fontSize: 12,
    color: COLORS.warning,
    textAlign: 'center',
  },
  exampleSentence: {
    fontSize: 15,
    color: COLORS.textPrimary,
    fontWeight: '500',
  },
  exampleTranslation: {
    fontSize: 13,
    color: COLORS.textSecondary,
    marginTop: 4,
  },
  bridgeText: {
    fontSize: 13,
    color: COLORS.primary,
    marginTop: 10,
    fontWeight: '500',
  },
  notesText: {
    fontSize: 13,
    color: COLORS.textSecondary,
    marginTop: 6,
  },
  aiSection: {
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  aiExplainBtn: {
    alignSelf: 'flex-start',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: COLORS.primary,
  },
  aiExplainBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.primary,
  },
  aiExplanationText: {
    marginTop: 10,
    fontSize: 14,
    lineHeight: 20,
    color: COLORS.textPrimary,
    backgroundColor: COLORS.background,
    padding: 10,
    borderRadius: 8,
  },
  aiErrorText: {
    marginTop: 8,
    fontSize: 12,
    color: COLORS.warning,
  },
  bottomDock: {
    padding: 16,
    backgroundColor: COLORS.surface,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  articleRow: {
    flexDirection: 'row',
    gap: 10,
  },
  articleButton: {
    flex: 1,
    paddingVertical: 16,
    borderRadius: 12,
    alignItems: 'center',
  },
  articleButtonText: {
    color: COLORS.primaryText,
    fontSize: 18,
    fontWeight: '700',
  },
  revealButton: {
    backgroundColor: COLORS.primary,
    paddingVertical: 15,
    borderRadius: 12,
    alignItems: 'center',
  },
  revealButtonText: {
    color: COLORS.primaryText,
    fontSize: 16,
    fontWeight: '700',
  },
  ratingRow: {
    flexDirection: 'row',
    gap: 8,
  },
  ratingButton: {
    flex: 1,
    borderWidth: 1.5,
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: 'center',
    backgroundColor: COLORS.surface,
  },
  ratingLabel: {
    fontSize: 14,
    fontWeight: '700',
  },
  ratingInterval: {
    fontSize: 11,
    color: COLORS.textSecondary,
    marginTop: 3,
  },
  centered: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  completeTitle: {
    fontSize: 22,
    fontWeight: '700',
    color: COLORS.textPrimary,
    marginBottom: 8,
  },
  mutedText: {
    fontSize: 14,
    color: COLORS.textSecondary,
    textAlign: 'center',
    marginBottom: 20,
  },
  primaryButton: {
    backgroundColor: COLORS.primary,
    borderRadius: 10,
    paddingHorizontal: 24,
    paddingVertical: 12,
  },
  primaryButtonText: {
    color: COLORS.primaryText,
    fontSize: 15,
    fontWeight: '600',
  },
  pressed: {
    opacity: 0.8,
  },
});
