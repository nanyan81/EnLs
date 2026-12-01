import * as Speech from 'expo-speech';
import { TtsPort, TtsSpeakResult } from '../domain/ports';
import { LanguageTrack } from '../domain/types';

const TRACK_LANGUAGE_TAG: Record<LanguageTrack, string> = {
  en: 'en-US',
  de: 'de-DE',
};

const TRACK_LANGUAGE_PREFIX: Record<LanguageTrack, string> = {
  en: 'en',
  de: 'de',
};

export class ExpoTtsAdapter implements TtsPort {
  async speak(text: string, track: LanguageTrack): Promise<TtsSpeakResult> {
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
