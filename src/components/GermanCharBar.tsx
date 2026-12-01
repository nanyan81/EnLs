import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { COLORS } from '../theme/colors';

export const GERMAN_SPECIAL_CHARS = ['ä', 'ö', 'ü', 'ß', 'Ä', 'Ö', 'Ü'] as const;

export interface GermanCharBarProps {
  onInsert: (char: string) => void;
}

export function GermanCharBar({ onInsert }: GermanCharBarProps) {
  return (
    <View testID="german-char-bar" style={styles.container}>
      {GERMAN_SPECIAL_CHARS.map((ch) => (
        <Pressable
          key={ch}
          testID={`german-char-btn-${ch}`}
          style={({ pressed }) => [styles.keyButton, pressed && styles.pressed]}
          onPress={() => onInsert(ch)}
        >
          <Text style={styles.keyText}>{ch}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 6,
    marginTop: 10,
  },
  keyButton: {
    flex: 1,
    backgroundColor: COLORS.surfaceMuted,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 8,
    paddingVertical: 10,
    alignItems: 'center',
  },
  keyText: {
    fontSize: 16,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  pressed: {
    opacity: 0.7,
  },
});
