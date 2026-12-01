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
import { DEFAULT_GEMINI_MODEL, DEFAULT_OPENAI_BASE_URL, DEFAULT_OPENAI_MODEL } from '../ai/aiClient';
import { EnlsService, toLocalDayKey } from '../domain/enlsService';
import { AiProviderType, LanguageTrack, TrackSettings } from '../domain/types';
import { shareBackupJsonFile } from '../storage/documentExport';
import { COLORS } from '../theme/colors';

export interface SettingsScreenProps {
  service: EnlsService;
  onBack: () => void;
  onExportFile?: (jsonContent: string, fileName: string) => Promise<void>;
}

export function SettingsScreen({
  service,
  onBack,
  onExportFile = shareBackupJsonFile,
}: SettingsScreenProps) {
  const [loading, setLoading] = useState(true);
  const [deLimitInput, setDeLimitInput] = useState('20');
  const [enLimitInput, setEnLimitInput] = useState('20');
  const [deAutoTts, setDeAutoTts] = useState(false);
  const [enAutoTts, setEnAutoTts] = useState(false);
  const [aiProvider, setAiProvider] = useState<AiProviderType>('gemini');
  const [aiBaseUrl, setAiBaseUrl] = useState(DEFAULT_OPENAI_BASE_URL);
  const [aiModel, setAiModel] = useState(DEFAULT_GEMINI_MODEL);
  const [aiApiKey, setAiApiKey] = useState('');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    try {
      await service.initialize();
      const [de, en, ai] = await Promise.all([
        service.getSettings('de'),
        service.getSettings('en'),
        service.getAiConfig(),
      ]);
      setDeLimitInput(String(de.dailyNewLimit));
      setEnLimitInput(String(en.dailyNewLimit));
      setDeAutoTts(de.autoPlayTts);
      setEnAutoTts(en.autoPlayTts);
      setAiProvider(ai.provider);
      setAiBaseUrl(ai.baseUrl);
      setAiModel(ai.model);
      setAiApiKey(ai.apiKey);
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

  const handleProviderChange = (provider: AiProviderType) => {
    setAiProvider(provider);
    if (provider === 'gemini' && aiModel === DEFAULT_OPENAI_MODEL) {
      setAiModel(DEFAULT_GEMINI_MODEL);
    } else if (provider === 'openai-compatible' && aiModel === DEFAULT_GEMINI_MODEL) {
      setAiModel(DEFAULT_OPENAI_MODEL);
    }
  };

  const handleSave = async () => {
    const [deSaved, enSaved] = await Promise.all([
      saveTrack('de', deLimitInput, deAutoTts),
      saveTrack('en', enLimitInput, enAutoTts),
      service.updateAiConfig({
        provider: aiProvider,
        baseUrl: aiBaseUrl,
        model: aiModel,
        apiKey: aiApiKey,
      }),
    ]);
    setDeLimitInput(String(deSaved.dailyNewLimit));
    setEnLimitInput(String(enSaved.dailyNewLimit));
    setStatusMessage('设置已保存，每日新词上限、朗读偏好与 AI 配置已立即生效。');
  };

  const handleExportBackup = async () => {
    try {
      const json = await service.exportBackupJson();
      const fileName = `enls-backup-${toLocalDayKey(new Date())}.json`;
      await onExportFile(json, fileName);
      setStatusMessage(`备份已导出（${fileName}），不包含任何 API Key。`);
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : '导出备份失败');
    }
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

          <View style={styles.card}>
            <Text style={styles.sectionTitle}>可选 AI 辅助（BYOK）</Text>
            <Text style={styles.aiHint}>
              不填写 Key 也可完全离线使用；填写后可启用录入一键补全与复习讲解。
            </Text>
            <View style={styles.providerRow}>
              {(
                [
                  { label: 'Gemini', value: 'gemini' },
                  { label: 'OpenAI 兼容', value: 'openai-compatible' },
                ] as const
              ).map((opt) => {
                const selected = aiProvider === opt.value;
                return (
                  <Pressable
                    key={opt.value}
                    testID={`settings-ai-provider-${opt.value}`}
                    style={[styles.providerChip, selected && styles.providerChipActive]}
                    onPress={() => handleProviderChange(opt.value)}
                  >
                    <Text
                      style={[
                        styles.providerChipText,
                        selected && styles.providerChipTextActive,
                      ]}
                    >
                      {opt.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {aiProvider === 'openai-compatible' ? (
              <>
                <Text style={styles.fieldLabel}>Base URL</Text>
                <TextInput
                  testID="settings-ai-baseurl-input"
                  style={styles.textInput}
                  value={aiBaseUrl}
                  onChangeText={setAiBaseUrl}
                  autoCapitalize="none"
                  placeholder="https://api.openai.com/v1"
                />
              </>
            ) : null}

            <Text style={styles.fieldLabel}>Model</Text>
            <TextInput
              testID="settings-ai-model-input"
              style={styles.textInput}
              value={aiModel}
              onChangeText={setAiModel}
              autoCapitalize="none"
            />

            <Text style={styles.fieldLabel}>API Key（仅存于本机安全存储）</Text>
            <TextInput
              testID="settings-ai-key-input"
              style={styles.textInput}
              value={aiApiKey}
              onChangeText={setAiApiKey}
              secureTextEntry
              autoCapitalize="none"
              placeholder="留空表示不启用 AI"
            />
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

          <Pressable
            testID="settings-export-backup-button"
            style={({ pressed }) => [styles.exportButton, pressed && styles.pressed]}
            onPress={() => void handleExportBackup()}
          >
            <Text style={styles.exportButtonText}>一键导出 JSON 备份</Text>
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
  aiHint: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginBottom: 10,
  },
  providerRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 10,
  },
  providerChip: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    backgroundColor: COLORS.background,
  },
  providerChipActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  providerChipText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  providerChipTextActive: {
    color: COLORS.primaryText,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textSecondary,
    marginTop: 8,
    marginBottom: 4,
  },
  textInput: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 14,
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
  exportButton: {
    marginTop: 12,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
  },
  exportButtonText: {
    color: COLORS.textPrimary,
    fontSize: 15,
    fontWeight: '600',
  },
  pressed: {
    opacity: 0.8,
  },
});
