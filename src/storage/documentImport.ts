import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { ImportFormat } from '../domain/types';

export interface PickedImportPayload {
  format: ImportFormat;
  fileName: string;
  content: string;
}

export async function pickAndReadImportFile(): Promise<PickedImportPayload | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: ['text/csv', 'text/comma-separated-values', 'application/json', 'text/plain'],
    copyToCacheDirectory: true,
    multiple: false,
  });

  if (result.canceled || !result.assets || result.assets.length === 0) {
    return null;
  }

  const asset = result.assets[0];
  const fileName = asset.name || 'import.csv';
  const lower = fileName.toLowerCase();
  const format: ImportFormat =
    lower.endsWith('.json') || asset.mimeType === 'application/json' ? 'json' : 'csv';

  const file = new File(asset.uri);
  const content = await file.text();

  return {
    format,
    fileName,
    content,
  };
}
