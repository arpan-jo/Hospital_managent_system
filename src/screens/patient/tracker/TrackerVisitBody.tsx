import React, { useMemo } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { toISODate } from '@app/core';
import { fontFamilies } from '@app/ui';
import { useMonthNames } from '../../../hooks/useMonthNames';
import RecordState from '../reports/RecordState';
import TrackerDayStrip from './TrackerDayStrip';
import {
  STEP_KEYS,
  captionKeyOf,
  dayKindOf,
  dayText,
  roomText,
  stageOf,
  stageText,
  stepNoteOf,
  stepTimeText,
  stepTitleOf,
  testIconOf,
  testStatusOf,
  testWhenOf,
  trackerTone,
} from './trackerUi';
import { useTrackerVisit } from './useTrackerVisit';

interface TrackerVisitBodyProps {
  patientId: number;
}

/**
 * One person's visits on one screen: the days they came along the top, and for
 * the chosen day where they are now and what to do, a four-step bar, each
 * report with its ready time, and what happened. Changing the day stays here.
 */
export const TrackerVisitBody = ({ patientId }: TrackerVisitBodyProps) => {
  const theme = useTheme();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const months = useMonthNames();
  const viewModel = useTrackerVisit(patientId);
  const { visit, days, day } = viewModel;
  const today = toISODate(new Date());

  const shownDay = day || visit?.date || '';
  const kind = dayKindOf(shownDay, today);
  const current = useMemo(() => stageOf(visit?.whereNow, kind), [visit?.whereNow, kind]);
  const tone = trackerTone(current.tone, theme.dark);
  const ready = trackerTone('ready', theme.dark);
  const doctors = days.find(item => item?.date === shownDay)?.doctors ?? [];
  const tests = visit?.tests ?? [];
  const steps = visit?.steps ?? [];
  const testCount = visit?.testCount ?? tests.length;
  const readyCount = Math.max(0, testCount - (visit?.pendingReports ?? 0));
  const readyShare = testCount > 0 ? Math.round((readyCount / testCount) * 100) : 0;
  const hint = current.hintKey ? t(current.hintKey, { room: roomText(visit?.whereNow?.room, t) }) : '';
  const showBar = current.step >= 0 && testCount > 0;
  const track = theme.dark ? 'rgba(255,255,255,0.14)' : 'rgba(11,16,48,0.08)';
  const chip = [styles.chip, { backgroundColor: theme.colors.surface }];

  if (viewModel.isLoading) return <RecordState loading />;
  if (viewModel.error !== null || (!visit && !days.length)) {
    return (
      <RecordState
        isError
        title={t('tracker.loadFailed')}
        hint={viewModel.error || t('tracker.loadFailedHint')}
        actionLabel={t('reports.tryAgain')}
        onAction={viewModel.retry}
      />
    );
  }

  const card = [styles.card, { backgroundColor: theme.colors.surface }];

  const content = viewModel.isDayLoading ? (
    <RecordState loading />
  ) : viewModel.dayError !== null || !visit ? (
    <RecordState
      isError
      title={t('tracker.loadFailed')}
      hint={viewModel.dayError || t('tracker.loadFailedHint')}
      actionLabel={t('reports.tryAgain')}
      onAction={viewModel.retryDay}
    />
  ) : (
    <>
      <View style={[styles.hero, { backgroundColor: tone.tint }]}>
        <View style={styles.heroRow}>
          <View style={[styles.heroIcon, { backgroundColor: theme.colors.surface }]}>
            <Icon name={current.icon} size={26} color={tone.color} />
          </View>
          <View style={styles.flex}>
            <Text style={[styles.caption, { color: tone.color }]}>{t(captionKeyOf(kind))}</Text>
            <Text style={[styles.headline, { color: theme.colors.onSurface }]}>{stageText(current, t)}</Text>
          </View>
        </View>

        <View style={styles.chips}>
          {shownDay ? (
            <View style={chip}>
              <Icon name="calendar-blank-outline" size={15} color={theme.colors.onSurfaceVariant} />
              <Text style={[styles.chipText, { color: theme.colors.onSurface }]}>{dayText(shownDay, today, months, t)}</Text>
            </View>
          ) : null}
          {doctors.map(doctor => (
            <View key={doctor} style={chip}>
              <Icon name="stethoscope" size={15} color={theme.colors.onSurfaceVariant} />
              <Text style={[styles.chipText, { color: theme.colors.onSurface }]} numberOfLines={1}>
                {doctor}
              </Text>
            </View>
          ))}
          {testCount > 0 ? (
            <View style={chip}>
              <Icon name="test-tube" size={15} color={theme.colors.onSurfaceVariant} />
              <Text style={[styles.chipText, { color: theme.colors.onSurface }]}>
                {t('tracker.testCount', { count: testCount })}
              </Text>
            </View>
          ) : null}
        </View>

        {hint ? (
          <View style={[styles.hintBox, { backgroundColor: theme.colors.surface }]}>
            <Icon name="information-outline" size={18} color={tone.color} />
            <Text style={[styles.hint, { color: theme.colors.onSurface }]}>{hint}</Text>
          </View>
        ) : null}

        {showBar ? (
          <View style={styles.bar} accessibilityLabel={stageText(current, t)}>
            {STEP_KEYS.map((key, index) => {
              const done = current.step === 4 || index < current.step;
              const now = index === current.step;
              return (
                <View key={key} style={styles.barStep}>
                  <View
                    style={[styles.barLine, { backgroundColor: done || now ? tone.color : track }, now && styles.barNow]}
                  />
                  <Text
                    style={[
                      styles.barLabel,
                      { color: done || now ? theme.colors.onSurface : theme.colors.onSurfaceVariant },
                      now && styles.barLabelNow,
                    ]}
                  >
                    {t(key)}
                  </Text>
                </View>
              );
            })}
          </View>
        ) : null}
      </View>

      {tests.length ? (
        <View style={card}>
          <View style={styles.cardHead}>
            <Icon name="file-document-outline" size={20} color={theme.colors.primary} />
            <Text style={[styles.cardTitle, { color: theme.colors.onSurface }]}>{t('tracker.yourReports')}</Text>
            <Text style={[styles.cardMeta, { color: theme.colors.onSurfaceVariant }]}>
              {t('tracker.readyCount', { ready: readyCount, total: testCount })}
            </Text>
          </View>
          <View style={[styles.progress, { backgroundColor: track }]}>
            <View style={[styles.progressFill, { width: `${readyShare}%`, backgroundColor: ready.color }]} />
          </View>
          {tests.map((test, index) => {
            const status = testStatusOf(test);
            const pill = trackerTone(status.tone, theme.dark);
            const when = testWhenOf(test, today, months, t);
            return (
              <View
                key={`${test?.billRowId ?? 'test'}-${index}`}
                style={[styles.testRow, index > 0 && styles.testRowLine, { borderTopColor: theme.colors.outlineVariant }]}
              >
                <View style={[styles.testIcon, { backgroundColor: theme.colors.elevation.level2 }]}>
                  <Icon name={testIconOf(test)} size={18} color={theme.colors.primary} />
                </View>
                <View style={styles.flex}>
                  <Text style={[styles.testName, { color: theme.colors.onSurface }]}>{test?.testName}</Text>
                  {when ? (
                    <Text style={[styles.testWhen, { color: theme.colors.onSurfaceVariant }]}>{when}</Text>
                  ) : null}
                </View>
                <View style={[styles.pill, { backgroundColor: pill.tint }]}>
                  <Text style={[styles.pillText, { color: pill.color }]}>{t(status.key)}</Text>
                </View>
              </View>
            );
          })}
        </View>
      ) : null}

      {steps.length ? (
        <View style={card}>
          <View style={[styles.cardHead, styles.stepsHead]}>
            <Icon name="history" size={20} color={theme.colors.primary} />
            <Text style={[styles.cardTitle, { color: theme.colors.onSurface }]}>
              {kind === 'today' ? t('tracker.todaySoFar') : t('tracker.whatHappened')}
            </Text>
          </View>
          {steps.map((step, index) => {
            const note = stepNoteOf(step);
            const latest = index === 0;
            const last = index === steps.length - 1;
            return (
              <View key={`${step?.at}-${index}`} style={styles.stepRow}>
                <Text style={[styles.stepTime, { color: theme.colors.onSurfaceVariant }]}>
                  {stepTimeText(step, shownDay, months)}
                </Text>
                <View style={styles.stepRail}>
                  <View
                    style={
                      latest
                        ? [styles.stepDotNow, { backgroundColor: theme.colors.primary, borderColor: theme.colors.primaryContainer }]
                        : [styles.stepDot, { backgroundColor: theme.colors.outline }]
                    }
                  />
                  {last ? null : <View style={[styles.stepLine, { backgroundColor: theme.colors.outlineVariant }]} />}
                </View>
                <View style={[styles.flex, styles.stepText]}>
                  <Text style={[styles.stepTitle, { color: theme.colors.onSurface }, latest && styles.stepTitleNow]}>
                    {stepTitleOf(step, t)}
                  </Text>
                  {note ? (
                    <Text style={[styles.stepNote, { color: theme.colors.onSurfaceVariant }]}>{note}</Text>
                  ) : null}
                </View>
              </View>
            );
          })}
        </View>
      ) : null}

      {!tests.length && !steps.length ? (
        <RecordState icon="timeline-clock-outline" title={t('tracker.dayEmptyTitle')} hint={t('tracker.dayEmptyHint')} />
      ) : null}
    </>
  );

  return (
    <View style={styles.flex}>
      {days.length > 1 ? <TrackerDayStrip days={days} selected={shownDay} onSelect={viewModel.selectDay} /> : null}
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]}
        refreshControl={
          <RefreshControl
            refreshing={viewModel.isRefreshing}
            onRefresh={viewModel.refresh}
            colors={[theme.colors.primary]}
            tintColor={theme.colors.primary}
          />
        }
      >
        {content}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: 16,
    paddingTop: 8,
    gap: 14,
    flexGrow: 1,
  },
  flex: {
    flex: 1,
  },
  card: {
    borderRadius: 20,
    padding: 16,
    elevation: 1,
    shadowColor: '#0B1030',
    shadowOpacity: 0.06,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
  },
  /** Tinted with the stage's colour, flat. */
  hero: {
    borderRadius: 24,
    padding: 18,
    gap: 14,
  },
  heroRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  heroIcon: {
    width: 54,
    height: 54,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  caption: {
    fontFamily: fontFamilies.semibold,
    fontSize: 13,
  },
  headline: {
    fontFamily: fontFamilies.bold,
    fontSize: 20,
    lineHeight: 26,
    marginTop: 2,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    maxWidth: '100%',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  chipText: {
    flexShrink: 1,
    fontFamily: fontFamilies.medium,
    fontSize: 13,
  },
  hintBox: {
    flexDirection: 'row',
    gap: 10,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  hint: {
    flex: 1,
    fontFamily: fontFamilies.regular,
    fontSize: 14,
    lineHeight: 20,
  },
  bar: {
    flexDirection: 'row',
    gap: 6,
  },
  barStep: {
    flex: 1,
    gap: 8,
  },
  barLine: {
    height: 6,
    borderRadius: 3,
  },
  /** The step in progress — the stage colour, faded. */
  barNow: {
    opacity: 0.45,
  },
  barLabel: {
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    lineHeight: 16,
  },
  barLabelNow: {
    fontFamily: fontFamilies.semibold,
  },
  cardHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  cardTitle: {
    flex: 1,
    fontFamily: fontFamilies.bold,
    fontSize: 16,
  },
  cardMeta: {
    fontFamily: fontFamilies.medium,
    fontSize: 13,
  },
  progress: {
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
    marginTop: 12,
    marginBottom: 6,
  },
  progressFill: {
    height: 6,
    borderRadius: 3,
  },
  testRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
  },
  testRowLine: {
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  testIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  testName: {
    fontFamily: fontFamilies.semibold,
    fontSize: 15,
  },
  testWhen: {
    fontFamily: fontFamilies.regular,
    fontSize: 13,
    marginTop: 2,
  },
  pill: {
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  pillText: {
    fontFamily: fontFamilies.semibold,
    fontSize: 12,
  },
  stepsHead: {
    marginBottom: 14,
  },
  stepRow: {
    flexDirection: 'row',
    gap: 12,
  },
  stepTime: {
    width: 76,
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    lineHeight: 20,
  },
  stepRail: {
    width: 14,
    alignItems: 'center',
  },
  stepDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginTop: 6,
  },
  /** The newest step: bigger, with a soft ring. */
  stepDotNow: {
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 3,
    marginTop: 3,
  },
  stepLine: {
    width: 2,
    flex: 1,
    marginVertical: 2,
  },
  stepText: {
    paddingBottom: 18,
  },
  stepTitle: {
    fontFamily: fontFamilies.medium,
    fontSize: 14,
    lineHeight: 20,
  },
  stepTitleNow: {
    fontFamily: fontFamilies.semibold,
  },
  stepNote: {
    fontFamily: fontFamilies.regular,
    fontSize: 13,
    lineHeight: 18,
  },
});

export default TrackerVisitBody;
