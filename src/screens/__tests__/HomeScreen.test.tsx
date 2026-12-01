import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { EnlsService } from '../../domain/enlsService';
import { NodeSqliteAdapter } from '../../test-utils/nodeSqliteAdapter';
import { HomeScreen } from '../HomeScreen';

describe('HomeScreen', () => {
  let db: NodeSqliteAdapter;
  let service: EnlsService;

  beforeEach(() => {
    db = new NodeSqliteAdapter(':memory:');
    service = new EnlsService(db);
  });

  afterEach(() => {
    db.close();
  });

  it('switches Language Track between German and English and updates decks and counts', async () => {
    const { getByTestId, getByText, queryByText } = await render(<HomeScreen service={service} />);

    await waitFor(() => {
      expect(getByText('德语 A1 核心示例')).toBeTruthy();
    });
    expect(getByTestId('due-count-value').props.children).toBe(0);
    expect(getByTestId('new-remaining-value').props.children).toBe(20);
    expect(queryByText('英语高频核心示例')).toBeNull();

    await fireEvent.press(getByTestId('track-switch-en'));

    await waitFor(() => {
      expect(getByText('英语高频核心示例')).toBeTruthy();
    });
    expect(queryByText('德语 A1 核心示例')).toBeNull();
    expect(getByTestId('swipeable-stats-card')).toBeTruthy();
    expect(getByTestId('stats-bar-chart-page')).toBeTruthy();
    expect(getByTestId('stats-heatmap-page')).toBeTruthy();
  });
});
