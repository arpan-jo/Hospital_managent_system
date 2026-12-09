import React, { useMemo } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { toISODate } from '@app/core';
import { fontFamilies, useAppTheme } from '@app/ui';
import { useMonthNames } from '../../../hooks/useMonthNames';
import RecordState from '../reports/RecordState';
import TrackerDayStrip from './TrackerDayStrip';
import TrackerSteps, { Halo, LiveDot, ReportMeter } from './TrackerSteps';
import {
  captionKeyOf,
  dayKindOf,
  dayText,
  reportsEtaOf,
  roomText,
  stageOf,
  stageText,
  stepIconOf,
  stepNoteOf,
  stepTimeText,
  stepTitleOf,
  stopTimesOf,
  testIconOf,
  testStatusOf,
  testToneOf,
  testWhenPartsOf,
  trackerTone,
  updatedAtText,
} from './trackerUi';
import { useTrackerVisit } from './useTrackerVisit';

interface TrackerVisitBodyProps {
  patientId: number;
}

/**
 * One person's visits on one screen: the days they came along the top, and for
 * the chosen day one card with where they are now, when the reports will be
 * ready and what to do, over the four stops with their times and the day's
 * facts; then each report with its ready time, and what happened. Nothing here
 * is a button but the day strip. Changing the day stays here.
 */
export const TrackerVisitBody = ({ patientId }: TrackerVisitBodyProps) => {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const months = useMonthNames();
  const viewModel = useTrackerVisit(patientId);
  const { visit, days, day } = viewModel;
  const today = toISODate(new Date());

  const shownDay = day || visit?.date || '';
  const kind = dayKindOf(shownDay, today);
  const live = kind === 'today';
  const current = useMemo(() => stageOf(visit?.whereNow, kind), [visit?.whereNow, kind]);
  const tone = trackerTone(current.tone, theme.dark);
  const ready = trackerTone('ready', theme.dark);
  const late = trackerTone('late', theme.dark);
  const muted = theme.colors.onSurfaceVariant;
  const track = theme.dark ? 'rgba(255,255,255,0.14)' : 'rgba(11,16,48,0.08)';
  const doctors = days?.find(item => item?.date === shownDay)?.doctors ?? [];
  const tests = visit?.tests ?? [];
  const steps = visit?.steps ?? [];
  const testCount = visit?.testCount ?? tests.length;
  const readyCount = Math.max(0, testCount - (visit?.pendingReports ?? 0));
  const hint = current.hintKey ? t(current.hintKey, { room: roomText(visit?.whereNow?.room, t) }) : '';
  const showBar = current.step >= 0 && testCount > 0;

  if (viewModel.isLoading) return <RecordState loading />;
  if (viewModel.error !== null || (!visit && !days?.length)) {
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
  // Steps come newest first: the newest one is when this card last changed.
  const updated = updatedAtText(steps?.[0]?.at, today, months);
  const eta = reportsEtaOf(tests, today, months, t);
  const etaColor = eta.late ? late.color : tone.color;
  // Plain facts — an icon and words, never a box that looks like it could be tapped.
  const facts = [
    { key: 'day', icon: 'calendar-blank-outline', text: shownDay ? dayText(shownDay, today, months, t) : '' },
    ...doctors.map((doctor, index) => ({ key: `doctor-${index}`, icon: 'stethoscope', text: doctor ?? '' })),
    { key: 'tests', icon: 'test-tube', text: testCount > 0 ? t('tracker.testCount', { count: testCount }) : '' },
  ].filter(fact => !!fact.text);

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
      <View style={[styles.hero, theme.dark ? styles.heroShadowDark : styles.heroShadow, { backgroundColor: theme.colors.surface }]}>
        <View style={[styles.band, { backgroundColor: tone.tint }]}>
          <View style={styles.head}>
            {/* A status, not a button: a dot and words, no box. */}
            <View style={styles.now}>
              <LiveDot color={tone.color} on={live} />
              <Text numberOfLines={1} style={[styles.caption, { color: tone.color }]}>
                {t(captionKeyOf(kind))}
              </Text>
            </View>
            {/* "Last update" already says what the date is, so a past day shows it bare. */}
            {updated ? (
              <Text numberOfLines={1} style={[styles.updated, { color: muted }]}>
                {kind === 'past' ? updated : t('tracker.updated', { when: updated })}
              </Text>
            ) : null}
          </View>

          <View style={styles.heroRow}>
            <View style={styles.iconBox}>
              {/* With no stops to pulse on (the doctor's queue), the icon itself does. */}
              {showBar ? null : <Halo size={56} color={tone.color} on={live} />}
              <View style={[styles.heroIcon, { backgroundColor: theme.colors.surface }]}>
                <Icon name={current.icon} size={28} color={tone.color} />
              </View>
            </View>
            <View style={styles.flex}>
              <Text style={[styles.headline, { color: theme.colors.onSurface }]}>{stageText(current, t)}</Text>
              {eta.text ? (
                <View style={styles.lineRow}>
                  {eta.late ? (
                    <Icon name="alert-circle-outline" size={16} color={etaColor} style={styles.lineIcon} />
                  ) : null}
                  <Text style={[styles.eta, { color: etaColor }]}>{eta.text}</Text>
                </View>
              ) : null}
            </View>
          </View>

          {hint ? (
            <View style={styles.hintRow}>
              <Icon name="information-outline" size={18} color={tone.color} style={styles.lineIcon} />
              <Text style={[styles.hint, { color: theme.colors.onSurface }]}>{hint}</Text>
            </View>
          ) : null}
        </View>

        {showBar || facts.length ? (
          <View style={styles.bottom}>
            {showBar ? (
              <TrackerSteps
                size="large"
                step={current.step}
                color={tone.color}
                icon={current.icon}
                live={live}
                times={stopTimesOf(visit, shownDay, months, t)}
              />
            ) : null}
            {showBar && facts.length ? (
              <View style={[styles.rule, { backgroundColor: theme.colors.outlineVariant }]} />
            ) : null}
            {facts.length ? (
              <View style={styles.facts}>
                {facts.map(fact => (
                  <View key={fact.key} style={styles.fact}>
                    <Icon name={fact.icon} size={16} color={muted} />
                    <Text numberOfLines={1} style={[styles.factText, { color: theme.colors.onSurface }]}>
                      {fact.text}
                    </Text>
                  </View>
                ))}
              </View>
            ) : null}
          </View>
        ) : null}
      </View>

      {tests.length ? (
        <View style={card}>
          <View style={styles.cardHead}>
            <Text style={[styles.cardTitle, { color: theme.colors.onSurface }]}>{t('tracker.yourReports')}</Text>
            <Text style={[styles.cardMeta, { color: ready.color }]}>
              {t('tracker.readyCount', { ready: readyCount, total: testCount })}
            </Text>
          </View>
          <View style={styles.meter}>
            <ReportMeter wide max={12} ready={readyCount} total={testCount} color={ready.color} track={track} />
          </View>
          {tests.map((test, index) => {
            const status = testStatusOf(test);
            const pill = trackerTone(status.tone, theme.dark);
            const type = testToneOf(test, theme.dark);
            const when = testWhenPartsOf(test, today, months, t);
            return (
              <View
                key={`${test?.billRowId ?? 'test'}-${index}`}
                style={[styles.testRow, index > 0 && styles.testRowLine, { borderTopColor: theme.colors.outlineVariant }]}
              >
                <View style={[styles.testIcon, { backgroundColor: type.tint }]}>
                  <Icon name={testIconOf(test)} size={20} color={type.color} />
                </View>
                <View style={styles.flex}>
                  <Text style={[styles.testName, { color: theme.colors.onSurface }]}>{test?.testName ?? ''}</Text>
                  {when.before || when.when || when.after ? (
                    <Text style={[styles.testWhen, { color: muted }]}>
                      {when.before}
                      {when.when ? (
                        <Text style={[styles.testWhenAt, { color: theme.colors.onSurface }]}>{when.when}</Text>
                      ) : null}
                      {when.after}
                    </Text>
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
          <Text style={[styles.stepsHead, { color: theme.colors.onSurface }]}>
            {live ? t('tracker.todaySoFar') : t('tracker.whatHappened')}
          </Text>
          {steps.map((step, index) => {
            const note = stepNoteOf(step);
            const latest = index === 0;
            const last = index === steps.length - 1;
            return (
              <View key={`${step?.at ?? 'step'}-${index}`} style={styles.stepRow}>
                <Text style={[styles.stepTime, { color: latest ? theme.colors.onSurface : muted }]}>
                  {stepTimeText(step, shownDay, months)}
                </Text>
                <View style={styles.stepRail}>
                  <View
                    style={[
                      styles.node,
                      latest
                        ? { backgroundColor: theme.colors.primary, borderColor: theme.colors.primaryContainer }
                        : [styles.nodeIdle, { backgroundColor: theme.colors.surfaceVariant }],
                    ]}
                  >
                    <Icon name={stepIconOf(step)} size={14} color={latest ? theme.colors.onPrimary : muted} />
                  </View>
                  {last ? null : <View style={[styles.stepLine, { backgroundColor: theme.colors.outlineVariant }]} />}
                </View>
                <View style={[styles.flex, styles.stepText, !last && styles.stepGap]}>
                  <Text style={[styles.stepTitle, { color: theme.colors.onSurface }, latest && styles.stepTitleNow]}>
                    {stepTitleOf(step, t)}
                  </Text>
                  {note ? <Text style={[styles.stepNote, { color: muted }]}>{note}</Text> : null}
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
      {(days?.length ?? 0) > 1 ? <TrackerDayStrip days={days} selected={shownDay} onSelect={viewModel.selectDay} /> : null}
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
  /** The stage's colour on top, white below with the stops and the facts. */
  hero: {
    borderRadius: 24,
    overflow: 'hidden',
  },
  heroShadow: {
    elevation: 3,
    shadowColor: '#0B1030',
    shadowOpacity: 0.1,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
  },
  heroShadowDark: {
    elevation: 3,
    shadowColor: '#000000',
    shadowOpacity: 0.35,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
  },
  band: {
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 18,
    gap: 14,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  now: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
  },
  caption: {
    flexShrink: 1,
    fontFamily: fontFamilies.bold,
    fontSize: 11.5,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  updated: {
    marginLeft: 'auto',
    fontFamily: fontFamilies.regular,
    fontSize: 12,
  },
  heroRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  iconBox: {
    width: 56,
    height: 56,
  },
  heroIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headline: {
    fontFamily: fontFamilies.bold,
    fontSize: 21,
    lineHeight: 27,
  },
  lineRow: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 4,
  },
  lineIcon: {
    marginTop: 2,
  },
  eta: {
    flexShrink: 1,
    fontFamily: fontFamilies.semibold,
    fontSize: 14,
    lineHeight: 20,
  },
  hintRow: {
    flexDirection: 'row',
    gap: 10,
  },
  hint: {
    flex: 1,
    fontFamily: fontFamilies.regular,
    fontSize: 14,
    lineHeight: 20,
  },
  bottom: {
    padding: 16,
  },
  rule: {
    height: 1,
    marginVertical: 14,
  },
  facts: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: 16,
    rowGap: 8,
  },
  fact: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    maxWidth: '100%',
  },
  factText: {
    flexShrink: 1,
    fontFamily: fontFamilies.medium,
    fontSize: 13,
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
    fontFamily: fontFamilies.semibold,
    fontSize: 13,
  },
  meter: {
    marginTop: 12,
    marginBottom: 6,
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
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  testName: {
    fontFamily: fontFamilies.semibold,
    fontSize: 14.5,
    lineHeight: 20,
  },
  testWhen: {
    fontFamily: fontFamilies.regular,
    fontSize: 13,
    lineHeight: 18,
    marginTop: 2,
  },
  /** The time inside "Ready by 4:00 PM", so the eye finds it first. */
  testWhenAt: {
    fontFamily: fontFamilies.semibold,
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
    fontFamily: fontFamilies.bold,
    fontSize: 16,
    marginBottom: 16,
  },
  stepRow: {
    flexDirection: 'row',
    gap: 12,
  },
  /** Wide enough for "25 Nov 2026" over "1:16 PM" on a day other than the visit's. */
  stepTime: {
    width: 76,
    textAlign: 'right',
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    lineHeight: 18,
    marginTop: 5,
  },
  stepRail: {
    width: 28,
    alignItems: 'center',
  },
  /** The newest step is filled with a soft ring; the older ones are quiet. */
  node: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  /** Same size as the newest one's, so the line and the titles stay in one place. */
  nodeIdle: {
    borderColor: 'transparent',
  },
  stepLine: {
    width: 2,
    flex: 1,
    marginVertical: 4,
  },
  stepText: {
    paddingTop: 4,
  },
  stepGap: {
    paddingBottom: 20,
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
