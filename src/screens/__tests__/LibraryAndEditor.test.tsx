import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { EnlsService } from '../../domain/enlsService';
import { NodeSqliteAdapter } from '../../test-utils/nodeSqliteAdapter';
import { EntryEditorScreen } from '../EntryEditorScreen';
import { LibraryScreen } from '../LibraryScreen';

describe('LibraryScreen & EntryEditorScreen', () => {
  let db: NodeSqliteAdapter;
  let service: EnlsService;

  beforeEach(() => {
    db = new NodeSqliteAdapter(':memory:');
    service = new EnlsService(db);
  });

  afterEach(() => {
    db.close();
  });

  it('creates a new German entry with GermanCharBar and filters it in LibraryScreen', async () => {
    const onSaved = jest.fn();
    const { getByTestId } = await render(
      <EntryEditorScreen
        service={service}
        languageTrack="de"
        onSaved={onSaved}
        onCancel={jest.fn()}
      />
    );

    await waitFor(() => {
      expect(getByTestId('editor-deck-chip-starter-de-a1')).toBeTruthy();
    });

    await fireEvent.changeText(getByTestId('editor-term-input'), 'B');
    await fireEvent.press(getByTestId('german-char-btn-ü'));
    await fireEvent.changeText(
      getByTestId('editor-term-input'),
      `${getByTestId('editor-term-input').props.value}ro`
    );
    await fireEvent.changeText(getByTestId('editor-meaning-input'), '办公室');
    await fireEvent.press(getByTestId('editor-article-das'));
    await fireEvent.changeText(getByTestId('editor-tags-input'), '工作, 办公');
    await fireEvent.press(getByTestId('editor-save-button'));

    await waitFor(() => {
      expect(onSaved).toHaveBeenCalledTimes(1);
    });

    const lib = await render(
      <LibraryScreen
        service={service}
        languageTrack="de"
        onBack={jest.fn()}
        onAddEntry={jest.fn()}
        onEditEntry={jest.fn()}
      />
    );

    await waitFor(() => {
      expect(lib.getByText('das Büro')).toBeTruthy();
    });

    await fireEvent.changeText(lib.getByTestId('library-search-input'), '办公室');
    await waitFor(() => {
      expect(lib.getByText('das Büro')).toBeTruthy();
      expect(lib.queryByText('der Apfel')).toBeNull();
    });
  });

  it('imports entries from a picked CSV payload and displays the import report', async () => {
    const mockPick = jest.fn(async () => ({
      format: 'csv' as const,
      fileName: 'words.csv',
      content: 'term,meaning,deArticle\nLampe,台灯,die\n,invalid,',
    }));

    const { getByTestId, getByText } = await render(
      <LibraryScreen
        service={service}
        languageTrack="de"
        onBack={jest.fn()}
        onAddEntry={jest.fn()}
        onEditEntry={jest.fn()}
        onPickImportFile={mockPick}
      />
    );

    await waitFor(() => {
      expect(getByTestId('library-import-button')).toBeTruthy();
    });

    await fireEvent.press(getByTestId('library-import-button'));

    await waitFor(() => {
      expect(getByTestId('import-report-banner')).toBeTruthy();
    });
    expect(getByText('导入完成：成功 1 条，跳过 1 条')).toBeTruthy();
    expect(getByText('die Lampe')).toBeTruthy();
  });
});
