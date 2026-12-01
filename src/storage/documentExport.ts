import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

export async function shareBackupJsonFile(jsonContent: string, fileName: string): Promise<void> {
  const file = new File(Paths.cache, fileName);
  file.write(jsonContent);

  const canShare = await Sharing.isAvailableAsync();
  if (!canShare) {
    throw new Error('当前设备不支持系统文件分享');
  }

  await Sharing.shareAsync(file.uri, {
    mimeType: 'application/json',
    dialogTitle: '导出 EnLS 学习备份',
  });
}
