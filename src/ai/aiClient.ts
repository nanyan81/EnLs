import { HttpFetchPort, systemFetch } from '../domain/ports';
import {
  AiAutocompleteResult,
  AiConfig,
  DeArticle,
  Entry,
  LanguageTrack,
} from '../domain/types';

export const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash';
export const DEFAULT_OPENAI_BASE_URL = 'https://api.openai.com/v1';
export const DEFAULT_OPENAI_MODEL = 'gpt-4o-mini';

const AI_TIMEOUT_MS = 15000;

function extractJsonObject(raw: string): Record<string, unknown> {
  const trimmed = raw.trim();
  const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fencedMatch ? fencedMatch[1].trim() : trimmed;
  const parsed = JSON.parse(candidate) as unknown;
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('AI 返回内容不是有效的 JSON 对象');
  }
  return parsed as Record<string, unknown>;
}

function sanitizeArticle(val: unknown): DeArticle | null {
  if (typeof val !== 'string') return null;
  const norm = val.trim().toLowerCase();
  return norm === 'der' || norm === 'die' || norm === 'das' ? norm : null;
}

function sanitizeString(val: unknown): string {
  return typeof val === 'string' ? val.trim() : '';
}

function sanitizeTags(val: unknown): string[] {
  if (Array.isArray(val)) {
    return val.map((v) => String(v).trim()).filter(Boolean);
  }
  if (typeof val === 'string') {
    return val
      .split(/[,，;；]/)
      .map((v) => v.trim())
      .filter(Boolean);
  }
  return [];
}

export class ByokAiClient {
  constructor(private readonly httpFetch: HttpFetchPort = systemFetch) {}

  async autocompleteEntry(
    config: AiConfig,
    track: LanguageTrack,
    term: string
  ): Promise<AiAutocompleteResult> {
    const cleanTerm = term.trim();
    if (!cleanTerm) {
      throw new Error('请先输入词头再使用 AI 一键补全');
    }

    const prompt =
      track === 'de'
        ? `请为德语词条 "${cleanTerm}" 生成学习卡片 JSON，严格只输出一个 JSON 对象，包含字段：meaning（简洁中文释义）, deArticle（名词填 "der"|"die"|"das"，非名词填 null）, dePlural（复数形式如 "die Äpfel"，无则 ""）, deVerbForms（动词三态如 "gehen – ging – ist gegangen"，非动词填 ""）, exampleSentence（地道德语例句）, exampleTranslation（例句中文翻译）, bridgeTerm（可选英文同源或对照词，无则 ""）, notes（简短用法/记忆提示，无则 ""）, tags（1-3个简短中文标签数组）。`
        : `请为英语词条 "${cleanTerm}" 生成学习卡片 JSON，严格只输出一个 JSON 对象，包含字段：meaning（简洁中文释义）, enPos（词性如 "n."/"v."/"adj."）, enIpa（美式音标如 "/əˈkɑːmplɪʃ/"）, exampleSentence（地道英语例句）, exampleTranslation（例句中文翻译）, bridgeTerm（可选德语同源或对照词，无则 ""）, notes（简短用法/记忆提示，无则 ""）, tags（1-3个简短中文标签数组）。`;

    const rawText = await this.requestCompletion(config, prompt, true);

    let obj: Record<string, unknown>;
    try {
      obj = extractJsonObject(rawText);
    } catch {
      throw new Error('AI 返回格式无法解析为结构化词条，请重试或手动填写');
    }

    return {
      meaning: sanitizeString(obj.meaning),
      exampleSentence: sanitizeString(obj.exampleSentence),
      exampleTranslation: sanitizeString(obj.exampleTranslation),
      notes: sanitizeString(obj.notes),
      bridgeTerm: sanitizeString(obj.bridgeTerm),
      tags: sanitizeTags(obj.tags),
      deArticle: track === 'de' ? sanitizeArticle(obj.deArticle) : null,
      dePlural: track === 'de' ? sanitizeString(obj.dePlural) : '',
      deVerbForms: track === 'de' ? sanitizeString(obj.deVerbForms) : '',
      enIpa: track === 'en' ? sanitizeString(obj.enIpa) : '',
      enPos: track === 'en' ? sanitizeString(obj.enPos) : '',
    };
  }

  async explainEntry(config: AiConfig, entry: Entry): Promise<string> {
    const langLabel = entry.languageTrack === 'de' ? '德语' : '英语';
    const termDisplay =
      entry.deArticle ? `${entry.deArticle} ${entry.term}` : entry.term;

    const prompt = `请用简洁清晰的中文讲解这个${langLabel}词条（150字以内），重点说明常见用法搭配、语法注意事项或易混词对比：\n词条：${termDisplay}\n释义：${entry.meaning}\n${entry.dePlural ? `复数：${entry.dePlural}\n` : ''}${entry.deVerbForms ? `三态：${entry.deVerbForms}\n` : ''}${entry.exampleSentence ? `例句：${entry.exampleSentence}` : ''}`;

    const text = (await this.requestCompletion(config, prompt, false)).trim();
    if (!text) {
      throw new Error('AI 未返回有效讲解内容');
    }
    return text;
  }

  private async requestCompletion(
    config: AiConfig,
    prompt: string,
    jsonMode: boolean
  ): Promise<string> {
    const apiKey = config.apiKey.trim();
    if (!apiKey) {
      throw new Error('尚未配置 AI API Key，请前往设置页填写后再试（不影响离线使用）');
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), AI_TIMEOUT_MS);

    try {
      if (config.provider === 'gemini') {
        const model = config.model.trim() || DEFAULT_GEMINI_MODEL;
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
          model
        )}:generateContent?key=${encodeURIComponent(apiKey)}`;

        const response = await this.httpFetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            ...(jsonMode
              ? { generationConfig: { responseMimeType: 'application/json' } }
              : {}),
          }),
          signal: controller.signal,
        });

        if (!response.ok) {
          throw new Error(mapHttpError(response.status));
        }

        const payload = JSON.parse(await response.text()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        const text = payload.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
        if (!text) {
          throw new Error('Gemini 未返回有效文本');
        }
        return text;
      }

      const baseUrl = (config.baseUrl.trim() || DEFAULT_OPENAI_BASE_URL).replace(/\/+$/, '');
      const model = config.model.trim() || DEFAULT_OPENAI_MODEL;
      const response = await this.httpFetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          messages: [
            {
              role: 'system',
              content: '你是精炼、准确的英德双语学习助手。',
            },
            { role: 'user', content: prompt },
          ],
          temperature: 0.3,
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        throw new Error(mapHttpError(response.status));
      }

      const payload = JSON.parse(await response.text()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const text = payload.choices?.[0]?.message?.content ?? '';
      if (!text) {
        throw new Error('AI 接口未返回有效文本');
      }
      return text;
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        throw new Error('AI 请求超时，请检查网络或稍后再试');
      }
      if (err instanceof Error) {
        throw err;
      }
      throw new Error('网络异常，无法连接 AI 服务');
    } finally {
      clearTimeout(timer);
    }
  }
}

function mapHttpError(status: number): string {
  if (status === 401 || status === 403) {
    return 'AI API Key 无效或无权限（401/403），请检查设置';
  }
  if (status === 429) {
    return 'AI 请求额度受限或过于频繁（429），请稍后再试';
  }
  return `AI 服务返回异常状态码（${status}）`;
}
