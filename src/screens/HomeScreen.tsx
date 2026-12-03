import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SwipeableStatsCard } from '../components/SwipeableStatsCard';
import { EnlsService } from '../domain/enlsService';
import {
  DeckSummary,
  LanguageTrack,
  StudyPlanSummary,
  StudyStats,
  TrackDashboardSummary,
} from '../domain/types';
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
  const [planModalVisible, setPlanModalVisible] = useState(false);
  const [editingPlanId, setEditingPlanId] = useState<string | null>(null);
  const [planFormVisible, setPlanFormVisible] = useState(false);
  const [planNameInput, setPlanNameInput] = useState('');
  const [planLimitInput, setPlanLimitInput] = useState('20');
  const [selectedDeckIds, setSelectedDeckIds] = useState<string[]>([]);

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

  const openCreatePlanForm = () => {
    setEditingPlanId(null);
    setPlanNameInput('');
    setPlanLimitInput('20');
    setSelectedDeckIds(summary?.decks.map((d) => d.deck.id) ?? []);
    setPlanFormVisible(true);
  };

  const openEditPlanForm = (item: StudyPlanSummary) => {
    setEditingPlanId(item.plan.id);
    setPlanNameInput(item.plan.name);
    setPlanLimitInput(String(item.plan.dailyNewLimit));
    setSelectedDeckIds(item.plan.deckIds);
    setPlanFormVisible(true);
  };

  const toggleDeckSelection = (deckId: string) => {
    setSelectedDeckIds((prev) =>
      prev.includes(deckId) ? prev.filter((id) => id !== deckId) : [...prev, deckId]
    );
  };

  const handleSavePlan = async () => {
    const cleanName = planNameInput.trim();
    if (!cleanName) {
      Alert.alert('提示', '请输入学习方案名称');
      return;
    }
    const limit = Math.max(1, parseInt(planLimitInput, 10) || 20);
    if (editingPlanId) {
      await service.updateStudyPlan(editingPlanId, {
        name: cleanName,
        deckIds: selectedDeckIds,
        dailyNewLimit: limit,
      });
    } else {
      const created = await service.createStudyPlan(activeTrack, {
        name: cleanName,
        deckIds: selectedDeckIds,
        dailyNewLimit: limit,
      });
      await service.setActiveStudyPlan(activeTrack, created.id);
    }
    setPlanFormVisible(false);
    await loadDashboard(activeTrack);
  };

  const handleSwitchPlan = async (planId: string) => {
    await service.setActiveStudyPlan(activeTrack, planId);
    setPlanModalVisible(false);
    await loadDashboard(activeTrack);
  };

  const handleDeletePlan = (item: StudyPlanSummary) => {
    Alert.alert('删除学习方案', `确定要删除「${item.plan.name}」吗？该方案下的独立学习进度将被清除。`, [
      { text: '取消', style: 'cancel' },
      {
        text: '删除',
        style: 'destructive',
        onPress: () => {
          void (async () => {
            await service.deleteStudyPlan(item.plan.id);
            await loadDashboard(activeTrack);
          })();
        },
      },
    ]);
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
                <View style={styles.planHeaderRow}>
                  <View style={styles.planTitleWrap}>
                    <Text style={styles.summaryTitle}>今日学习概览</Text>
                    <Text testID="active-plan-name" style={styles.activePlanBadge}>
                      {summary.activePlan
                        ? `方案：${summary.activePlan.plan.name}（已学 ${summary.activePlan.studiedEntries} / ${summary.activePlan.totalEntries}）`
                        : '暂无学习方案'}
                    </Text>
                  </View>
                  <Pressable
                    testID="manage-plans-button"
                    style={styles.switchPlanBtn}
                    onPress={() => {
                      setPlanFormVisible(false);
                      setPlanModalVisible(true);
                    }}
                  >
                    <Text style={styles.switchPlanText}>切换方案</Text>
                  </Pressable>
                </View>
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

      <Modal
        visible={planModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setPlanModalVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                {planFormVisible ? (editingPlanId ? '编辑学习方案' : '新建学习方案') : '学习方案（Study Plan）'}
              </Text>
              <Pressable onPress={() => setPlanModalVisible(false)}>
                <Text style={styles.modalClose}>关闭</Text>
              </Pressable>
            </View>

            {planFormVisible ? (
              <ScrollView style={styles.modalBody}>
                <Text style={styles.formLabel}>方案名称</Text>
                <TextInput
                  testID="plan-name-input"
                  style={styles.formInput}
                  value={planNameInput}
                  onChangeText={setPlanNameInput}
                  placeholder="例如：六级一轮刷词"
                />
                <Text style={styles.formLabel}>每日新词上限</Text>
                <TextInput
                  testID="plan-limit-input"
                  style={styles.formInput}
                  value={planLimitInput}
                  onChangeText={setPlanLimitInput}
                  keyboardType="number-pad"
                />
                <Text style={styles.formLabel}>勾选包含的牌组（Deck）</Text>
                {(summary?.decks ?? []).map((d) => {
                  const checked = selectedDeckIds.includes(d.deck.id);
                  return (
                    <Pressable
                      key={d.deck.id}
                      testID={`plan-deck-checkbox-${d.deck.id}`}
                      style={[styles.deckCheckRow, checked && styles.deckCheckRowActive]}
                      onPress={() => toggleDeckSelection(d.deck.id)}
                    >
                      <Text style={styles.deckCheckText}>
                        {checked ? '☑' : '☐'} {d.deck.name}（{d.totalEntries} 词）
                      </Text>
                    </Pressable>
                  );
                })}
                <View style={styles.formActions}>
                  <Pressable style={styles.cancelBtn} onPress={() => setPlanFormVisible(false)}>
                    <Text style={styles.cancelBtnText}>返回</Text>
                  </Pressable>
                  <Pressable
                    testID="save-plan-button"
                    style={styles.savePlanBtn}
                    onPress={() => void handleSavePlan()}
                  >
                    <Text style={styles.savePlanBtnText}>保存方案</Text>
                  </Pressable>
                </View>
              </ScrollView>
            ) : (
              <ScrollView style={styles.modalBody}>
                {(summary?.plans ?? []).map((item) => (
                  <View key={item.plan.id} style={styles.planItemCard}>
                    <Pressable
                      testID={`select-plan-${item.plan.id}`}
                      style={styles.planItemMain}
                      onPress={() => void handleSwitchPlan(item.plan.id)}
                    >
                      <Text style={styles.planItemName}>
                        {item.plan.isActive ? '● ' : '○ '}
                        {item.plan.name}
                      </Text>
                      <Text style={styles.planItemMeta}>
                        已学 {item.studiedEntries}/{item.totalEntries} · 每日新词 {item.plan.dailyNewLimit}
                      </Text>
                    </Pressable>
                    <View style={styles.planItemActions}>
                      <Pressable onPress={() => openEditPlanForm(item)}>
                        <Text style={styles.planEditLink}>编辑</Text>
                      </Pressable>
                      <Pressable onPress={() => handleDeletePlan(item)}>
                        <Text style={styles.planDeleteLink}>删除</Text>
                      </Pressable>
                    </View>
                  </View>
                ))}
                <Pressable
                  testID="create-plan-button"
                  style={styles.primaryButton}
                  onPress={openCreatePlanForm}
                >
                  <Text style={styles.primaryButtonText}>+ 新建学习方案</Text>
                </Pressable>
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>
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
  planHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 8,
    gap: 8,
  },
  planTitleWrap: {
    flex: 1,
  },
  activePlanBadge: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.primary,
    marginTop: 2,
  },
  switchPlanBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: COLORS.surfaceMuted,
  },
  switchPlanText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.primary,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.4)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    backgroundColor: COLORS.surface,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    maxHeight: '80%',
    padding: 16,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  modalClose: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  modalBody: {
    marginBottom: 8,
  },
  planItemCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: 10,
  },
  planItemMain: {
    flex: 1,
  },
  planItemName: {
    fontSize: 15,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  planItemMeta: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  planItemActions: {
    flexDirection: 'row',
    gap: 12,
  },
  planEditLink: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.primary,
  },
  planDeleteLink: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.danger,
  },
  formLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textSecondary,
    marginBottom: 6,
    marginTop: 8,
  },
  formInput: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  deckCheckRow: {
    padding: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: 6,
  },
  deckCheckRowActive: {
    borderColor: COLORS.primary,
    backgroundColor: '#EFF6FF',
  },
  deckCheckText: {
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  formActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 14,
  },
  cancelBtn: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 10,
    backgroundColor: COLORS.surfaceMuted,
    alignItems: 'center',
  },
  cancelBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  savePlanBtn: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 10,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
  },
  savePlanBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.primaryText,
  },
});
