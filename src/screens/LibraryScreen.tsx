import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { EnlsService } from '../domain/enlsService';
import { Deck, Entry, ImportProgress, ImportReport, LanguageTrack } from '../domain/types';
import { pickAndReadImportFile, PickedImportPayload } from '../storage/documentImport';
import { COLORS, getArticleColor } from '../theme/colors';

export interface LibraryScreenProps {
  service: EnlsService;
  languageTrack: LanguageTrack;
  onBack: () => void;
  onAddEntry: () => void;
  onEditEntry: (entry: Entry) => void;
  onPickImportFile?: () => Promise<PickedImportPayload | null>;
}

export function LibraryScreen({
  service,
  languageTrack,
  onBack,
  onAddEntry,
  onEditEntry,
  onPickImportFile = pickAndReadImportFile,
}: LibraryScreenProps) {
  const [decks, setDecks] = useState<Deck[]>([]);
  const [tags, setTags] = useState<string[]>([]);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [selectedDeckId, setSelectedDeckId] = useState<string | undefined>(undefined);
  const [selectedTag, setSelectedTag] = useState<string | undefined>(undefined);
  const [search, setSearch] = useState('');
  const [newDeckName, setNewDeckName] = useState('');
  const [showNewDeckRow, setShowNewDeckRow] = useState(false);
  const [importReport, setImportReport] = useState<ImportReport | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [importProgress, setImportProgress] = useState<ImportProgress | null>(null);

  const loadData = useCallback(async () => {
    await service.initialize();
    const [loadedDecks, loadedTags, loadedEntries] = await Promise.all([
      service.listDecks(languageTrack),
      service.listTags(languageTrack),
      service.listEntries(languageTrack, {
        deckId: selectedDeckId,
        tag: selectedTag,
        search,
      }),
    ]);
    setDecks(loadedDecks);
    setTags(loadedTags);
    setEntries(loadedEntries);
  }, [service, languageTrack, selectedDeckId, selectedTag, search]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleCreateDeck = async () => {
    const clean = newDeckName.trim();
    if (!clean) return;
    await service.createDeck(languageTrack, clean);
    setNewDeckName('');
    setShowNewDeckRow(false);
    await loadData();
  };

  const handleImport = async () => {
    if (importing) {
      return;
    }
    setImportError(null);
    setImportReport(null);
    try {
      const targetDeckId = selectedDeckId ?? decks[0]?.id;
      if (!targetDeckId) {
        setImportError('请先创建一个牌组后再导入');
        return;
      }
      const picked = await onPickImportFile();
      if (!picked) {
        return;
      }
      setImporting(true);
      setImportProgress({ processed: 0, total: 0, importedCount: 0, skippedCount: 0 });
      const report = await service.importEntries(
        languageTrack,
        targetDeckId,
        picked.format,
        picked.content,
        {
          onProgress: (progress) => setImportProgress(progress),
        }
      );
      setImportReport(report);
      await loadData();
    } catch (err) {
      setImportError(err instanceof Error ? err.message : '导入失败');
    } finally {
      setImporting(false);
      setImportProgress(null);
    }
  };

  const handleDeleteSelectedDeck = () => {
    if (!selectedDeckId) return;
    const targetDeck = decks.find((d) => d.id === selectedDeckId);
    if (!targetDeck) return;

    Alert.alert(
      '删除牌组',
      `确定要删除牌组「${targetDeck.name}」吗？该牌组下的 ${entries.length} 条词条及所有复习记录将被永久删除且无法恢复。`,
      [
        { text: '取消', style: 'cancel' },
        {
          text: '删除',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              await service.deleteDeck(targetDeck.id);
              setSelectedDeckId(undefined);
              await loadData();
            })();
          },
        },
      ]
    );
  };

  const renderEntry = ({ item }: { item: Entry }) => {
    const articleColor = getArticleColor(item.deArticle);
    return (
      <Pressable
        testID={`library-entry-${item.id}`}
        style={({ pressed }) => [styles.entryCard, pressed && styles.pressed]}
        onPress={() => onEditEntry(item)}
      >
        <View style={styles.entryHeader}>
          <Text style={[styles.entryTerm, { color: articleColor }]}>
            {item.deArticle ? `${item.deArticle} ${item.term}` : item.term}
          </Text>
          <Pressable
            testID={`library-tts-${item.id}`}
            onPress={() => void service.speakEntryTerm(item)}
          >
            <Text style={styles.ttsIcon}>🔊</Text>
          </Pressable>
        </View>
        <Text style={styles.entryMeaning}>{item.meaning}</Text>
        {item.tags.length > 0 ? (
          <View style={styles.tagList}>
            {item.tags.map((tag) => (
              <Text key={tag} style={styles.tagBadge}>
                #{tag}
              </Text>
            ))}
          </View>
        ) : null}
      </Pressable>
    );
  };

  return (
    <View style={styles.container}>
      <View style={styles.topBar}>
        <Pressable testID="library-back-button" onPress={onBack}>
          <Text style={styles.backText}>← 返回</Text>
        </Pressable>
        <Text style={styles.title}>
          {languageTrack === 'de' ? '德语词库' : '英语词库'}
        </Text>
        <View style={styles.topActions}>
          <Pressable
            testID="library-import-button"
            disabled={importing}
            onPress={() => void handleImport()}
          >
            <Text style={[styles.addText, importing && styles.disabledText]}>
              {importing ? '导入中...' : '导入'}
            </Text>
          </Pressable>
          <Pressable testID="library-add-entry-button" onPress={onAddEntry}>
            <Text style={styles.addText}>+ 新增</Text>
          </Pressable>
        </View>
      </View>

      {importing ? (
        <View testID="import-loading-banner" style={styles.loadingBanner}>
          <ActivityIndicator size="small" color={COLORS.primary} />
          <Text style={styles.reportText}>
            {importProgress && importProgress.total > 0
              ? `正在导入… ${importProgress.processed} / ${importProgress.total}`
              : '正在解析并导入词包…'}
          </Text>
        </View>
      ) : null}

      {importReport ? (
        <View testID="import-report-banner" style={styles.reportBanner}>
          <Text style={styles.reportText}>
            导入完成：成功 {importReport.importedCount} 条，跳过 {importReport.skippedCount} 条
            {importReport.duplicateCount ? `（含重复 ${importReport.duplicateCount} 条）` : ''}
          </Text>
          {importReport.errors.slice(0, 3).map((err, idx) => (
            <Text key={idx} style={styles.reportErrorDetail}>
              • {err}
            </Text>
          ))}
        </View>
      ) : null}

      {importError ? (
        <View testID="import-error-banner" style={styles.reportBanner}>
          <Text style={styles.reportErrorDetail}>{importError}</Text>
        </View>
      ) : null}

      <View style={styles.controls}>
        <TextInput
          testID="library-search-input"
          style={styles.searchInput}
          value={search}
          onChangeText={setSearch}
          placeholder="搜索词头或中文释义..."
        />

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterRow}
        >
          <Pressable
            testID="library-deck-all"
            style={[styles.filterChip, !selectedDeckId && styles.filterChipActive]}
            onPress={() => setSelectedDeckId(undefined)}
          >
            <Text style={[styles.filterText, !selectedDeckId && styles.filterTextActive]}>
              全部牌组
            </Text>
          </Pressable>
          {decks.map((d) => {
            const active = selectedDeckId === d.id;
            return (
              <Pressable
                key={d.id}
                testID={`library-deck-filter-${d.id}`}
                style={[styles.filterChip, active && styles.filterChipActive]}
                onPress={() => setSelectedDeckId(active ? undefined : d.id)}
              >
                <Text style={[styles.filterText, active && styles.filterTextActive]}>
                  {d.name}
                </Text>
              </Pressable>
            );
          })}
          <Pressable
            testID="library-new-deck-toggle"
            style={styles.filterChip}
            onPress={() => setShowNewDeckRow((v) => !v)}
          >
            <Text style={styles.filterText}>+ 新建牌组</Text>
          </Pressable>
          {selectedDeckId ? (
            <Pressable
              testID="library-delete-deck-button"
              style={styles.deleteDeckChip}
              onPress={handleDeleteSelectedDeck}
            >
              <Text style={styles.deleteDeckText}>删除牌组</Text>
            </Pressable>
          ) : null}
        </ScrollView>

        {showNewDeckRow ? (
          <View style={styles.newDeckRow}>
            <TextInput
              testID="library-new-deck-input"
              style={[styles.searchInput, { flex: 1, marginBottom: 0 }]}
              value={newDeckName}
              onChangeText={setNewDeckName}
              placeholder="输入新牌组名称..."
            />
            <Pressable
              testID="library-new-deck-submit"
              style={styles.newDeckBtn}
              onPress={() => void handleCreateDeck()}
            >
              <Text style={styles.newDeckBtnText}>创建</Text>
            </Pressable>
          </View>
        ) : null}

        {tags.length > 0 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.filterRow}
          >
            <Pressable
              testID="library-tag-all"
              style={[styles.tagChip, !selectedTag && styles.tagChipActive]}
              onPress={() => setSelectedTag(undefined)}
            >
              <Text style={[styles.filterText, !selectedTag && styles.filterTextActive]}>
                全部标签
              </Text>
            </Pressable>
            {tags.map((tag) => {
              const active = selectedTag === tag;
              return (
                <Pressable
                  key={tag}
                  testID={`library-tag-filter-${tag}`}
                  style={[styles.tagChip, active && styles.tagChipActive]}
                  onPress={() => setSelectedTag(active ? undefined : tag)}
                >
                  <Text style={[styles.filterText, active && styles.filterTextActive]}>
                    #{tag}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        ) : null}
      </View>

      <FlatList
        data={entries}
        keyExtractor={(item) => item.id}
        renderItem={renderEntry}
        contentContainerStyle={styles.listContent}
        ListEmptyComponent={
          <View style={styles.emptyBox}>
            <Text style={styles.emptyText}>没有匹配的词条</Text>
          </View>
        }
      />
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
  title: {
    fontSize: 17,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  addText: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.primary,
  },
  disabledText: {
    opacity: 0.45,
  },
  loadingBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  topActions: {
    flexDirection: 'row',
    gap: 12,
  },
  reportBanner: {
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  reportText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.primary,
  },
  reportErrorDetail: {
    fontSize: 12,
    color: COLORS.danger,
    marginTop: 2,
  },
  controls: {
    backgroundColor: COLORS.surface,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  searchInput: {
    backgroundColor: COLORS.background,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 14,
    color: COLORS.textPrimary,
    marginBottom: 10,
  },
  filterRow: {
    gap: 8,
    paddingBottom: 8,
  },
  filterChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: COLORS.surfaceMuted,
  },
  filterChipActive: {
    backgroundColor: COLORS.primary,
  },
  deleteDeckChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: '#FEE2E2',
  },
  deleteDeckText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.danger,
  },
  tagChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 14,
    backgroundColor: COLORS.background,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  tagChipActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  filterText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  filterTextActive: {
    color: COLORS.primaryText,
  },
  newDeckRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 8,
  },
  newDeckBtn: {
    backgroundColor: COLORS.primary,
    borderRadius: 10,
    paddingHorizontal: 14,
    justifyContent: 'center',
  },
  newDeckBtnText: {
    color: COLORS.primaryText,
    fontWeight: '600',
    fontSize: 13,
  },
  listContent: {
    padding: 16,
    paddingBottom: 32,
  },
  entryCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: 10,
  },
  entryHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  entryTerm: {
    fontSize: 17,
    fontWeight: '700',
  },
  ttsIcon: {
    fontSize: 16,
    paddingHorizontal: 4,
  },
  entryMeaning: {
    fontSize: 14,
    color: COLORS.textPrimary,
    marginTop: 4,
  },
  tagList: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 8,
  },
  tagBadge: {
    fontSize: 11,
    color: COLORS.textSecondary,
    backgroundColor: COLORS.surfaceMuted,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 8,
  },
  emptyBox: {
    paddingVertical: 40,
    alignItems: 'center',
  },
  emptyText: {
    color: COLORS.textSecondary,
    fontSize: 14,
  },
  pressed: {
    opacity: 0.8,
  },
});
