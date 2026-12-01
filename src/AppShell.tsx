import { StatusBar } from 'expo-status-bar';
import React, { useCallback, useEffect, useState } from 'react';
import { BackHandler, StyleSheet } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { EnlsService } from './domain/enlsService';
import { Entry, LanguageTrack } from './domain/types';
import { EntryEditorScreen } from './screens/EntryEditorScreen';
import { HomeScreen } from './screens/HomeScreen';
import { LibraryScreen } from './screens/LibraryScreen';
import { ReviewScreen } from './screens/ReviewScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { COLORS } from './theme/colors';

export type ActiveRoute =
  | { screen: 'home'; track: LanguageTrack; refreshKey: number }
  | { screen: 'review'; track: LanguageTrack; deckId?: string }
  | { screen: 'library'; track: LanguageTrack; refreshKey: number }
  | {
      screen: 'editor';
      track: LanguageTrack;
      entry?: Entry;
      returnTo: 'home' | 'library';
    }
  | { screen: 'settings'; track: LanguageTrack };

export interface AppShellProps {
  service: EnlsService;
}

export function AppShell({ service }: AppShellProps) {
  const [route, setRoute] = useState<ActiveRoute>({
    screen: 'home',
    track: 'de',
    refreshKey: 0,
  });

  const goHome = useCallback(
    (track: LanguageTrack) => setRoute({ screen: 'home', track, refreshKey: Date.now() }),
    []
  );

  const navigateBack = useCallback((): boolean => {
    if (route.screen === 'home') {
      return false;
    }
    if (route.screen === 'editor') {
      if (route.returnTo === 'library') {
        setRoute({ screen: 'library', track: route.track, refreshKey: Date.now() });
      } else {
        goHome(route.track);
      }
      return true;
    }
    goHome(route.track);
    return true;
  }, [route, goHome]);

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', navigateBack);
    return () => subscription.remove();
  }, [navigateBack]);

  return (
    <SafeAreaProvider>
      <SafeAreaView
        testID="app-safe-area-root"
        style={styles.root}
        edges={['top', 'bottom', 'left', 'right']}
      >
        <StatusBar style="dark" />
        {route.screen === 'home' ? (
          <HomeScreen
            key={`${route.track}-${route.refreshKey}`}
            service={service}
            initialTrack={route.track}
            onTrackChange={(track) =>
              setRoute((prev) => (prev.screen === 'home' ? { ...prev, track } : prev))
            }
            onStartReview={(track, deckId) => setRoute({ screen: 'review', track, deckId })}
            onQuickAdd={(track) => setRoute({ screen: 'editor', track, returnTo: 'home' })}
            onOpenLibrary={(track) =>
              setRoute({ screen: 'library', track, refreshKey: Date.now() })
            }
            onOpenSettings={() => setRoute({ screen: 'settings', track: route.track })}
          />
        ) : route.screen === 'review' ? (
          <ReviewScreen
            service={service}
            languageTrack={route.track}
            deckId={route.deckId}
            onFinish={() => goHome(route.track)}
          />
        ) : route.screen === 'library' ? (
          <LibraryScreen
            key={`${route.track}-${route.refreshKey}`}
            service={service}
            languageTrack={route.track}
            onBack={() => goHome(route.track)}
            onAddEntry={() =>
              setRoute({ screen: 'editor', track: route.track, returnTo: 'library' })
            }
            onEditEntry={(entry) =>
              setRoute({ screen: 'editor', track: route.track, entry, returnTo: 'library' })
            }
          />
        ) : route.screen === 'editor' ? (
          <EntryEditorScreen
            service={service}
            languageTrack={route.track}
            initialEntry={route.entry}
            onSaved={() =>
              route.returnTo === 'library'
                ? setRoute({ screen: 'library', track: route.track, refreshKey: Date.now() })
                : goHome(route.track)
            }
            onDeleted={() =>
              route.returnTo === 'library'
                ? setRoute({ screen: 'library', track: route.track, refreshKey: Date.now() })
                : goHome(route.track)
            }
            onCancel={() =>
              route.returnTo === 'library'
                ? setRoute({ screen: 'library', track: route.track, refreshKey: Date.now() })
                : goHome(route.track)
            }
          />
        ) : (
          <SettingsScreen service={service} onBack={() => goHome(route.track)} />
        )}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.surface,
  },
});
