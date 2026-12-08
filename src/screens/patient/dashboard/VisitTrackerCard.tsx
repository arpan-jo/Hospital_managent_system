import React, { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { TrackerPerson, toISODate } from '@app/core';
import { fontFamilies, useAppTheme } from '@app/ui';
import {
  STEP_KEYS,
  captionKeyOf,
  cardHintOf,
  stageOf,
  stageText,
  trackerCardOf,
  trackerTone,
} from '../tracker/trackerUi';

interface VisitTrackerCardProps {
  people: TrackerPerson[];
  /** The person whose visit is going on, or null to open the tracker itself. */
  onOpen: (person: TrackerPerson | null) => void;
  /** At rest, a row inside another card (shared with Today's medicines) rather than a card of its own. */
  embedded?: boolean;
}

/**
 * The way into the Visit Tracker from Home. At rest it is one quiet row, like
 * Today's medicines — nothing on it looks tappable but the row itself. While a
 * visit is going on it grows into the stage's colour with where the patient is
 * now, what to do and the four-step bar.
 */
export const VisitTrackerCard = memo<VisitTrackerCardProps>(function VisitTrackerCard({
  people,
  onOpen,
  embedded = false,
}) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const muted = theme.colors.onSurfaceVariant;
  const { person, day, more } = trackerCardOf(people, toISODate(new Date()));

  if (!person) {
    return (
      <Pressable
        onPress={() => onOpen?.(null)}
        accessibilityRole="button"
        accessibilityLabel={`${t('tracker.title')}, ${t('dashboard.trackerHint')}`}
        style={({ pressed }) => [
          styles.card,
          styles.rest,
          embedded ? styles.embedded : { backgroundColor: theme.colors.surface },
          { opacity: pressed ? 0.85 : 1 },
        ]}
      >
        <View style={[styles.restIcon, { backgroundColor: theme.colors.primaryContainer }]}>
          <Icon name="timeline-clock-outline" size={22} color={theme.colors.primary} />
        </View>
        <View style={styles.flex}>
          <Text numberOfLines={1} style={[styles.title, { color: theme.colors.onSurface }]}>
            {t('tracker.title')}
          </Text>
          <Text numberOfLines={2} style={[styles.line, { color: muted }]}>
            {t('dashboard.trackerHint')}
          </Text>
        </View>
        <Icon name="chevron-right" size={22} color={muted} />
      </Pressable>
    );
  }

  const current = stageOf(person?.whereNow, day);
  const tone = trackerTone(current.tone, theme.dark);
  const headline = stageText(current, t);
  const hint = cardHintOf(current, person?.whereNow?.room ?? '', t);
  const total = person?.testTotal ?? 0;
  const showBar = current.step >= 0 && total > 0;
  const track = theme.dark ? 'rgba(255,255,255,0.14)' : 'rgba(11,16,48,0.08)';
  const meta = [
    total > 0 ? t('tracker.reportsReady', { ready: Math.min(total, person?.testReported ?? 0), total }) : '',
    (people?.length ?? 0) > 1 ? person?.patientName ?? '' : '',
    // Kept whole when the line wraps ("আরও ১ জন", not "আরও ১" over "জন").
    more > 0 ? t('dashboard.trackerMore', { count: more }).replace(/ /g, '\u00A0') : '',
  ].filter(Boolean);

  return (
    <Pressable
      onPress={() => onOpen?.(person)}
      accessibilityRole="button"
      accessibilityLabel={[t('tracker.title'), headline, hint].filter(Boolean).join(', ')}
      style={({ pressed }) => [styles.card, styles.live, { backgroundColor: tone.tint, opacity: pressed ? 0.9 : 1 }]}
    >
      <View style={styles.head}>
        <Text numberOfLines={1} style={[styles.eyebrow, { color: tone.color }]}>
          {t('tracker.title')}
        </Text>
        {/* A status, not a button: a dot and words, no box. */}
        <View style={styles.now}>
          <View style={[styles.nowDot, { backgroundColor: tone.color }]} />
          <Text style={[styles.nowText, { color: tone.color }]}>{t(captionKeyOf(day))}</Text>
        </View>
      </View>

      <View style={styles.row}>
        <View style={[styles.icon, styles.iconLive, { backgroundColor: theme.colors.surface }]}>
          <Icon name={current.icon} size={24} color={tone.color} />
        </View>
        <View style={styles.flex}>
          <Text numberOfLines={2} style={[styles.headline, { color: theme.colors.onSurface }]}>
            {headline}
          </Text>
          {hint ? (
            <Text numberOfLines={2} style={[styles.line, { color: theme.colors.onSurface }]}>
              {hint}
            </Text>
          ) : null}
        </View>
        <Icon name="chevron-right" size={22} color={tone.color} />
      </View>

      {showBar ? (
        <View style={styles.bar}>
          {STEP_KEYS.map((key, index) => {
            const done = current.step === 4 || index < current.step;
            const now = index === current.step;
            return (
              <View key={key} style={styles.barStep}>
                <View style={[styles.barLine, { backgroundColor: done || now ? tone.color : track }, now && styles.barNow]} />
                <Text
                  numberOfLines={1}
                  style={[styles.barLabel, { color: done || now ? theme.colors.onSurface : muted }, now && styles.barLabelNow]}
                >
                  {t(key)}
                </Text>
              </View>
            );
          })}
        </View>
      ) : null}

      {meta.length ? (
        // Two lines: a long name and "+1 more" do not fit one line of a 360dp phone in Bangla.
        <Text numberOfLines={2} style={[styles.meta, { color: muted }]}>
          {meta.join('  ·  ')}
        </Text>
      ) : null}
    </Pressable>
  );
});

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  card: {
    borderRadius: 22,
    paddingVertical: 14,
    paddingHorizontal: 14,
    gap: 12,
  },
  rest: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
  },
  embedded: {
    borderRadius: 0,
    paddingHorizontal: 0,
  },
  restIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  live: {
    gap: 14,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  icon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconLive: {
    width: 48,
    height: 48,
    borderRadius: 16,
  },
  title: {
    fontFamily: fontFamilies.semibold,
    fontSize: 15,
  },
  line: {
    fontFamily: fontFamilies.regular,
    fontSize: 12.5,
    lineHeight: 17,
    marginTop: 2,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  eyebrow: {
    flexShrink: 1,
    fontFamily: fontFamilies.semibold,
    fontSize: 12,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  now: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  nowDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  nowText: {
    fontFamily: fontFamilies.semibold,
    fontSize: 11.5,
  },
  headline: {
    fontFamily: fontFamilies.bold,
    fontSize: 17,
    lineHeight: 22,
  },
  bar: {
    flexDirection: 'row',
    gap: 6,
  },
  barStep: {
    flex: 1,
    gap: 6,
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
    fontSize: 11.5,
  },
  barLabelNow: {
    fontFamily: fontFamilies.semibold,
  },
  meta: {
    fontFamily: fontFamilies.medium,
    fontSize: 12.5,
  },
});

export default VisitTrackerCard;
