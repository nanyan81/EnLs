import * as Speech from 'expo-speech';
import { TtsPort, TtsSpeakOptions, TtsSpeakResult } from '../domain/ports';
import { LanguageTrack, SystemVoiceOption } from '../domain/types';

const TRACK_LANGUAGE_TAG: Record<LanguageTrack, string> = {
  en: 'en-US',
  de: 'de-DE',
};

const TRACK_LANGUAGE_PREFIX: Record<LanguageTrack, string> = {
  en: 'en',
  de: 'de',
};

export class ExpoTtsAdapter implements TtsPort {
  async listVoices(track: LanguageTrack): Promise<SystemVoiceOption[]> {
    try {
      const voices = await Speech.getAvailableVoicesAsync();
      const prefix = TRACK_LANGUAGE_PREFIX[track];
      return voices
        .filter((v) => v.language?.toLowerCase().startsWith(prefix))
        .map((v) => ({
          identifier: v.identifier,
          name: v.name || v.identifier,
          language: v.language,
        }));
    } catch {
      return [];
    }
  }

  async speak(
    text: string,
    track: LanguageTrack,
    options?: TtsSpeakOptions
  ): Promise<TtsSpeakResult> {
    const cleanText = text.trim();
    if (!cleanText) {
      return { ok: false, message: '没有可朗读的文本' };
    }

    try {
      const voices = await Speech.getAvailableVoicesAsync();
      if (Array.isArray(voices) && voices.length > 0) {
        const prefix = TRACK_LANGUAGE_PREFIX[track];
        const hasMatchingVoice = voices.some((v) =>
          v.language?.toLowerCase().startsWith(prefix)
        );
        if (!hasMatchingVoice) {
          return {
            ok: false,
            message: `设备暂未检测到${track === 'de' ? '德语' : '英语'}语音包，请在系统设置中下载离线 TTS 语音。`,
          };
        }
      }

      await Speech.stop();
      return await new Promise<TtsSpeakResult>((resolve) => {
        Speech.speak(cleanText, {
          language: TRACK_LANGUAGE_TAG[track],
          voice: options?.voiceId || undefined,
          rate: options?.rate ?? 1.0,
          onDone: () => resolve({ ok: true }),
          onStopped: () => resolve({ ok: true }),
          onError: () =>
            resolve({
              ok: false,
              message: '系统语音朗读失败，请检查设备 TTS 引擎设置。',
            }),
        });
      });
    } catch {
      return {
        ok: false,
        message: '系统语音引擎暂不可用。',
      };
    }
  }

  async stop(): Promise<void> {
    try {
      await Speech.stop();
    } catch {
      // Ignore stop failures on unavailable engines
    }
  }
}
