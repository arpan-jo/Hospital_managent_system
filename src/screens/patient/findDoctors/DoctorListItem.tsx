import React, { memo, useCallback, useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import {
  getFileUrl,
  groupThousands,
  PortalDoctor,
  stripHonorific,
} from '@app/core';
import { CustomAvatar, CustomButton, fontFamilies } from '@app/ui';
import { withAlpha } from '../../../components/ai/aiPalette';
import { DAY_ORDER, dayIndexOf, todayAbbr } from './weekdays';
import RatingChip from './reviews/RatingChip';
import { repeatsSpecialty } from './doctorText';

/** The green of "this doctor can be booked" — a status colour, the same in both themes. */
export const AVAILABLE_COLOR = '#1B9C5D';

/** "৳1,200". */
export const taka = (amount?: number | null): string =>
  `৳${groupThousands(amount ?? 0)}`;

/**
 * The week on one line, Monday first, as a strip of day tiles: the days the
 * doctor sits tinted in brand colour, today among them filled, the rest faded.
 * A doctor who cannot be booked shows no days at all, whatever their schedule
 * says.
 */
const WeekdayRow = memo<{ days: string[] }>(function WeekdayRow({ days }) {
  const theme = useTheme();
  const { t } = useTranslation();

  const openDays = useMemo(() => new Set(days ?? []), [days]);
  const today = todayAbbr();

  if (openDays.size === 0) {
    return (
      <View style={styles.metaRow}>
        <Icon name="calendar-month-outline" size={14} color={theme.colors.onSurfaceVariant} />
        <Text numberOfLines={1} style={[styles.metaText, { color: theme.colors.onSurfaceVariant }]}>
          {t('findDoctors.scheduleNotPublished')}
        </Text>
      </View>
    );
  }

  const openDayNames = DAY_ORDER.filter(day => openDays.has(day))
    .map(day => t(`days.${dayIndexOf(day)}`))
    .join(', ');

  return (
    <View
      accessible
      accessibilityLabel={t('findDoctors.availableOnDays', { days: openDayNames })}
      style={styles.weekRow}
    >
      {DAY_ORDER.map(day => {
        const isOpen = openDays.has(day);
        const isToday = isOpen && day === today;

        return (
          <View
            key={day}
            style={[
              styles.weekDayTile,
              isOpen && {
                backgroundColor: isToday
                  ? theme.colors.primary
                  : withAlpha(theme.colors.primary, 0.1),
              },
            ]}
          >
            <Text
              numberOfLines={1}
              style={[
                styles.weekDay,
                isOpen ? styles.weekDayOpen : styles.weekDayClosed,
                {
                  color: isToday
                    ? theme.colors.onPrimary
                    : isOpen
                    ? theme.colors.primary
                    : theme.colors.onSurfaceVariant,
                },
              ]}
            >
              {t(`days.${dayIndexOf(day)}`)}
            </Text>
          </View>
        );
      })}
    </View>
  );
});

interface DoctorListItemProps {
  doctor: PortalDoctor;
  /** Opens the doctor's page — where the profile is read and the visit is booked. */
  onOpen: (doctor: PortalDoctor) => void;
}

/**
 * A doctor in the directory: who they are and what they practise, the days
 * they sit, the fee and the way to book. Only what the doctor has is shown —
 * a department that repeats the specialty, or a location never given, takes no
 * line — so more doctors fit on a screen.
 */
export const DoctorListItem = memo<DoctorListItemProps>(
  function DoctorListItem({ doctor, onOpen }) {
    const theme = useTheme();
    const { t } = useTranslation();

    const handleOpen = useCallback(() => onOpen(doctor), [onOpen, doctor]);

    const photoUri = getFileUrl(doctor?.photoUrl);
    // "Dr. Ahsan Habib" would give every doctor the same initials.
    const initialsFrom = stripHonorific(doctor?.fullName) || doctor?.fullName || '?';
    const isAvailable = Boolean(doctor?.isAvailable);
    const experienceYears = doctor?.experienceYears ?? 0;
    const fee = doctor?.consultationFee ?? 0;

    const specialty = doctor?.specialty?.trim() || '';
    const department = doctor?.departmentName?.trim() || '';
    // The specialty leads; the department follows it only when it adds something.
    const field = specialty || department;
    const extraDepartment =
      specialty && department && !repeatsSpecialty(specialty, department) ? department : '';
    const location = doctor?.location?.trim() || '';

    return (
      <Pressable
        onPress={handleOpen}
        style={({ pressed }) => [
          styles.card,
          {
            backgroundColor: theme.colors.surface,
            borderColor: theme.colors.outlineVariant,
            opacity: pressed ? 0.94 : 1,
          },
        ]}
      >
        <View style={styles.topRow}>
          <View style={styles.avatarWrap}>
            <CustomAvatar
              type={photoUri ? 'image' : 'text'}
              value={photoUri || initialsFrom}
              fallback={initialsFrom}
              size={50}
            />
            <View
              accessible
              accessibilityLabel={t(isAvailable ? 'findDoctors.available' : 'findDoctors.notAvailable')}
              style={[
                styles.statusDot,
                {
                  backgroundColor: isAvailable ? AVAILABLE_COLOR : theme.colors.onSurfaceVariant,
                  borderColor: theme.colors.surface,
                },
              ]}
            />
          </View>

          <View style={styles.info}>
            {/* Titles make names long ("Assoc. Prof. Dr. Md. …"): two lines before it is cut. */}
            <Text numberOfLines={2} style={[styles.name, { color: theme.colors.onSurface }]}>
              {doctor?.fullName || t('common.na')}
            </Text>
            <Text numberOfLines={1} style={styles.field}>
              <Text style={{ color: field ? theme.colors.primary : theme.colors.onSurfaceVariant }}>
                {field || t('findDoctors.specialtyNotListed')}
              </Text>
              {extraDepartment ? (
                <Text style={[styles.department, { color: theme.colors.onSurfaceVariant }]}>
                  {` · ${extraDepartment}`}
                </Text>
              ) : null}
            </Text>
            {experienceYears > 0 || doctor?.reviewCount ? (
              <View style={styles.pillRow}>
                {experienceYears > 0 ? (
                  <View style={[styles.expPill, { backgroundColor: withAlpha(theme.colors.primary, 0.08) }]}>
                    <Icon name="briefcase-outline" size={11} color={theme.colors.primary} />
                    <Text style={[styles.expText, { color: theme.colors.primary }]}>
                      {t('findDoctors.yearsExp', { count: experienceYears })}
                    </Text>
                  </View>
                ) : null}
                <RatingChip average={doctor?.averageRating} count={doctor?.reviewCount} />
              </View>
            ) : null}
          </View>

          <Icon name="chevron-right" size={20} color={theme.colors.onSurfaceVariant} />
        </View>

        <View style={styles.meta}>
          <WeekdayRow days={isAvailable ? doctor?.availableDays ?? [] : []} />
          {location ? (
            <View style={styles.metaRow}>
              <Icon name="map-marker-outline" size={14} color={theme.colors.onSurfaceVariant} />
              <Text numberOfLines={1} style={[styles.metaText, { color: theme.colors.onSurface }]}>
                {location}
              </Text>
            </View>
          ) : null}
        </View>

        <View style={[styles.bottomRow, { borderTopColor: theme.colors.outlineVariant }]}>
          {fee > 0 ? (
            <Text style={[styles.fee, { color: theme.colors.primary }]}>
              {taka(fee)}
              <Text style={[styles.feeUnit, { color: theme.colors.onSurfaceVariant }]}>
                {` ${t('findDoctors.perVisit')}`}
              </Text>
            </Text>
          ) : (
            <Text style={[styles.feeUnit, { color: theme.colors.onSurfaceVariant }]}>
              {t('findDoctors.feeOnRequest')}
            </Text>
          )}
          <CustomButton
            icon={isAvailable ? 'calendar-plus' : 'account-outline'}
            // Paper's tonal mode takes `secondaryContainer`, which the theme
            // leaves at Paper's lilac — so the soft blue is set here.
            buttonColor={isAvailable ? undefined : theme.colors.primaryContainer}
            textColor={isAvailable ? undefined : theme.colors.onPrimaryContainer}
            onPress={handleOpen}
            style={styles.openButton}
            labelStyle={styles.openButtonLabel}
          >
            {t(isAvailable ? 'findDoctors.bookNow' : 'findDoctors.viewProfile')}
          </CustomButton>
        </View>
      </Pressable>
    );
  },
);

const styles = StyleSheet.create({
  card: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 14,
    marginBottom: 12,
    boxShadow: '0px 4px 14px rgba(21, 30, 79, 0.06)',
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  // Sized to the avatar, so the dot sits on its corner and not the row's.
  avatarWrap: {
    alignSelf: 'flex-start',
  },
  statusDot: {
    position: 'absolute',
    right: -1,
    bottom: -1,
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 2.5,
  },
  info: {
    flex: 1,
  },
  name: {
    fontFamily: fontFamilies.semibold,
    fontSize: 16,
  },
  field: {
    fontFamily: fontFamilies.medium,
    fontSize: 13,
    marginTop: 3,
  },
  department: {
    fontFamily: fontFamilies.regular,
  },
  pillRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
    marginTop: 6,
  },
  expPill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  expText: {
    fontFamily: fontFamilies.semibold,
    fontSize: 10.5,
  },
  meta: {
    gap: 8,
    marginTop: 12,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  metaText: {
    flex: 1,
    fontFamily: fontFamilies.regular,
    fontSize: 12.5,
  },
  weekRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 4,
  },
  weekDayTile: {
    minWidth: 32,
    borderRadius: 7,
    paddingHorizontal: 4,
    paddingVertical: 3,
    alignItems: 'center',
  },
  weekDay: {
    fontSize: 10.5,
  },
  weekDayOpen: {
    fontFamily: fontFamilies.semibold,
  },
  weekDayClosed: {
    fontFamily: fontFamilies.regular,
    opacity: 0.5,
  },
  bottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
  },
  fee: {
    fontFamily: fontFamilies.bold,
    fontSize: 17,
  },
  feeUnit: {
    fontFamily: fontFamilies.regular,
    fontSize: 12,
  },
  openButton: {
    marginVertical: 0,
    paddingVertical: 0,
    borderRadius: 12,
  },
  openButtonLabel: {
    fontSize: 13,
    marginVertical: 9,
  },
});

export default DoctorListItem;
