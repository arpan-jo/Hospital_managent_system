import React, { memo, useState } from 'react';
import { Keyboard, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { fontFamilies, useAppTheme } from '@app/ui';
import ScreenHeader from '../../../../components/ScreenHeader';
import { aiPalette, withAlpha } from '../../../../components/ai/aiPalette';
import { TAB_BAR_CLEARANCE } from '../../../../navigation/tabBarLayout';
import { useFocusedStatusBar } from '../../../../hooks/useFocusedStatusBar';
import { useOpenDoctor } from '../useOpenDoctor';
import { AiFinderAnswer } from './AiFinderAnswer';
import { AiListeningRow, AiWorkingRow } from './AiFinderStatus';
import {
  AiFinderNotice,
  MIN_SYMPTOM_RECORDING_MS,
  useAiDoctorFinderViewModel,
} from './useAiDoctorFinderViewModel';

/**
 * AI Doctor Match, on a page of its own in the Find Doctors stack: a patient
 * who does not know which doctor they need says how they feel, and AI names
 * the specialist and puts forward doctors to book.
 *
 * A page rather than a sheet, so a doctor opened from the answer comes back to
 * the same answer — nothing is asked twice — and the keyboard, the microphone
 * and Android's Back behave as on any other screen. Once there is an answer,
 * the page is the answer; New search, at the top, starts again.
 */

/** The examples offered before anything is asked, in the order shown, each with its icon. */
const EXAMPLES = [
  { key: 'fever', icon: 'thermometer' },
  { key: 'chest', icon: 'heart-pulse' },
  { key: 'skin', icon: 'allergy' },
  { key: 'stomach', icon: 'stomach' },
  { key: 'back', icon: 'human' },
  { key: 'cough', icon: 'lungs' },
] as const;

/** Past this the box scrolls instead of growing. */
const INPUT_MAX_HEIGHT = 140;
const INPUT_MAX_LENGTH = 500;

/** Why the last ask came back with nothing — in the service's words when it gave any. */
const NoticeBanner = memo<{ notice: AiFinderNotice; message: string }>(function NoticeBanner({
  notice,
  message,
}) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const color = theme.colors.onErrorContainer;

  return (
    <View
      style={[styles.notice, { backgroundColor: theme.colors.errorContainer }]}
      accessibilityLiveRegion="polite"
    >
      <Icon name="alert-circle-outline" size={18} color={color} />
      <Text selectable style={[styles.noticeText, { color }]}>
        {message || t(`findDoctors.ai.notices.${notice}`)}
      </Text>
    </View>
  );
});

export const AiDoctorMatchScreen = () => {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const openDoctor = useOpenDoctor();
  const [isFocused, setIsFocused] = useState(false);

  useFocusedStatusBar(theme.dark ? 'light-content' : 'dark-content');

  const {
    input,
    setInput,
    phase,
    match,
    asked,
    notice,
    noticeMessage,
    submit,
    startVoice,
    stopVoice,
    cancelVoice,
    cancelAsk,
    reset,
    recordingMs,
    recordingLevels,
    isRecordingSilent,
    isAudioPlaying,
    toggleAudio,
  } = useAiDoctorFinderViewModel();

  const palette = aiPalette(theme);
  const isBusy = phase !== 'idle';
  const canSend = Boolean(input.trim()) && !isBusy;
  const showAnswer = Boolean(match) && !isBusy;

  // Sending or speaking swaps the text box for the working or listening row, so
  // the keyboard goes with it — as the keyboard's own Search key already does.
  // The box is gone before its blur arrives, so it is marked unfocused here.
  const putKeyboardAway = () => {
    Keyboard.dismiss();
    setIsFocused(false);
  };
  const send = (text?: string) => {
    putKeyboardAway();
    submit(text);
  };
  const listen = () => {
    putKeyboardAway();
    startVoice();
  };

  const newSearch = showAnswer ? (
    <Pressable
      onPress={reset}
      hitSlop={6}
      accessibilityRole="button"
      style={[styles.newSearch, { backgroundColor: theme.colors.primaryContainer }]}
    >
      <Icon name="plus" size={16} color={theme.colors.onPrimaryContainer} />
      <Text style={[styles.newSearchText, { color: theme.colors.onPrimaryContainer }]}>
        {t('findDoctors.ai.newSearch')}
      </Text>
    </Pressable>
  ) : null;

  return (
    <SafeAreaView
      edges={['top', 'left', 'right']}
      style={[styles.container, { backgroundColor: theme.colors.background }]}
    >
      <ScreenHeader title={t('findDoctors.ai.title')} leading="back" right={newSearch} />

      <ScrollView
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: insets.bottom + TAB_BAR_CLEARANCE },
        ]}
      >
        {showAnswer && match ? (
          <AiFinderAnswer
            asked={asked}
            match={match}
            onOpenDoctor={openDoctor}
            isAudioPlaying={isAudioPlaying}
            onToggleAudio={toggleAudio}
          />
        ) : (
          <>
            <View style={styles.intro}>
              <View style={[styles.mark, { backgroundColor: palette.base, experimental_backgroundImage: palette.gradient }]}>
                <Icon name="robot-outline" size={28} color={palette.onGradient} />
                <View style={[styles.spark, { backgroundColor: palette.glow, borderColor: theme.colors.background }]}>
                  <Icon name="creation" size={10} color={theme.colors.secondary} />
                </View>
              </View>
              <View style={styles.introText}>
                <Text accessibilityRole="header" style={[styles.introTitle, { color: theme.colors.onSurface }]}>
                  {t('findDoctors.ai.pageTitle')}
                </Text>
                <Text style={[styles.introSubtitle, { color: theme.colors.onSurfaceVariant }]}>
                  {t('findDoctors.ai.pageSubtitle')}
                </Text>
              </View>
            </View>

            <View
              style={[
                styles.askCard,
                {
                  backgroundColor: theme.colors.surface,
                  borderColor: isFocused ? theme.colors.primary : withAlpha(theme.colors.primary, 0.18),
                  boxShadow: `0px 6px 18px ${withAlpha(theme.colors.primary, 0.1)}`,
                },
              ]}
            >
              {phase === 'recording' ? (
                <AiListeningRow
                  elapsedMs={recordingMs}
                  levels={recordingLevels}
                  isSilent={isRecordingSilent}
                  canStop={recordingMs >= MIN_SYMPTOM_RECORDING_MS}
                  onCancel={cancelVoice}
                  onStop={stopVoice}
                />
              ) : isBusy ? (
                <AiWorkingRow isTranscribing={phase === 'transcribing'} onCancel={cancelAsk} />
              ) : (
                <>
                  <TextInput
                    value={input}
                    onChangeText={setInput}
                    onFocus={() => setIsFocused(true)}
                    onBlur={() => setIsFocused(false)}
                    onSubmitEditing={() => send()}
                    placeholder={t('findDoctors.ai.placeholder')}
                    placeholderTextColor={theme.colors.onSurfaceVariant}
                    selectionColor={theme.colors.primary}
                    multiline
                    submitBehavior="blurAndSubmit"
                    returnKeyType="search"
                    maxLength={INPUT_MAX_LENGTH}
                    style={[styles.input, { color: theme.colors.onSurface }]}
                  />
                  <View style={styles.askActions}>
                    <Pressable
                      onPress={listen}
                      accessibilityRole="button"
                      accessibilityLabel={t('findDoctors.ai.speak')}
                      style={({ pressed }) => [
                        styles.actionButton,
                        styles.speakButton,
                        {
                          backgroundColor: theme.colors.primaryContainer,
                          borderColor: withAlpha(theme.colors.primary, 0.25),
                          opacity: pressed ? 0.85 : 1,
                        },
                      ]}
                    >
                      <Icon name="microphone" size={20} color={theme.colors.onPrimaryContainer} />
                      <Text numberOfLines={1} style={[styles.actionText, { color: theme.colors.onPrimaryContainer }]}>
                        {t('findDoctors.ai.speakButton')}
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={() => send()}
                      disabled={!canSend}
                      accessibilityRole="button"
                      accessibilityState={{ disabled: !canSend }}
                      style={({ pressed }) => [
                        styles.actionButton,
                        styles.sendButton,
                        canSend
                          ? {
                              backgroundColor: palette.base,
                              experimental_backgroundImage: palette.gradient,
                              boxShadow: palette.glowShadow,
                              opacity: pressed ? 0.9 : 1,
                            }
                          : { backgroundColor: withAlpha(theme.colors.onSurface, 0.08) },
                      ]}
                    >
                      <Icon
                        name="magnify"
                        size={20}
                        color={canSend ? palette.onGradient : theme.colors.onSurfaceVariant}
                      />
                      <Text
                        numberOfLines={1}
                        style={[
                          styles.actionText,
                          { color: canSend ? palette.onGradient : theme.colors.onSurfaceVariant },
                        ]}
                      >
                        {t('findDoctors.ai.send')}
                      </Text>
                    </Pressable>
                  </View>
                </>
              )}
            </View>

            {notice && !isBusy ? <NoticeBanner notice={notice} message={noticeMessage} /> : null}

            {!isBusy ? (
              <>
                <Text style={[styles.startWith, { color: theme.colors.onSurfaceVariant }]}>
                  {t('findDoctors.ai.startWith')}
                </Text>
                <View style={styles.examples}>
                  {EXAMPLES.map(({ key, icon }) => {
                    const example = t(`findDoctors.ai.examples.${key}`);
                    return (
                      <Pressable
                        key={key}
                        onPress={() => send(example)}
                        accessibilityRole="button"
                        style={({ pressed }) => [
                          styles.example,
                          {
                            backgroundColor: theme.colors.surface,
                            borderColor: theme.colors.outlineVariant,
                            opacity: pressed ? 0.85 : 1,
                          },
                        ]}
                      >
                        <View style={[styles.exampleIcon, { backgroundColor: theme.colors.primaryContainer }]}>
                          <Icon name={icon} size={17} color={palette.accent} />
                        </View>
                        <Text numberOfLines={2} style={[styles.exampleText, { color: theme.colors.onSurface }]}>
                          {example}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </>
            ) : null}
          </>
        )}

        <View style={[styles.disclaimer, { backgroundColor: theme.colors.surfaceVariant }]}>
          <Icon name="shield-check-outline" size={16} color={theme.colors.onSurfaceVariant} />
          <Text style={[styles.disclaimerText, { color: theme.colors.onSurfaceVariant }]}>
            {t('findDoctors.ai.disclaimer')}
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 8,
  },
  newSearch: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: 999,
    paddingLeft: 10,
    paddingRight: 12,
    paddingVertical: 8,
  },
  newSearchText: {
    fontFamily: fontFamilies.semibold,
    fontSize: 13,
  },
  intro: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 4,
    marginTop: 6,
  },
  mark: {
    width: 54,
    height: 54,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  spark: {
    position: 'absolute',
    top: -4,
    right: -4,
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  introText: {
    flex: 1,
    gap: 4,
  },
  introTitle: {
    fontFamily: fontFamilies.bold,
    fontSize: 21,
  },
  introSubtitle: {
    fontFamily: fontFamilies.regular,
    fontSize: 13.5,
    lineHeight: 19,
  },
  askCard: {
    marginTop: 20,
    borderRadius: 20,
    borderWidth: 1.5,
    padding: 14,
  },
  input: {
    minHeight: 84,
    maxHeight: INPUT_MAX_HEIGHT,
    fontFamily: fontFamilies.regular,
    fontSize: 15,
    lineHeight: 21,
    paddingTop: 0,
    paddingBottom: 0,
    paddingHorizontal: 2,
    textAlignVertical: 'top',
  },
  askActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 12,
  },
  actionButton: {
    height: 46,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 10,
  },
  speakButton: {
    flex: 1,
    borderWidth: 1.5,
  },
  sendButton: {
    flex: 1.4,
  },
  actionText: {
    fontFamily: fontFamilies.semibold,
    fontSize: 14,
    flexShrink: 1,
  },
  notice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginTop: 12,
  },
  noticeText: {
    flex: 1,
    fontFamily: fontFamilies.medium,
    fontSize: 12.5,
    lineHeight: 17,
  },
  startWith: {
    fontFamily: fontFamilies.semibold,
    fontSize: 13,
    marginTop: 24,
    marginBottom: 10,
    paddingHorizontal: 4,
  },
  examples: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 10,
  },
  example: {
    width: '48.5%',
    minHeight: 50,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  exampleIcon: {
    width: 30,
    height: 30,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  exampleText: {
    flex: 1,
    fontFamily: fontFamilies.medium,
    fontSize: 13.5,
    lineHeight: 18,
  },
  disclaimer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginTop: 20,
  },
  disclaimerText: {
    flex: 1,
    fontFamily: fontFamilies.regular,
    fontSize: 12.5,
    lineHeight: 17,
  },
});

export default AiDoctorMatchScreen;
