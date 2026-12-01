import React, { useEffect, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { GermanCharBar } from '../components/GermanCharBar';
import { EnlsService } from '../domain/enlsService';
import { DeArticle, Deck, Entry, LanguageTrack } from '../domain/types';
import { COLORS, getArticleColor } from '../theme/colors';

export interface EntryEditorScreenProps {
  service: EnlsService;
  languageTrack: LanguageTrack;
  initialEntry?: Entry;
  defaultDeckId?: string;
  onSaved: (entry: Entry) => void;
  onDeleted?: () => void;
  onCancel: () => void;
}

const ARTICLE_OPTIONS: { label: string; value: DeArticle | null }[] = [
  { label: '非名词/无', value: null },
  { label: 'der', value: 'der' },
  { label: 'die', value: 'die' },
  { label: 'das', value: 'das' },
];

export function EntryEditorScreen({
  service,
  languageTrack,
  initialEntry,
  defaultDeckId,
  onSaved,
  onDeleted,
  onCancel,
}: EntryEditorScreenProps) {
  const isEditing = Boolean(initialEntry);
  const [decks, setDecks] = useState<Deck[]>([]);
  const [deckId, setDeckId] = useState<string>(initialEntry?.deckId ?? defaultDeckId ?? '');
  const [term, setTerm] = useState(initialEntry?.term ?? '');
  const [meaning, setMeaning] = useState(initialEntry?.meaning ?? '');
  const [deArticle, setDeArticle] = useState<DeArticle | null>(initialEntry?.deArticle ?? null);
  const [dePlural, setDePlural] = useState(initialEntry?.dePlural ?? '');
  const [deVerbForms, setDeVerbForms] = useState(initialEntry?.deVerbForms ?? '');
  const [enPos, setEnPos] = useState(initialEntry?.enPos ?? '');
  const [enIpa, setEnIpa] = useState(initialEntry?.enIpa ?? '');
  const [exampleSentence, setExampleSentence] = useState(initialEntry?.exampleSentence ?? '');
  const [exampleTranslation, setExampleTranslation] = useState(
    initialEntry?.exampleTranslation ?? ''
  );
  const [bridgeTerm, setBridgeTerm] = useState(initialEntry?.bridgeTerm ?? '');
  const [notes, setNotes] = useState(initialEntry?.notes ?? '');
  const [tagsText, setTagsText] = useState(initialEntry?.tags.join(', ') ?? '');
  const [error, setError] = useState<string | null>(null);
  const [aiStatus, setAiStatus] = useState<string | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let mounted = true;
    void (async () => {
      await service.initialize();
      const loadedDecks = await service.listDecks(languageTrack);
      if (!mounted) return;
      setDecks(loadedDecks);
      if (!deckId && loadedDecks.length > 0) {
        setDeckId(loadedDecks[0].id);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [service, languageTrack, deckId]);

  const handleSave = async () => {
    if (!term.trim() || !meaning.trim()) {
      setError('请填写词头与中文释义');
      return;
    }
    if (!deckId) {
      setError('请先选择所属牌组');
      return;
    }

    setSaving(true);
    setError(null);
    const parsedTags = tagsText
      .split(/[,，;；]/)
      .map((t) => t.trim())
      .filter(Boolean);

    try {
      const saved = initialEntry
        ? await service.updateEntry(initialEntry.id, {
            deckId,
            term,
            meaning,
            deArticle,
            dePlural,
            deVerbForms,
            enPos,
            enIpa,
            exampleSentence,
            exampleTranslation,
            bridgeTerm,
            notes,
            tags: parsedTags,
          })
        : await service.createEntry({
            languageTrack,
            deckId,
            term,
            meaning,
            deArticle,
            dePlural,
            deVerbForms,
            enPos,
            enIpa,
            exampleSentence,
            exampleTranslation,
            bridgeTerm,
            notes,
            tags: parsedTags,
          });
      onSaved(saved);
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存失败');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!initialEntry || saving) return;
    setSaving(true);
    try {
      await service.deleteEntry(initialEntry.id);
      onDeleted?.();
    } finally {
      setSaving(false);
    }
  };

  const handleAiAutocomplete = async () => {
    if (aiLoading) return;
    setAiLoading(true);
    setError(null);
    setAiStatus(null);
    try {
      const res = await service.aiAutocompleteEntry(languageTrack, term);
      if (res.meaning) setMeaning(res.meaning);
      if (res.exampleSentence) setExampleSentence(res.exampleSentence);
      if (res.exampleTranslation) setExampleTranslation(res.exampleTranslation);
      if (res.notes) setNotes(res.notes);
      if (res.bridgeTerm) setBridgeTerm(res.bridgeTerm);
      if (res.tags.length > 0) setTagsText(res.tags.join(', '));
      if (languageTrack === 'de') {
        if (res.deArticle) setDeArticle(res.deArticle);
        if (res.dePlural) setDePlural(res.dePlural);
        if (res.deVerbForms) setDeVerbForms(res.deVerbForms);
      } else {
        if (res.enIpa) setEnIpa(res.enIpa);
        if (res.enPos) setEnPos(res.enPos);
      }
      setAiStatus('AI 已回填词条字段，请核对后点击右上角保存。');
    } catch (err) {
      setAiStatus(err instanceof Error ? err.message : 'AI 一键补全失败');
    } finally {
      setAiLoading(false);
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.topBar}>
        <Pressable testID="editor-cancel-button" onPress={onCancel}>
          <Text style={styles.cancelText}>取消</Text>
        </Pressable>
        <Text style={styles.title}>{isEditing ? '编辑词条' : '新增词条'}</Text>
        <Pressable
          testID="editor-save-button"
          disabled={saving}
          onPress={() => void handleSave()}
        >
          <Text style={styles.saveText}>{saving ? '保存中...' : '保存'}</Text>
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.formContent}>
        {error ? (
          <Text testID="editor-error-text" style={styles.errorText}>
            {error}
          </Text>
        ) : null}

        <Text style={styles.label}>所属牌组（Deck）</Text>
        <View style={styles.chipRow}>
          {decks.map((d) => {
            const active = d.id === deckId;
            return (
              <Pressable
                key={d.id}
                testID={`editor-deck-chip-${d.id}`}
                style={[styles.chip, active && styles.chipActive]}
                onPress={() => setDeckId(d.id)}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>{d.name}</Text>
              </Pressable>
            );
          })}
        </View>

        <View style={styles.termHeaderRow}>
          <Text style={styles.label}>词头 / 短语 *</Text>
          <Pressable
            testID="editor-ai-autocomplete-button"
            disabled={aiLoading}
            style={styles.aiButton}
            onPress={() => void handleAiAutocomplete()}
          >
            <Text style={styles.aiButtonText}>
              {aiLoading ? 'AI 补全中...' : '✨ AI 一键补全'}
            </Text>
          </Pressable>
        </View>
        {aiStatus ? (
          <Text testID="editor-ai-status-text" style={styles.aiStatusText}>
            {aiStatus}
          </Text>
        ) : null}
        <TextInput
          testID="editor-term-input"
          style={styles.input}
          value={term}
          onChangeText={setTerm}
          placeholder={languageTrack === 'de' ? '例如：Apfel 或 gehen' : '例如：accomplish'}
          autoCapitalize="none"
        />
        {languageTrack === 'de' && (
          <GermanCharBar onInsert={(ch) => setTerm((prev) => prev + ch)} />
        )}

        <Text style={styles.label}>中文释义 *</Text>
        <TextInput
          testID="editor-meaning-input"
          style={styles.input}
          value={meaning}
          onChangeText={setMeaning}
          placeholder="例如：苹果"
        />

        {languageTrack === 'de' ? (
          <>
            <Text style={styles.label}>德语冠词</Text>
            <View style={styles.chipRow}>
              {ARTICLE_OPTIONS.map((opt) => {
                const selected = deArticle === opt.value;
                const color = opt.value ? getArticleColor(opt.value) : COLORS.textPrimary;
                return (
                  <Pressable
                    key={opt.label}
                    testID={`editor-article-${opt.value ?? 'none'}`}
                    style={[
                      styles.chip,
                      selected && { backgroundColor: color, borderColor: color },
                    ]}
                    onPress={() => setDeArticle(opt.value)}
                  >
                    <Text style={[styles.chipText, selected && { color: COLORS.primaryText }]}>
                      {opt.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={styles.label}>名词复数（可选）</Text>
            <TextInput
              testID="editor-de-plural-input"
              style={styles.input}
              value={dePlural}
              onChangeText={setDePlural}
              placeholder="例如：die Äpfel"
            />

            <Text style={styles.label}>动词三态（可选）</Text>
            <TextInput
              testID="editor-de-verb-input"
              style={styles.input}
              value={deVerbForms}
              onChangeText={setDeVerbForms}
              placeholder="例如：gehen – ging – ist gegangen"
            />
          </>
        ) : (
          <>
            <Text style={styles.label}>词性（可选）</Text>
            <TextInput
              testID="editor-en-pos-input"
              style={styles.input}
              value={enPos}
              onChangeText={setEnPos}
              placeholder="例如：n. / v. / adj."
            />

            <Text style={styles.label}>IPA 音标（可选）</Text>
            <TextInput
              testID="editor-en-ipa-input"
              style={styles.input}
              value={enIpa}
              onChangeText={setEnIpa}
              placeholder="例如：/əˈkɑːmplɪʃ/"
            />
          </>
        )}

        <Text style={styles.label}>例句（可选）</Text>
        <TextInput
          testID="editor-example-input"
          style={styles.input}
          value={exampleSentence}
          onChangeText={setExampleSentence}
          placeholder="输入例句"
        />

        <Text style={styles.label}>例句中文译文（可选）</Text>
        <TextInput
          testID="editor-example-translation-input"
          style={styles.input}
          value={exampleTranslation}
          onChangeText={setExampleTranslation}
          placeholder="输入例句中文翻译"
        />

        <Text style={styles.label}>标签 Tag（逗号分隔，可选）</Text>
        <TextInput
          testID="editor-tags-input"
          style={styles.input}
          value={tagsText}
          onChangeText={setTagsText}
          placeholder="例如：名词, 食物, A1"
        />

        <Text style={styles.label}>英德对照助记（可选）</Text>
        <TextInput
          testID="editor-bridge-input"
          style={styles.input}
          value={bridgeTerm}
          onChangeText={setBridgeTerm}
          placeholder="例如：apple"
        />

        <Text style={styles.label}>学习笔记（可选）</Text>
        <TextInput
          testID="editor-notes-input"
          style={[styles.input, styles.multiline]}
          value={notes}
          onChangeText={setNotes}
          multiline
          placeholder="易混点、搭配或记忆法"
        />

        {isEditing && onDeleted ? (
          <Pressable
            testID="editor-delete-button"
            style={styles.deleteButton}
            onPress={() => void handleDelete()}
          >
            <Text style={styles.deleteButtonText}>删除此词条</Text>
          </Pressable>
        ) : null}
      </ScrollView>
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
  cancelText: {
    fontSize: 15,
    color: COLORS.textSecondary,
    fontWeight: '600',
  },
  title: {
    fontSize: 17,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  saveText: {
    fontSize: 15,
    color: COLORS.primary,
    fontWeight: '700',
  },
  formContent: {
    padding: 16,
    paddingBottom: 48,
  },
  errorText: {
    color: COLORS.danger,
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 12,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textSecondary,
    marginTop: 14,
    marginBottom: 6,
  },
  input: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    color: COLORS.textPrimary,
  },
  multiline: {
    minHeight: 72,
    textAlignVertical: 'top',
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 16,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  chipActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  chipText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  chipTextActive: {
    color: COLORS.primaryText,
  },
  deleteButton: {
    marginTop: 28,
    paddingVertical: 13,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.danger,
    alignItems: 'center',
  },
  deleteButtonText: {
    color: COLORS.danger,
    fontSize: 15,
    fontWeight: '700',
  },
  termHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 14,
    marginBottom: 6,
  },
  aiButton: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: COLORS.primary,
  },
  aiButtonText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.primary,
  },
  aiStatusText: {
    fontSize: 12,
    color: COLORS.primary,
    marginBottom: 8,
  },
});
