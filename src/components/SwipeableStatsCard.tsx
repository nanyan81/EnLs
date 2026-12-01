import React, { useRef, useState } from 'react';
import {
  LayoutChangeEvent,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { StudyStats } from '../domain/types';
import { COLORS } from '../theme/colors';

export interface SwipeableStatsCardProps {
  stats: StudyStats;
}

const HEATMAP_COLORS: Record<0 | 1 | 2 | 3 | 4, string> = {
  0: '#EBEDF0',
  1: '#BFDBFE',
  2: '#60A5FA',
  3: '#2563EB',
  4: '#1E3A8A',
};

export function SwipeableStatsCard({ stats }: SwipeableStatsCardProps) {
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [pageWidth, setPageWidth] = useState<number>(300);
  const [activePage, setActivePage] = useState<number>(0);

  const maxCount = Math.max(1, ...stats.last7Days.map((d) => d.count));

  const handleLayout = (event: LayoutChangeEvent) => {
    const measured = Math.floor(event.nativeEvent.layout.width);
    if (measured > 0 && measured !== pageWidth) {
      setPageWidth(measured);
    }
  };

  const handleMomentumEnd = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (pageWidth <= 0) return;
    const nextPage = Math.round(event.nativeEvent.contentOffset.x / pageWidth);
    setActivePage(nextPage === 1 ? 1 : 0);
  };

  const jumpToPage = (page: 0 | 1) => {
    setActivePage(page);
    scrollRef.current?.scrollTo({ x: page * pageWidth, animated: true });
  };

  return (
    <View testID="swipeable-stats-card" style={styles.card}>
      <View style={styles.kpiRow}>
        <View style={styles.kpiItem}>
          <Text testID="stats-reviewed-today" style={styles.kpiValue}>
            {stats.reviewedToday}
          </Text>
          <Text style={styles.kpiLabel}>今日已复习</Text>
        </View>
        <View style={styles.kpiItem}>
          <Text testID="stats-streak-days" style={styles.kpiValue}>
            {stats.streakDays} 天
          </Text>
          <Text style={styles.kpiLabel}>连续学习</Text>
        </View>
        <View style={styles.kpiItem}>
          <Text testID="stats-mastered-count" style={styles.kpiValue}>
            {stats.masteredCount}
          </Text>
          <Text style={styles.kpiLabel}>已掌握词条</Text>
        </View>
      </View>

      <View onLayout={handleLayout}>
        <ScrollView
          ref={scrollRef}
          testID="stats-pager-scroll"
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          onMomentumScrollEnd={handleMomentumEnd}
        >
          {/* Page 1: 7-day bar chart */}
          <View testID="stats-bar-chart-page" style={[styles.page, { width: pageWidth }]}>
            <Text style={styles.chartTitle}>近 7 天复习量（左滑看 30 天热力图）</Text>
            <View style={styles.barRow}>
              {stats.last7Days.map((day) => {
                const barHeight = Math.max(4, Math.round((day.count / maxCount) * 56));
                return (
                  <View key={day.dayKey} style={styles.barColumn}>
                    <Text style={styles.barCountText}>{day.count > 0 ? day.count : ''}</Text>
                    <View style={styles.barTrack}>
                      <View
                        style={[
                          styles.barFill,
                          {
                            height: barHeight,
                            backgroundColor:
                              day.count > 0 ? COLORS.primary : COLORS.surfaceMuted,
                          },
                        ]}
                      />
                    </View>
                    <Text style={styles.barLabel}>{day.label}</Text>
                  </View>
                );
              })}
            </View>
          </View>

          {/* Page 2: 30-day heatmap */}
          <View testID="stats-heatmap-page" style={[styles.page, { width: pageWidth }]}>
            <Text style={styles.chartTitle}>近 30 天学习热力图（右滑看 7 天柱状图）</Text>
            <View style={styles.heatmapGrid}>
              {stats.last30Days.map((day) => (
                <View
                  key={day.dayKey}
                  testID={`heatmap-cell-${day.dayKey}`}
                  style={[styles.heatmapCell, { backgroundColor: HEATMAP_COLORS[day.level] }]}
                />
              ))}
            </View>
            <View style={styles.legendRow}>
              <Text style={styles.legendText}>少</Text>
              {([0, 1, 2, 3, 4] as const).map((lvl) => (
                <View
                  key={lvl}
                  style={[styles.legendDot, { backgroundColor: HEATMAP_COLORS[lvl] }]}
                />
              ))}
              <Text style={styles.legendText}>多</Text>
            </View>
          </View>
        </ScrollView>
      </View>

      <View style={styles.dotsRow}>
        {([0, 1] as const).map((idx) => (
          <Pressable
            key={idx}
            testID={`stats-dot-${idx}`}
            onPress={() => jumpToPage(idx)}
            style={[styles.dot, activePage === idx && styles.dotActive]}
          />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: 20,
  },
  kpiRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 14,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  kpiItem: {
    flex: 1,
    alignItems: 'center',
  },
  kpiValue: {
    fontSize: 18,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  kpiLabel: {
    fontSize: 11,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  page: {
    paddingVertical: 4,
  },
  chartTitle: {
    fontSize: 12,
    color: COLORS.textSecondary,
    fontWeight: '600',
    marginBottom: 10,
  },
  barRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    height: 92,
    paddingHorizontal: 4,
  },
  barColumn: {
    flex: 1,
    alignItems: 'center',
  },
  barCountText: {
    fontSize: 10,
    color: COLORS.textSecondary,
    height: 14,
  },
  barTrack: {
    height: 58,
    justifyContent: 'flex-end',
    alignItems: 'center',
    width: '100%',
  },
  barFill: {
    width: 18,
    borderRadius: 6,
  },
  barLabel: {
    fontSize: 10,
    color: COLORS.textSecondary,
    marginTop: 4,
  },
  heatmapGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    justifyContent: 'center',
    paddingVertical: 6,
  },
  heatmapCell: {
    width: 22,
    height: 22,
    borderRadius: 4,
  },
  legendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 4,
    marginTop: 8,
  },
  legendText: {
    fontSize: 10,
    color: COLORS.textSecondary,
  },
  legendDot: {
    width: 10,
    height: 10,
    borderRadius: 2,
  },
  dotsRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 8,
    marginTop: 10,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: COLORS.border,
  },
  dotActive: {
    width: 18,
    backgroundColor: COLORS.primary,
  },
});
