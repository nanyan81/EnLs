import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { EnlsService } from '../domain/enlsService';
import { LanguageTrack, TrackSettings } from '../domain/types';
import { COLORS } from '../theme/colors';

export interface SettingsScreenProps {
  service: EnlsService;
  onBack: () => void;
}

export function SettingsScreen({ service, onBack }: SettingsScreenProps) {
  const [loading, setLoading] = useState(true);
  const [deLimitInput, setDeLimitInput] = useState('20');
  const [enLimitInput, setEnLimitInput] = useState('20');
  const [deAutoTts, setDeAutoTts] = useState(false);
  const [enAutoTts, setEnAutoTts] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    try {
      await service.initialize();
      const [de, en] = await Promise.all([
        service.getSettings('de'),
        service.getSettings('en'),
      ]);
      setDeLimitInput(String(de.dailyNewLimit));
      setEnLimitInput(String(en.dailyNewLimit));
      setDeAutoTts(de.autoPlayTts);
      setEnAutoTts(en.autoPlayTts);
    } finally {
      setLoading(false);
    }
  }, [service]);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  const saveTrack = async (
    track: LanguageTrack,
    limitStr: string,
    autoPlayTts: boolean
  ): Promise<TrackSettings> => {
    const parsed = Number.parseInt(limitStr.trim(), 10);
    const dailyNewLimit = Number.isNaN(parsed) ? 20 : Math.max(0, parsed);
    return service.updateSettings(track, { dailyNewLimit, autoPlayTts });
  };

  const handleSave = async () => {
    const [deSaved, enSaved] = await Promise.all([
      saveTrack('de', deLimitInput, deAutoTts),
      saveTrack('en', enLimitInput, enAutoTts),
    ]);
    setDeLimitInput(String(deSaved.dailyNewLimit));
    setEnLimitInput(String(enSaved.dailyNewLimit));
    setStatusMessage('设置已保存，每日新词上限与朗读偏好已立即生效。');
  };

  return (
    <View style={styles.container}>
      <View style={styles.topBar}>
        <Pressable testID="settings-back-button" onPress={onBack}>
          <Text style={styles.backText}>← 返回</Text>
        </Pressable>
        <Text style={styles.title}>学习设置</Text>
        <View style={{ width: 48 }} />
      </View>

      {loading ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={COLORS.primary} />
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>德语 Deutsch</Text>
            <View style={styles.row}>
              <Text style={styles.label}>每日新词上限</Text>
              <TextInput
                testID="settings-de-limit-input"
                style={styles.numberInput}
                keyboardType="number-pad"
                value={deLimitInput}
                onChangeText={setDeLimitInput}
              />
            </View>
            <View style={styles.row}>
              <Text style={styles.label}>翻面后自动朗读（de-DE）</Text>
              <Switch
                testID="settings-de-autotts-switch"
                value={deAutoTts}
                onValueChange={setDeAutoTts}
              />
            </View>
          </View>

          <View style={styles.card}>
            <Text style={styles.sectionTitle}>英语 English</Text>
            <View style={styles.row}>
              <Text style={styles.label}>每日新词上限</Text>
              <TextInput
                testID="settings-en-limit-input"
                style={styles.numberInput}
                keyboardType="number-pad"
                value={enLimitInput}
                onChangeText={setEnLimitInput}
              />
            </View>
            <View style={styles.row}>
              <Text style={styles.label}>翻面后自动朗读（en-US）</Text>
              <Switch
                testID="settings-en-autotts-switch"
                value={enAutoTts}
                onValueChange={setEnAutoTts}
              />
            </View>
          </View>

          {statusMessage ? (
            <Text testID="settings-status-message" style={styles.statusText}>
              {statusMessage}
            </Text>
          ) : null}

          <Pressable
            testID="settings-save-button"
            style={({ pressed }) => [styles.saveButton, pressed && styles.pressed]}
            onPress={() => void handleSave()}
          >
            <Text style={styles.saveButtonText}>保存设置</Text>
          </Pressable>
        </ScrollView>
      )}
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
  centered: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  content: {
    padding: 16,
  },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: 16,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.textPrimary,
    marginBottom: 12,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 8,
  },
  label: {
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  numberInput: {
    width: 72,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    fontSize: 15,
    textAlign: 'center',
    color: COLORS.textPrimary,
    backgroundColor: COLORS.background,
  },
  statusText: {
    fontSize: 13,
    color: COLORS.success,
    textAlign: 'center',
    marginBottom: 12,
    fontWeight: '500',
  },
  saveButton: {
    backgroundColor: COLORS.primary,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
  },
  saveButtonText: {
    color: COLORS.primaryText,
    fontSize: 16,
    fontWeight: '700',
  },
  pressed: {
    opacity: 0.8,
  },
});
