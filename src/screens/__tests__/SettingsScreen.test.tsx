import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { EnlsService } from '../../domain/enlsService';
import { NodeSqliteAdapter } from '../../test-utils/nodeSqliteAdapter';
import { SettingsScreen } from '../SettingsScreen';

describe('SettingsScreen', () => {
  let db: NodeSqliteAdapter;
  let service: EnlsService;

  beforeEach(() => {
    db = new NodeSqliteAdapter(':memory:');
    service = new EnlsService(db);
  });

  afterEach(() => {
    db.close();
  });

  it('persists daily new limit and autoPlayTts per Language Track', async () => {
    const onBack = jest.fn();
    const { getByTestId } = await render(<SettingsScreen service={service} onBack={onBack} />);

    await waitFor(() => {
      expect(getByTestId('settings-de-limit-input').props.value).toBe('20');
    });

    await fireEvent.changeText(getByTestId('settings-de-limit-input'), '12');
    await fireEvent(getByTestId('settings-de-autotts-switch'), 'valueChange', true);
    await fireEvent.press(getByTestId('settings-save-button'));

    await waitFor(() => {
      expect(getByTestId('settings-status-message')).toBeTruthy();
    });

    const deSettings = await service.getSettings('de');
    expect(deSettings.dailyNewLimit).toBe(12);
    expect(deSettings.autoPlayTts).toBe(true);

    const enSettings = await service.getSettings('en');
    expect(enSettings.dailyNewLimit).toBe(20);
    expect(enSettings.autoPlayTts).toBe(false);
  });

  it('exports JSON backup via one-tap button', async () => {
    const exportMock = jest.fn(async () => {});
    const { getByTestId } = await render(
      <SettingsScreen service={service} onBack={jest.fn()} onExportFile={exportMock} />
    );

    await waitFor(() => {
      expect(getByTestId('settings-export-backup-button')).toBeTruthy();
    });

    await fireEvent.press(getByTestId('settings-export-backup-button'));

    await waitFor(() => {
      expect(exportMock).toHaveBeenCalledTimes(1);
    });
    expect(getByTestId('settings-status-message').props.children).toContain('备份已导出');
  });

  it('restores JSON backup via one-tap button and shows restore summary', async () => {
    await service.initialize();
    const backupJson = await service.exportBackupJson();
    const pickBackupMock = jest.fn(async () => backupJson);

    const { getByTestId } = await render(
      <SettingsScreen
        service={service}
        onBack={jest.fn()}
        onPickBackupJson={pickBackupMock}
      />
    );

    await waitFor(() => {
      expect(getByTestId('settings-restore-backup-button')).toBeTruthy();
    });

    await fireEvent.press(getByTestId('settings-restore-backup-button'));

    await waitFor(() => {
      expect(getByTestId('settings-status-message').props.children).toContain('备份已恢复');
    });
    expect(pickBackupMock).toHaveBeenCalledTimes(1);
  });
});
