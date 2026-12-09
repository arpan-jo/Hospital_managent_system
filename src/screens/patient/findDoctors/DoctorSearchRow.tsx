import React, { memo, useCallback } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { getFileUrl, PortalDoctor, stripHonorific } from '@app/core';
import { CustomAvatar, fontFamilies } from '@app/ui';
import { AVAILABLE_COLOR, taka } from './DoctorListItem';
import { splitOnMatch } from './doctorText';

/** The text, with the part that matched the search in the brand colour. */
const Highlighted = ({
  text,
  query,
  color,
}: {
  text: string;
  query: string;
  color: string;
}) => {
  const parts = splitOnMatch(text, query);
  if (!parts) return <>{text}</>;

  return (
    <>
      {parts[0]}
      <Text style={[styles.hit, { color }]}>{parts[1]}</Text>
      {parts[2]}
    </>
  );
};

interface DoctorSearchRowProps {
  doctor: PortalDoctor;
  /** What was typed — the part of the name or specialty it matched is marked. */
  query: string;
  onOpen: (doctor: PortalDoctor) => void;
  /** The last row of the group has no rule under it. */
  isLast?: boolean;
}

/**
 * One search result: a short row, so that several fit above the keyboard while
 * the patient is still typing. Opens the doctor's page, as the full card does.
 */
export const DoctorSearchRow = memo<DoctorSearchRowProps>(function DoctorSearchRow({
  doctor,
  query,
  onOpen,
  isLast,
}) {
  const theme = useTheme();
  const { t } = useTranslation();

  const handleOpen = useCallback(() => onOpen(doctor), [onOpen, doctor]);

  const photoUri = getFileUrl(doctor?.photoUrl);
  // "Dr. Ahsan Habib" would give every doctor the same initials.
  const initialsFrom = stripHonorific(doctor?.fullName) || doctor?.fullName || '?';
  const isAvailable = Boolean(doctor?.isAvailable);
  const fee = doctor?.consultationFee ?? 0;
  const specialty =
    doctor?.specialty || doctor?.departmentName || t('findDoctors.specialtyNotListed');

  return (
    <Pressable
      onPress={handleOpen}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.row,
        !isLast && { borderBottomWidth: 1, borderBottomColor: theme.colors.outlineVariant },
        pressed && { backgroundColor: theme.colors.primaryContainer },
      ]}
    >
      <View>
        <CustomAvatar
          type={photoUri ? 'image' : 'text'}
          value={photoUri || initialsFrom}
          fallback={initialsFrom}
          size={42}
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
        <Text numberOfLines={1} style={[styles.name, { color: theme.colors.onSurface }]}>
          <Highlighted
            text={doctor?.fullName || t('common.na')}
            query={query}
            color={theme.colors.primary}
          />
        </Text>
        <View style={styles.subRow}>
          <Text numberOfLines={1} style={[styles.specialty, { color: theme.colors.onSurfaceVariant }]}>
            <Highlighted text={specialty} query={query} color={theme.colors.primary} />
          </Text>
          {/* A row this short has room for a fee, not for "Fee on request" — the doctor's page says that. */}
          {fee > 0 ? (
            <Text style={[styles.fee, { color: theme.colors.primary }]}>{` · ${taka(fee)}`}</Text>
          ) : null}
        </View>
      </View>

      <Icon name="chevron-right" size={20} color={theme.colors.onSurfaceVariant} />
    </Pressable>
  );
});

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 64,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  statusDot: {
    position: 'absolute',
    right: -1,
    bottom: -1,
    width: 13,
    height: 13,
    borderRadius: 7,
    borderWidth: 2,
  },
  info: {
    flex: 1,
    gap: 3,
  },
  name: {
    fontFamily: fontFamilies.semibold,
    fontSize: 15,
  },
  hit: {
    fontFamily: fontFamilies.bold,
  },
  subRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  specialty: {
    flexShrink: 1,
    fontFamily: fontFamilies.regular,
    fontSize: 13,
  },
  fee: {
    flexShrink: 0,
    fontFamily: fontFamilies.semibold,
    fontSize: 13,
  },
});

export default DoctorSearchRow;
