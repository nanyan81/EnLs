import { EnlsService } from '../enlsService';
import { HttpFetchPort, InMemorySecretStorage, noopTts, systemClock } from '../ports';
import { NodeSqliteAdapter } from '../../test-utils/nodeSqliteAdapter';

describe('BYOK AI integration (Ticket 7)', () => {
  let db: NodeSqliteAdapter;
  let secrets: InMemorySecretStorage;

  beforeEach(() => {
    db = new NodeSqliteAdapter(':memory:');
    secrets = new InMemorySecretStorage();
  });

  afterEach(() => {
    db.close();
  });

  it('autocompletes German entry via Gemini and explains entry via OpenAI-compatible endpoint', async () => {
    const fakeFetch: HttpFetchPort = jest
      .fn()
      // 1st call: Gemini autocomplete
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        text: async () =>
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: '```json\n{"meaning":"窗户","deArticle":"das","dePlural":"die Fenster","deVerbForms":"","exampleSentence":"Öffne bitte das Fenster.","exampleTranslation":"请打开窗户。","bridgeTerm":"window","notes":"中性名词","tags":["家居","A1"]}\n```',
                    },
                  ],
                },
              },
            ],
          }),
      })
      // 2nd call: OpenAI-compatible explain
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        text: async () =>
          JSON.stringify({
            choices: [
              {
                message: {
                  content: 'das Fenster 为中性名词，复数与单数同形（die Fenster）。',
                },
              },
            ],
          }),
      });

    const service = new EnlsService(db, systemClock, noopTts, secrets, fakeFetch);
    await service.initialize();

    await service.updateAiConfig({
      provider: 'gemini',
      baseUrl: 'https://api.openai.com/v1',
      model: 'gemini-2.5-flash',
      apiKey: 'gem-secret-key',
    });

    const completed = await service.aiAutocompleteEntry('de', 'Fenster');
    expect(completed.meaning).toBe('窗户');
    expect(completed.deArticle).toBe('das');
    expect(completed.dePlural).toBe('die Fenster');
    expect(completed.tags).toEqual(['家居', 'A1']);

    await service.updateAiConfig({
      provider: 'openai-compatible',
      baseUrl: 'https://example.proxy/v1',
      model: 'gpt-4o-mini',
      apiKey: 'oa-secret-key',
    });

    const entries = await service.listEntries('de');
    const explanation = await service.aiExplainEntry(entries[0]);
    expect(explanation).toContain('das Fenster');
    expect(await secrets.getSecret('enls_ai_api_key')).toBe('oa-secret-key');
  });

  it('degrades gracefully when API key is missing, auth fails, or JSON is malformed', async () => {
    const fakeFetch: HttpFetchPort = jest
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 401,
        text: async () => 'Unauthorized',
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        text: async () =>
          JSON.stringify({
            candidates: [{ content: { parts: [{ text: 'not valid json' }] } }],
          }),
      });

    const service = new EnlsService(db, systemClock, noopTts, secrets, fakeFetch);
    await service.initialize();

    // Missing API key
    await expect(service.aiAutocompleteEntry('de', 'Apfel')).rejects.toThrow('尚未配置 AI API Key');

    // Configure key -> 401 error
    await service.updateAiConfig({
      provider: 'gemini',
      baseUrl: '',
      model: 'gemini-2.5-flash',
      apiKey: 'bad-key',
    });
    const entries = await service.listEntries('de');
    await expect(service.aiExplainEntry(entries[0])).rejects.toThrow('401/403');

    // Malformed JSON from model
    await expect(service.aiAutocompleteEntry('de', 'Apfel')).rejects.toThrow('无法解析为结构化词条');
  });
});
