import React, { useMemo } from 'react';
import { AppShell } from './src/AppShell';
import { ExpoTtsAdapter } from './src/audio/expoTtsAdapter';
import { EnlsService } from './src/domain/enlsService';
import { systemClock } from './src/domain/ports';
import { ExpoSecureStoreAdapter } from './src/storage/expoSecureStoreAdapter';
import { ExpoSqliteAdapter } from './src/storage/expoSqliteAdapter';

export default function App() {
  const service = useMemo(
    () =>
      new EnlsService(
        new ExpoSqliteAdapter('enls.db'),
        systemClock,
        new ExpoTtsAdapter(),
        new ExpoSecureStoreAdapter()
      ),
    []
  );

  return <AppShell service={service} />;
}
