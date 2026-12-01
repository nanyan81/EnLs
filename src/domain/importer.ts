import { DeArticle, EntryDraftInput, ImportFormat, LanguageTrack } from './types';

export interface ParsedImportBatch {
  validEntries: Omit<EntryDraftInput, 'languageTrack' | 'deckId'>[];
  skippedCount: number;
  errors: string[];
}

function stripBom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

function parseArticle(raw: unknown): DeArticle | null {
  if (typeof raw !== 'string') return null;
  const norm = raw.trim().toLowerCase();
  if (norm === 'der' || norm === 'die' || norm === 'das') {
    return norm;
  }
  return null;
}

function parseTags(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.map((t) => String(t).trim()).filter(Boolean);
  }
  if (typeof raw === 'string') {
    return raw
      .split(/[,，;；]/)
      .map((t) => t.trim())
      .filter(Boolean);
  }
  return [];
}

function parseCsvRows(rawText: string): string[][] {
  const text = stripBom(rawText);
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
      i += 1;
    } else if (ch === '\n' || ch === '\r') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows;
}

function normalizeRecord(
  record: Record<string, unknown>,
  rowLabel: string,
  track: LanguageTrack
): { entry?: Omit<EntryDraftInput, 'languageTrack' | 'deckId'>; error?: string } {
  const term = typeof record.term === 'string' ? record.term.trim() : '';
  const meaning = typeof record.meaning === 'string' ? record.meaning.trim() : '';

  if (!term || !meaning) {
    return { error: `${rowLabel}：缺少必填字段 term 或 meaning` };
  }

  const str = (key: string, fallbackKey?: string): string => {
    const val = record[key] ?? (fallbackKey ? record[fallbackKey] : undefined);
    return typeof val === 'string' ? val.trim() : '';
  };

  return {
    entry: {
      term,
      meaning,
      exampleSentence: str('exampleSentence', 'example'),
      exampleTranslation: str('exampleTranslation'),
      notes: str('notes'),
      bridgeTerm: str('bridgeTerm'),
      tags: parseTags(record.tags),
      deArticle: track === 'de' ? parseArticle(record.deArticle) : null,
      dePlural: track === 'de' ? str('dePlural') : '',
      deVerbForms: track === 'de' ? str('deVerbForms') : '',
      enIpa: track === 'en' ? str('enIpa') : '',
      enPos: track === 'en' ? str('enPos') : '',
    },
  };
}

export function parseImportPayload(
  format: ImportFormat,
  rawText: string,
  track: LanguageTrack
): ParsedImportBatch {
  const cleanText = stripBom(rawText).trim();
  if (!cleanText) {
    return { validEntries: [], skippedCount: 0, errors: ['文件内容为空'] };
  }

  if (format === 'json') {
    let parsed: unknown;
    try {
      parsed = JSON.parse(cleanText);
    } catch {
      return { validEntries: [], skippedCount: 0, errors: ['JSON 格式无效，无法解析'] };
    }

    const items = Array.isArray(parsed)
      ? parsed
      : parsed && typeof parsed === 'object' && Array.isArray((parsed as { entries?: unknown }).entries)
        ? (parsed as { entries: unknown[] }).entries
        : null;

    if (!items) {
      return {
        validEntries: [],
        skippedCount: 0,
        errors: ['JSON 需为词条数组或包含 entries 数组的对象'],
      };
    }

    const validEntries: Omit<EntryDraftInput, 'languageTrack' | 'deckId'>[] = [];
    const errors: string[] = [];
    let skippedCount = 0;

    items.forEach((item, index) => {
      if (!item || typeof item !== 'object' || Array.isArray(item)) {
        skippedCount += 1;
        errors.push(`第 ${index + 1} 项：不是有效的词条对象`);
        return;
      }
      const res = normalizeRecord(item as Record<string, unknown>, `第 ${index + 1} 项`, track);
      if (res.entry) {
        validEntries.push(res.entry);
      } else {
        skippedCount += 1;
        if (res.error) errors.push(res.error);
      }
    });

    return { validEntries, skippedCount, errors };
  }

  // CSV format
  const rows = parseCsvRows(cleanText).filter((r) => r.some((cell) => cell.trim() !== ''));
  if (rows.length < 2) {
    return {
      validEntries: [],
      skippedCount: 0,
      errors: ['CSV 至少需要表头行和一行数据'],
    };
  }

  const headers = rows[0].map((h) => h.trim());
  const headerMap = new Map<string, number>();
  headers.forEach((h, idx) => {
    headerMap.set(h.toLowerCase(), idx);
  });

  if (!headerMap.has('term') || !headerMap.has('meaning')) {
    return {
      validEntries: [],
      skippedCount: 0,
      errors: ['CSV 表头必须包含 term 和 meaning 列'],
    };
  }

  const canonicalKeys = [
    'term',
    'meaning',
    'exampleSentence',
    'example',
    'exampleTranslation',
    'notes',
    'bridgeTerm',
    'tags',
    'deArticle',
    'dePlural',
    'deVerbForms',
    'enIpa',
    'enPos',
  ];

  const validEntries: Omit<EntryDraftInput, 'languageTrack' | 'deckId'>[] = [];
  const errors: string[] = [];
  let skippedCount = 0;

  for (let i = 1; i < rows.length; i += 1) {
    const cells = rows[i];
    const record: Record<string, string> = {};
    for (const key of canonicalKeys) {
      const colIdx = headerMap.get(key.toLowerCase());
      if (colIdx !== undefined && colIdx < cells.length) {
        record[key] = cells[colIdx];
      }
    }
    const res = normalizeRecord(record, `第 ${i + 1} 行`, track);
    if (res.entry) {
      validEntries.push(res.entry);
    } else {
      skippedCount += 1;
      if (res.error) errors.push(res.error);
    }
  }

  return { validEntries, skippedCount, errors };
}
