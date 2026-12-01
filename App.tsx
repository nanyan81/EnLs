import { StatusBar } from 'expo-status-bar';
import React, { useMemo } from 'react';
import { SafeAreaView, StyleSheet } from 'react-native';
import { EnlsService } from './src/domain/enlsService';
import { HomeScreen } from './src/screens/HomeScreen';
import { ExpoSqliteAdapter } from './src/storage/expoSqliteAdapter';
import { COLORS } from './src/theme/colors';

export default function App() {
  const service = useMemo(() => new EnlsService(new ExpoSqliteAdapter('enls.db')), []);

  return (
    <SafeAreaView style={styles.root}>
      <StatusBar style="dark" />
      <HomeScreen service={service} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.surface,
  },
});
