import { StatusBar } from 'expo-status-bar';
import React, { useMemo, useState } from 'react';
import { SafeAreaView, StyleSheet } from 'react-native';
import { EnlsService } from './src/domain/enlsService';
import { LanguageTrack } from './src/domain/types';
import { HomeScreen } from './src/screens/HomeScreen';
import { ReviewScreen } from './src/screens/ReviewScreen';
import { ExpoSqliteAdapter } from './src/storage/expoSqliteAdapter';
import { COLORS } from './src/theme/colors';

type ActiveRoute =
  | { screen: 'home'; track: LanguageTrack; refreshKey: number }
  | { screen: 'review'; track: LanguageTrack; deckId?: string };

export default function App() {
  const service = useMemo(() => new EnlsService(new ExpoSqliteAdapter('enls.db')), []);
  const [route, setRoute] = useState<ActiveRoute>({
    screen: 'home',
    track: 'de',
    refreshKey: 0,
  });

  return (
    <SafeAreaView style={styles.root}>
      <StatusBar style="dark" />
      {route.screen === 'home' ? (
        <HomeScreen
          key={`${route.track}-${route.refreshKey}`}
          service={service}
          initialTrack={route.track}
          onStartReview={(track, deckId) => setRoute({ screen: 'review', track, deckId })}
        />
      ) : (
        <ReviewScreen
          service={service}
          languageTrack={route.track}
          deckId={route.deckId}
          onFinish={() =>
            setRoute((prev) => ({
              screen: 'home',
              track: prev.track,
              refreshKey: prev.screen === 'home' ? prev.refreshKey + 1 : Date.now(),
            }))
          }
        />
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
