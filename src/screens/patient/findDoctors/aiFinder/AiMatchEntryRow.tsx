import React, { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { fontFamilies, useAppTheme } from '@app/ui';
import { aiPalette, withAlpha } from '../../../../components/ai/aiPalette';

interface AiMatchEntryRowProps {
  onPress: () => void;
}

/**
 * The way into AI Doctor Match from Find Doctors: one quiet row — the AI's
 * mark, what it is for in words, one chevron — so the directory below keeps
 * the screen. The words matter more than the mark: a patient who does not know
 * which doctor they need may not read a robot as "ask here".
 */
export const AiMatchEntryRow = memo<AiMatchEntryRowProps>(function AiMatchEntryRow({ onPress }) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const palette = aiPalette(theme);

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${t('findDoctors.ai.entryTitle')} ${t('findDoctors.ai.title')}`}
      style={({ pressed }) => [
        styles.row,
        {
          backgroundColor: theme.colors.surface,
          borderColor: withAlpha(theme.colors.primary, 0.2),
          boxShadow: `0px 4px 14px ${withAlpha(theme.colors.primary, 0.08)}`,
          opacity: pressed ? 0.94 : 1,
        },
      ]}
    >
      <View style={[styles.mark, { backgroundColor: palette.base, experimental_backgroundImage: palette.gradient }]}>
        <Icon name="robot-outline" size={22} color={palette.onGradient} />
        <View style={[styles.spark, { backgroundColor: palette.glow, borderColor: theme.colors.surface }]} />
      </View>
      <View style={styles.text}>
        <Text numberOfLines={2} style={[styles.title, { color: theme.colors.onSurface }]}>
          {t('findDoctors.ai.entryTitle')}
        </Text>
        <Text numberOfLines={2} style={[styles.subtitle, { color: theme.colors.onSurfaceVariant }]}>
          {t('findDoctors.ai.entrySubtitle')}
        </Text>
      </View>
      <Icon name="chevron-right" size={22} color={theme.colors.primary} />
    </Pressable>
  );
});

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 18,
    borderWidth: 1,
    paddingVertical: 12,
    paddingLeft: 12,
    paddingRight: 8,
  },
  mark: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  spark: {
    position: 'absolute',
    top: -3,
    right: -3,
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 2,
  },
  text: {
    flex: 1,
    gap: 2,
  },
  title: {
    fontFamily: fontFamilies.bold,
    fontSize: 15,
  },
  subtitle: {
    fontFamily: fontFamilies.regular,
    fontSize: 12.5,
    lineHeight: 17,
  },
});

export default AiMatchEntryRow;
