import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { BackHandler } from 'react-native';
import { AppShell } from '../../AppShell';
import { EnlsService } from '../../domain/enlsService';
import { NodeSqliteAdapter } from '../../test-utils/nodeSqliteAdapter';

jest.mock('react-native-safe-area-context', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  return {
    SafeAreaProvider: ({ children }: { children: React.ReactNode }) =>
      ReactActual.createElement(View, null, children),
    SafeAreaView: ({ children, ...props }: { children: React.ReactNode }) =>
      ReactActual.createElement(View, props, children),
  };
});

describe('AppShell Android BackHandler & SafeArea', () => {
  let db: NodeSqliteAdapter;
  let service: EnlsService;
  let listeners: Array<() => boolean>;
  let addListenerSpy: jest.SpyInstance;

  beforeEach(() => {
    db = new NodeSqliteAdapter(':memory:');
    service = new EnlsService(db);
    listeners = [];
    addListenerSpy = jest
      .spyOn(BackHandler, 'addEventListener')
      .mockImplementation((_eventName, handler) => {
        listeners.push(handler as () => boolean);
        return {
          remove: () => {
            listeners = listeners.filter((fn) => fn !== handler);
          },
        };
      });
  });

  afterEach(() => {
    addListenerSpy.mockRestore();
    db.close();
  });

  const triggerSystemBack = () => {
    const latest = listeners[listeners.length - 1];
    return latest ? latest() : false;
  };

  it('intercepts Android system back gesture on sub-screens and allows exit on home', async () => {
    const { getByTestId, getByText } = await render(<AppShell service={service} />);

    await waitFor(() => {
      expect(getByText('德语 A1 核心示例')).toBeTruthy();
    });
    expect(getByTestId('app-safe-area-root')).toBeTruthy();

    // On home screen -> does not intercept back (returns false so Android exits)
    expect(triggerSystemBack()).toBe(false);

    // Navigate to ReviewScreen -> back returns true and goes back to home
    await fireEvent.press(getByTestId('start-review-button'));
    await waitFor(() => {
      expect(getByTestId('review-queue-counter')).toBeTruthy();
    });

    let handled = false;
    await act(async () => {
      handled = triggerSystemBack();
    });
    expect(handled).toBe(true);
    await waitFor(() => {
      expect(getByTestId('start-review-button')).toBeTruthy();
    });

    // Navigate Home -> Library -> Editor -> back returns to Library -> back returns to Home
    await fireEvent.press(getByTestId('open-library-button'));
    await waitFor(() => {
      expect(getByTestId('library-add-entry-button')).toBeTruthy();
    });

    await fireEvent.press(getByTestId('library-add-entry-button'));
    await waitFor(() => {
      expect(getByTestId('editor-save-button')).toBeTruthy();
    });

    await act(async () => {
      handled = triggerSystemBack();
    });
    expect(handled).toBe(true);
    await waitFor(() => {
      expect(getByTestId('library-search-input')).toBeTruthy();
    });

    await act(async () => {
      handled = triggerSystemBack();
    });
    expect(handled).toBe(true);
    await waitFor(() => {
      expect(getByTestId('start-review-button')).toBeTruthy();
    });
  });
});
