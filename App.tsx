import { StatusBar } from 'expo-status-bar';
import React, { useMemo, useState } from 'react';
import { SafeAreaView, StyleSheet } from 'react-native';
import { ExpoTtsAdapter } from './src/audio/expoTtsAdapter';
import { EnlsService } from './src/domain/enlsService';
import { systemClock } from './src/domain/ports';
import { LanguageTrack } from './src/domain/types';
import { HomeScreen } from './src/screens/HomeScreen';
import { ReviewScreen } from './src/screens/ReviewScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';
import { ExpoSqliteAdapter } from './src/storage/expoSqliteAdapter';
import { COLORS } from './src/theme/colors';

type ActiveRoute =
  | { screen: 'home'; track: LanguageTrack; refreshKey: number }
  | { screen: 'review'; track: LanguageTrack; deckId?: string }
  | { screen: 'settings'; track: LanguageTrack };

export default function App() {
  const service = useMemo(
    () => new EnlsService(new ExpoSqliteAdapter('enls.db'), systemClock, new ExpoTtsAdapter()),
    []
  );
  const [route, setRoute] = useState<ActiveRoute>({
    screen: 'home',
    track: 'de',
    refreshKey: 0,
  });

  const goHome = (track: LanguageTrack) =>
    setRoute({ screen: 'home', track, refreshKey: Date.now() });

  return (
    <SafeAreaView style={styles.root}>
      <StatusBar style="dark" />
      {route.screen === 'home' ? (
        <HomeScreen
          key={`${route.track}-${route.refreshKey}`}
          service={service}
          initialTrack={route.track}
          onStartReview={(track, deckId) => setRoute({ screen: 'review', track, deckId })}
          onOpenSettings={() => setRoute({ screen: 'settings', track: route.track })}
        />
      ) : route.screen === 'review' ? (
        <ReviewScreen
          service={service}
          languageTrack={route.track}
          deckId={route.deckId}
          onFinish={() => goHome(route.track)}
        />
      ) : (
        <SettingsScreen service={service} onBack={() => goHome(route.track)} />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.surface,
  },
});
