import React, { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { TrackerPerson, toISODate } from '@app/core';
import { fontFamilies, useAppTheme } from '@app/ui';
import { aiPalette, withAlpha } from '../../../components/ai/aiPalette';
import { useMonthNames } from '../../../hooks/useMonthNames';
import TrackerSteps, { Halo, LiveDot, ReportMeter } from '../tracker/TrackerSteps';
import {
  captionKeyOf,
  cardHintOf,
  reportsEtaOf,
  stageOf,
  stageText,
  trackerCardOf,
  trackerRestOf,
  trackerTone,
  updatedAtText,
} from '../tracker/trackerUi';
import { useTrackerTests } from '../tracker/useTrackerTests';

interface VisitTrackerCardProps {
  people: TrackerPerson[];
  /** The list has been read: with nobody on it, there has been no visit yet. */
  loaded: boolean;
  /** The person whose visit is going on, or null to open the tracker itself. */
  onOpen: (person: TrackerPerson | null) => void;
}

/**
 * The way into the Visit Tracker from Home, one tap target with one chevron.
 *
 * While a visit is going on it is the page's first card: the stage's colour
 * on top with where the patient is, where to go or when the reports will be
 * ready, and the visit's four stops on one line below, the stop in progress
 * pulsing on the day itself. At rest it is a calm card with the newest
 * registration's last word and one line on what the tracker does.
 */
export const VisitTrackerCard = memo<VisitTrackerCardProps>(function VisitTrackerCard({ people, loaded, onOpen }) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const months = useMonthNames();
  const today = toISODate(new Date());
  const { person, day, more } = trackerCardOf(people, today);
  // Due times are not on the List: read only for a visit going on.
  const tests = useTrackerTests(person?.patientId ?? 0, person?.lastAt ?? '');
  const muted = theme.colors.onSurfaceVariant;
  // Light marks on the light theme's stage colours; the dark theme's are pale, so dark marks there.
  const onTone = theme.dark ? theme.colors.background : '#FFFFFF';

  if (!person) {
    const rest = trackerRestOf(people, today, months, t);
    const headline = rest.headline || (loaded ? t('tracker.emptyTitle') : t('tracker.subtitle'));
    const palette = aiPalette(theme);
    const done = trackerTone('done', theme.dark);
    return (
      <Pressable
        onPress={() => onOpen?.(null)}
        accessibilityRole="button"
        accessibilityLabel={[t('tracker.title'), headline, rest.note].filter(Boolean).join(', ')}
        style={({ pressed }) => [
          styles.card,
          styles.flat,
          styles.rest,
          { backgroundColor: theme.colors.surface, opacity: pressed ? 0.9 : 1 },
        ]}
      >
        <View style={styles.row}>
          <View style={styles.restIconBox}>
            {/* A ring around the icon: the look of tracking, nothing to press. Kept inside the card. */}
            <View style={[styles.ring, { borderColor: withAlpha(theme.colors.primary, 0.18) }]} />
            <View
              style={[
                styles.restIcon,
                {
                  backgroundColor: palette.base,
                  experimental_backgroundImage: palette.gradient,
                  boxShadow: `0px 6px 14px ${withAlpha(theme.colors.primary, 0.3)}`,
                },
              ]}
            >
              <Icon name="map-marker-path" size={24} color={palette.onGradient} />
            </View>
            {rest.done ? (
              <View style={[styles.badge, { backgroundColor: done.color, borderColor: theme.colors.surface }]}>
                <Icon name="check-bold" size={11} color={onTone} />
              </View>
            ) : null}
          </View>
          <View style={styles.flex}>
            <Text numberOfLines={1} style={[styles.eyebrow, { color: theme.colors.primary }]}>
              {t('tracker.title')}
            </Text>
            <Text numberOfLines={2} style={[styles.restHeadline, { color: theme.colors.onSurface }]}>
              {headline}
            </Text>
            {rest.note ? (
              <Text numberOfLines={2} style={[styles.note, { color: muted }]}>
                {rest.note}
              </Text>
            ) : null}
          </View>
          <Icon name="chevron-right" size={22} color={muted} />
        </View>
        <View style={[styles.rule, styles.restRule, { backgroundColor: theme.colors.outlineVariant }]} />
        <View style={styles.restFoot}>
          <Icon name="pulse" size={16} color={theme.colors.primary} style={styles.lineIcon} />
          <Text style={[styles.restHint, { color: muted }]}>{t('dashboard.trackerHint')}</Text>
        </View>
      </Pressable>
    );
  }

  const current = stageOf(person?.whereNow, day);
  const tone = trackerTone(current.tone, theme.dark);
  const late = trackerTone('late', theme.dark);
  const ready = trackerTone('ready', theme.dark);
  // Only the day itself is live: a past day's last word sits still.
  const liveNow = day === 'today';
  const headline = stageText(current, t);
  const hint = cardHintOf(current, person?.whereNow?.room ?? '', t);
  const eta = reportsEtaOf(tests, today, months, t);
  // Where to go comes before when it will be ready; a late report is said in red.
  const sub = hint || eta.text;
  const subColor = !hint && eta.late ? late.color : tone.color;
  const subIcon = hint ? 'map-marker-outline' : eta.late ? 'alert-circle-outline' : '';
  const total = person?.testTotal ?? 0;
  const readyCount = Math.min(total, person?.testReported ?? 0);
  const showBar = current.step >= 0 && total > 0;
  const track = theme.dark ? 'rgba(255,255,255,0.14)' : '#E3E6EF';
  const updated = updatedAtText(person?.lastAt, today, months);
  const meta = [
    total > 0 ? t('tracker.reportsReady', { ready: readyCount, total }) : '',
    (people?.length ?? 0) > 1 ? person?.patientName ?? '' : '',
    // Kept whole when the line wraps ("আরও ১ জন", not "আরও ১" over "জন").
    more > 0 ? t('dashboard.trackerMore', { count: more }).replace(/ /g, ' ') : '',
  ].filter(Boolean);

  return (
    <Pressable
      onPress={() => onOpen?.(person)}
      accessibilityRole="button"
      accessibilityLabel={[t('tracker.title'), t(captionKeyOf(day)), headline, sub, ...meta].filter(Boolean).join(', ')}
      style={({ pressed }) => [
        styles.card,
        theme.dark ? styles.liftedDark : styles.lifted,
        { backgroundColor: theme.colors.surface, opacity: pressed ? 0.92 : 1 },
      ]}
    >
      <View style={[styles.band, { backgroundColor: tone.tint }]}>
        <View style={styles.head}>
          <Text numberOfLines={1} style={[styles.eyebrow, { color: tone.color }]}>
            {t('tracker.title')}
          </Text>
          {/* A status, not a button: a dot and words, no box. */}
          <View style={styles.now}>
            <LiveDot color={tone.color} on={liveNow} />
            <Text style={[styles.nowText, { color: tone.color }]}>{t(captionKeyOf(day))}</Text>
          </View>
        </View>
        <View style={styles.row}>
          <View style={styles.iconBox}>
            {/* With no stops to pulse on (the doctor's queue), the icon itself does. */}
            {showBar ? null : <Halo size={48} color={tone.color} on={liveNow} />}
            <View style={[styles.icon, { backgroundColor: theme.colors.surface }]}>
              <Icon name={current.icon} size={24} color={tone.color} />
            </View>
          </View>
          <View style={styles.flex}>
            <Text numberOfLines={2} style={[styles.headline, { color: theme.colors.onSurface }]}>
              {headline}
            </Text>
            {sub ? (
              <View style={styles.subRow}>
                {subIcon ? <Icon name={subIcon} size={15} color={subColor} style={styles.lineIcon} /> : null}
                <Text numberOfLines={2} style={[styles.sub, { color: subColor }]}>
                  {sub}
                </Text>
              </View>
            ) : null}
          </View>
          <Icon name="chevron-right" size={22} color={tone.color} />
        </View>
      </View>

      <View style={styles.bottom}>
        {showBar ? (
          <>
            <View importantForAccessibility="no-hide-descendants">
              <TrackerSteps step={current.step} color={tone.color} icon={current.icon} live={liveNow} />
            </View>
            <View style={[styles.rule, { backgroundColor: theme.colors.outlineVariant }]} />
          </>
        ) : null}
        <View style={styles.foot}>
          {total > 0 ? <ReportMeter ready={readyCount} total={total} color={ready.color} track={track} /> : null}
          {meta.length ? (
            // Two lines: a long name and "+1 more" do not fit one line of a 360dp phone in Bangla.
            <Text numberOfLines={2} style={[styles.meta, { color: theme.colors.onSurface }]}>
              {meta.join('  ·  ')}
            </Text>
          ) : null}
          {updated ? (
            <Text numberOfLines={1} style={[styles.updated, { color: muted }]}>
              {t('tracker.updated', { when: updated })}
            </Text>
          ) : null}
        </View>
      </View>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  card: {
    borderRadius: 24,
    overflow: 'hidden',
  },
  /** Floats over the header, as the next-appointment card does at rest. */
  lifted: {
    elevation: 6,
    shadowColor: '#0B1030',
    shadowOpacity: 0.14,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
  },
  liftedDark: {
    elevation: 6,
    shadowColor: '#000000',
    shadowOpacity: 0.4,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
  },
  flat: {
    elevation: 1,
    shadowColor: '#0B1030',
    shadowOpacity: 0.06,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
  },
  band: {
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 18,
    gap: 14,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  eyebrow: {
    flexShrink: 1,
    fontFamily: fontFamilies.bold,
    fontSize: 11.5,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  now: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  nowText: {
    fontFamily: fontFamilies.semibold,
    fontSize: 12,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  iconBox: {
    width: 48,
    height: 48,
  },
  icon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headline: {
    fontFamily: fontFamilies.bold,
    fontSize: 18,
    lineHeight: 23,
  },
  subRow: {
    flexDirection: 'row',
    gap: 5,
    marginTop: 3,
  },
  lineIcon: {
    marginTop: 1,
  },
  sub: {
    flex: 1,
    fontFamily: fontFamilies.semibold,
    fontSize: 13,
    lineHeight: 18,
  },
  bottom: {
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 14,
  },
  rule: {
    height: 1,
    marginTop: 14,
    marginBottom: 12,
  },
  /** On a narrow phone "Updated" drops to its own line rather than leave one word of the count alone. */
  foot: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: 8,
    rowGap: 4,
  },
  meta: {
    flexShrink: 1,
    fontFamily: fontFamilies.medium,
    fontSize: 12.5,
    lineHeight: 17,
  },
  updated: {
    marginLeft: 'auto',
    fontFamily: fontFamilies.regular,
    fontSize: 12,
  },
  rest: {
    padding: 16,
  },
  restIconBox: {
    width: 52,
    height: 52,
  },
  ring: {
    position: 'absolute',
    left: -7,
    top: -7,
    width: 66,
    height: 66,
    borderRadius: 33,
    borderWidth: 1.5,
  },
  restIcon: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    position: 'absolute',
    right: -3,
    bottom: -3,
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  restHeadline: {
    fontFamily: fontFamilies.bold,
    fontSize: 16,
    lineHeight: 21,
    marginTop: 3,
  },
  note: {
    fontFamily: fontFamilies.regular,
    fontSize: 12.5,
    lineHeight: 17,
    marginTop: 2,
  },
  restRule: {
    marginTop: 16,
  },
  restFoot: {
    flexDirection: 'row',
    gap: 10,
  },
  restHint: {
    flex: 1,
    fontFamily: fontFamilies.regular,
    fontSize: 12.5,
    lineHeight: 18,
  },
});

export default VisitTrackerCard;
