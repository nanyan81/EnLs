import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SwipeableStatsCard } from '../components/SwipeableStatsCard';
import { EnlsService } from '../domain/enlsService';
import { DeckSummary, LanguageTrack, StudyStats, TrackDashboardSummary } from '../domain/types';
import { COLORS } from '../theme/colors';

export interface HomeScreenProps {
  service: EnlsService;
  initialTrack?: LanguageTrack;
  onTrackChange?: (track: LanguageTrack) => void;
  onStartReview?: (track: LanguageTrack, deckId?: string) => void;
  onQuickAdd?: (track: LanguageTrack) => void;
  onOpenLibrary?: (track: LanguageTrack) => void;
  onOpenSettings?: () => void;
}

const TRACK_LABELS: Record<LanguageTrack, string> = {
  de: '德语 Deutsch',
  en: '英语 English',
};

export function HomeScreen({
  service,
  initialTrack = 'de',
  onTrackChange,
  onStartReview,
  onQuickAdd,
  onOpenLibrary,
  onOpenSettings,
}: HomeScreenProps) {
  const [activeTrack, setActiveTrack] = useState<LanguageTrack>(initialTrack);
  const [summary, setSummary] = useState<TrackDashboardSummary | null>(null);
  const [stats, setStats] = useState<StudyStats | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(
    async (track: LanguageTrack) => {
      setLoading(true);
      setError(null);
      try {
        await service.initialize();
        const [data, trackStats] = await Promise.all([
          service.getDashboardSummary(track),
          service.getStudyStats(track),
        ]);
        setSummary(data);
        setStats(trackStats);
      } catch (err) {
        setError(err instanceof Error ? err.message : '加载学习数据失败');
      } finally {
        setLoading(false);
      }
    },
    [service]
  );

  useEffect(() => {
    void loadDashboard(activeTrack);
  }, [activeTrack, loadDashboard]);

  const handleTrackSwitch = (track: LanguageTrack) => {
    if (track !== activeTrack) {
      setActiveTrack(track);
      onTrackChange?.(track);
    }
  };

  const handleStartReview = (deckId?: string) => {
    if (onStartReview) {
      onStartReview(activeTrack, deckId);
      return;
    }
    Alert.alert('复习队列已就绪', '复习页将在下一步切片中接入，当前队列数据已准备完成。');
  };

  const handleQuickAdd = () => {
    if (onQuickAdd) {
      onQuickAdd(activeTrack);
      return;
    }
    Alert.alert('速记入口', '词条录入表单将在词库切片中接入。');
  };

  const renderDeckItem = ({ item }: { item: DeckSummary }) => (
    <Pressable
      testID={`deck-card-${item.deck.id}`}
      style={({ pressed }) => [styles.deckCard, pressed && styles.pressed]}
      onPress={() => handleStartReview(item.deck.id)}
    >
      <View style={styles.deckHeader}>
        <Text style={styles.deckName}>{item.deck.name}</Text>
        <Text style={styles.deckTotal}>{item.totalEntries} 词</Text>
      </View>
      <View style={styles.deckStatsRow}>
        <Text style={styles.deckStatDue}>待复习 {item.dueCount}</Text>
        <Text style={styles.deckStatNew}>未学新词 {item.newCount}</Text>
      </View>
    </Pressable>
  );

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View style={styles.titleRow}>
          <Text style={styles.appTitle}>EnLS</Text>
          <View style={styles.headerActions}>
            {onOpenLibrary ? (
              <Pressable
                testID="open-library-button"
                style={styles.settingsBtn}
                onPress={() => onOpenLibrary(activeTrack)}
              >
                <Text style={styles.settingsBtnText}>词库</Text>
              </Pressable>
            ) : null}
            {onOpenSettings ? (
              <Pressable
                testID="open-settings-button"
                style={styles.settingsBtn}
                onPress={onOpenSettings}
              >
                <Text style={styles.settingsBtnText}>设置</Text>
              </Pressable>
            ) : null}
          </View>
        </View>
        <View style={styles.trackSwitcher} accessibilityRole="tablist">
          {(['de', 'en'] as const).map((track) => {
            const selected = activeTrack === track;
            return (
              <Pressable
                key={track}
                testID={`track-switch-${track}`}
                accessibilityRole="tab"
                accessibilityState={{ selected }}
                style={[styles.trackTab, selected && styles.trackTabSelected]}
                onPress={() => handleTrackSwitch(track)}
              >
                <Text style={[styles.trackTabText, selected && styles.trackTabTextSelected]}>
                  {TRACK_LABELS[track]}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {loading && !summary ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={COLORS.primary} />
          <Text style={styles.mutedText}>正在初始化本地词库...</Text>
        </View>
      ) : error ? (
        <View style={styles.centered}>
          <Text style={styles.errorText}>{error}</Text>
          <Pressable style={styles.retryBtn} onPress={() => loadDashboard(activeTrack)}>
            <Text style={styles.retryBtnText}>重试</Text>
          </Pressable>
        </View>
      ) : summary ? (
        <FlatList
          data={summary.decks}
          keyExtractor={(item) => item.deck.id}
          renderItem={renderDeckItem}
          contentContainerStyle={styles.listContent}
          ListHeaderComponent={
            <View>
              <View style={styles.summaryCard}>
                <Text style={styles.summaryTitle}>今日学习概览</Text>
                <View style={styles.kpiRow}>
                  <View style={styles.kpiBox}>
                    <Text testID="due-count-value" style={styles.kpiValue}>
                      {summary.dueCount}
                    </Text>
                    <Text style={styles.kpiLabel}>今日待复习</Text>
                  </View>
                  <View style={styles.kpiDivider} />
                  <View style={styles.kpiBox}>
                    <Text testID="new-remaining-value" style={styles.kpiValue}>
                      {summary.newRemainingToday}
                    </Text>
                    <Text style={styles.kpiLabel}>
                      今日新词（上限 {summary.dailyNewLimit}）
                    </Text>
                  </View>
                </View>

                <Pressable
                  testID="start-review-button"
                  style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]}
                  onPress={() => handleStartReview()}
                >
                  <Text style={styles.primaryButtonText}>开始今日复习</Text>
                </Pressable>
              </View>

              {stats ? <SwipeableStatsCard stats={stats} /> : null}

              <Text style={styles.sectionTitle}>牌组（Deck）</Text>
            </View>
          }
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Text style={styles.mutedText}>当前语言空间暂无牌组</Text>
            </View>
          }
        />
      ) : null}

      <Pressable
        testID="quick-add-fab"
        style={({ pressed }) => [styles.fab, pressed && styles.pressed]}
        onPress={handleQuickAdd}
      >
        <Text style={styles.fabText}>+ 速记</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  header: {
    paddingTop: 16,
    paddingHorizontal: 16,
    paddingBottom: 12,
    backgroundColor: COLORS.surface,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  appTitle: {
    fontSize: 22,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  titleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  headerActions: {
    flexDirection: 'row',
    gap: 8,
  },
  settingsBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: COLORS.surfaceMuted,
  },
  settingsBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  trackSwitcher: {
    flexDirection: 'row',
    backgroundColor: COLORS.surfaceMuted,
    borderRadius: 10,
    padding: 4,
    gap: 4,
  },
  trackTab: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 8,
    alignItems: 'center',
  },
  trackTabSelected: {
    backgroundColor: COLORS.surface,
  },
  trackTabText: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  trackTabTextSelected: {
    color: COLORS.primary,
  },
  listContent: {
    padding: 16,
    paddingBottom: 96,
  },
  summaryCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: 20,
  },
  summaryTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: COLORS.textSecondary,
    marginBottom: 12,
  },
  kpiRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
  },
  kpiBox: {
    flex: 1,
    alignItems: 'center',
  },
  kpiDivider: {
    width: 1,
    height: 36,
    backgroundColor: COLORS.border,
  },
  kpiValue: {
    fontSize: 28,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  kpiLabel: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 4,
  },
  primaryButton: {
    backgroundColor: COLORS.primary,
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
  },
  primaryButtonText: {
    color: COLORS.primaryText,
    fontSize: 16,
    fontWeight: '600',
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.textPrimary,
    marginBottom: 10,
  },
  deckCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: 10,
  },
  deckHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  deckName: {
    fontSize: 16,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  deckTotal: {
    fontSize: 13,
    color: COLORS.textSecondary,
  },
  deckStatsRow: {
    flexDirection: 'row',
    gap: 16,
  },
  deckStatDue: {
    fontSize: 13,
    color: COLORS.primary,
    fontWeight: '500',
  },
  deckStatNew: {
    fontSize: 13,
    color: COLORS.textSecondary,
  },
  fab: {
    position: 'absolute',
    right: 20,
    bottom: 24,
    backgroundColor: COLORS.textPrimary,
    borderRadius: 28,
    paddingHorizontal: 20,
    paddingVertical: 14,
    elevation: 4,
  },
  fabText: {
    color: COLORS.primaryText,
    fontSize: 15,
    fontWeight: '700',
  },
  centered: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  mutedText: {
    color: COLORS.textSecondary,
    marginTop: 10,
    fontSize: 14,
  },
  errorText: {
    color: COLORS.danger,
    fontSize: 14,
    marginBottom: 12,
    textAlign: 'center',
  },
  retryBtn: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: COLORS.primary,
  },
  retryBtnText: {
    color: COLORS.primaryText,
    fontWeight: '600',
  },
  emptyBox: {
    paddingVertical: 32,
    alignItems: 'center',
  },
  pressed: {
    opacity: 0.78,
  },
});
