import React, { memo, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { MedicineSlot, TodayMedicine, takenLogDay, to12Hour } from '@app/core';
import { fontFamilies } from '@app/ui';
import { doseKey } from './useTodayMedicines';

/** Doses an open slot shows before "Show N more". */
const FIRST_DOSES = 4;

/** [ink, tint] in light and dark. */
const TONE = {
  done: { light: ['#1B7A43', '#E3F6EA'], dark: ['#6FD3A0', '#173126'] },
  missed: { light: ['#8F5B00', '#FFF4DB'], dark: ['#F2C46B', '#3A2E14'] },
} as const;

interface SlotGroup {
  slot: MedicineSlot;
  medicines: TodayMedicine[];
}

interface CompactSlotsProps {
  groups: SlotGroup[];
  log: Record<string, boolean> | undefined;
  slotTimes: Partial<Record<MedicineSlot, string>> | undefined;
  slotState: (slot: MedicineSlot) => 'now' | 'past' | null;
  onToggle: (prescriptionId: number, slot: MedicineSlot) => void;
  /** Open at first: the next slot with a dose still to take, or none. */
  openFirst: MedicineSlot | null;
  /** Whose dose it is, on each row — for a list that covers a family. */
  showPatient: boolean;
  slotLook: Record<MedicineSlot, { icon: string; color: string }>;
}

/**
 * Today's slots for Home, short however many medicines there are: each slot
 * is one line (how many, all taken or how many not), and only the slot due
 * next is open. An open slot shows its first few doses, the rest behind
 * "Show N more". The doses are ticked here as on the full list.
 */
export const CompactSlots = memo<CompactSlotsProps>(function CompactSlots({
  groups,
  log,
  slotTimes,
  slotState,
  onToggle,
  openFirst,
  showPatient,
  slotLook,
}) {
  const theme = useTheme();
  const { t } = useTranslation();
  const muted = theme.colors.onSurfaceVariant;
  const line = theme.colors.outlineVariant;
  const done = TONE.done[theme.dark ? 'dark' : 'light'];
  const missed = TONE.missed[theme.dark ? 'dark' : 'light'];

  // The slot opened at first is chosen once a day: ticking its last dose does
  // not shut it under the patient's finger.
  const day = takenLogDay();
  const first = useRef<{ day: string; slot: MedicineSlot | null } | null>(null);
  if (first.current?.day !== day) first.current = { day, slot: openFirst ?? null };

  // What the patient opened or shut, and which slots show every dose — today's only.
  const [opened, setOpened] = useState<{ day: string; slots: Partial<Record<MedicineSlot, boolean>> }>({
    day,
    slots: {},
  });
  const [whole, setWhole] = useState<{ day: string; slots: Partial<Record<MedicineSlot, boolean>> }>({
    day,
    slots: {},
  });
  const openNow = opened?.day === day ? opened?.slots ?? {} : {};
  const wholeNow = whole?.day === day ? whole?.slots ?? {} : {};
  const isOpen = (slot: MedicineSlot) => openNow?.[slot] ?? slot === first.current?.slot;

  const toggleSlot = (slot: MedicineSlot) =>
    setOpened({ day, slots: { ...openNow, [slot]: !isOpen(slot) } });
  const showWhole = (slot: MedicineSlot) => setWhole({ day, slots: { ...wholeNow, [slot]: true } });

  return (
    <View>
      {(groups ?? []).map(group => {
        const slot = group?.slot;
        if (!slot) return null;
        const medicines = group?.medicines ?? [];
        const look = slotLook?.[slot];
        const open = isOpen(slot);
        const state = slotState?.(slot) ?? null;
        const left = medicines.filter(item => !log?.[doseKey(item?.prescriptionId, slot)])?.length ?? 0;
        const name = t(`todayMedicines.slot.${slot}`);
        const time = slotTimes?.[slot] ? to12Hour(slotTimes?.[slot] ?? '') : '';
        const count = t('todayMedicines.medicineCount', { count: medicines?.length ?? 0 });
        const status =
          left === 0
            ? { text: t('todayMedicines.slotAllTaken'), ink: done[0], tint: done[1], icon: 'check' }
            : state === 'past'
              ? { text: t('todayMedicines.notTaken', { count: left }), ink: missed[0], tint: missed[1], icon: '' }
              : state === 'now'
                ? { text: t('todayMedicines.now'), ink: theme.colors.onPrimary, tint: theme.colors.primary, icon: '' }
                : null;
        const shown = open ? (wholeNow?.[slot] ? medicines : medicines?.slice?.(0, FIRST_DOSES) ?? []) : [];
        const hidden = open ? Math.max(0, (medicines?.length ?? 0) - (shown?.length ?? 0)) : 0;

        return (
          <View key={slot} style={[styles.slot, { borderTopColor: line }]}>
            <Pressable
              onPress={() => toggleSlot(slot)}
              accessibilityRole="button"
              accessibilityState={{ expanded: open }}
              accessibilityLabel={[name, time, count, status?.text].filter(Boolean).join(', ')}
              style={({ pressed }) => [styles.slotHead, { opacity: pressed ? 0.7 : 1 }]}
            >
              <Icon name={look?.icon ?? 'pill'} size={19} color={look?.color ?? theme.colors.primary} />
              <View style={styles.flex}>
                <Text numberOfLines={1} style={[styles.slotName, { color: theme.colors.onSurface }]}>
                  {name}
                  {time ? <Text style={[styles.slotTime, { color: muted }]}>{`  ·  ${time}`}</Text> : null}
                </Text>
                <Text style={[styles.slotCount, { color: muted }]}>{count}</Text>
              </View>
              {status ? (
                <View style={[styles.pill, { backgroundColor: status.tint }]}>
                  {status.icon ? <Icon name={status.icon} size={13} color={status.ink} /> : null}
                  <Text style={[styles.pillText, { color: status.ink }]}>{status.text}</Text>
                </View>
              ) : null}
              <Icon name={open ? 'chevron-up' : 'chevron-down'} size={20} color={muted} />
            </Pressable>

            {shown?.map((item, index) => {
              const key = doseKey(item?.prescriptionId, slot);
              const taken = !!log?.[key];
              const sub = [item?.dosage, item?.instructions].filter(Boolean).join(' · ');
              return (
                <Pressable
                  key={key}
                  onPress={() => onToggle?.(item?.prescriptionId, slot)}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: taken }}
                  accessibilityLabel={item?.medicine ?? ''}
                  style={({ pressed }) => [
                    styles.dose,
                    index > 0 ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: line } : null,
                    { opacity: pressed ? 0.7 : 1 },
                  ]}
                >
                  <View
                    style={[
                      styles.check,
                      {
                        borderColor: taken ? done[0] : theme.colors.outline,
                        backgroundColor: taken ? done[0] : 'transparent',
                      },
                    ]}
                  >
                    {taken ? <Icon name="check" size={14} color={theme.colors.surface} /> : null}
                  </View>
                  <View style={styles.flex}>
                    <Text
                      numberOfLines={2}
                      style={[
                        styles.doseName,
                        { color: taken ? muted : theme.colors.onSurface },
                        taken ? styles.struck : null,
                      ]}
                    >
                      {item?.medicine}
                    </Text>
                    {sub ? (
                      <Text numberOfLines={2} style={[styles.doseSub, { color: muted }]}>
                        {sub}
                      </Text>
                    ) : null}
                    {showPatient && item?.patientName ? (
                      <Text numberOfLines={1} style={[styles.dosePatient, { color: theme.colors.primary }]}>
                        {item.patientName}
                      </Text>
                    ) : null}
                  </View>
                </Pressable>
              );
            })}

            {hidden > 0 ? (
              <Pressable
                onPress={() => showWhole(slot)}
                accessibilityRole="button"
                style={({ pressed }) => [
                  styles.more,
                  { backgroundColor: theme.colors.background, opacity: pressed ? 0.7 : 1 },
                ]}
              >
                <Text style={[styles.moreText, { color: theme.colors.primary }]}>
                  {t('todayMedicines.showMore', { count: hidden })}
                </Text>
              </Pressable>
            ) : null}
          </View>
        );
      })}
    </View>
  );
});

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  slot: {
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  slotHead: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
  },
  slotName: {
    fontFamily: fontFamilies.semibold,
    fontSize: 14.5,
  },
  slotTime: {
    fontFamily: fontFamilies.regular,
    fontSize: 13.5,
  },
  slotCount: {
    fontFamily: fontFamilies.regular,
    fontSize: 12.5,
    marginTop: 1,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  pillText: {
    fontFamily: fontFamilies.semibold,
    fontSize: 11.5,
  },
  dose: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 8,
    paddingLeft: 2,
  },
  check: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  doseName: {
    fontFamily: fontFamilies.semibold,
    fontSize: 14.5,
  },
  struck: {
    textDecorationLine: 'line-through',
  },
  doseSub: {
    fontFamily: fontFamilies.regular,
    fontSize: 12.5,
    lineHeight: 17,
    marginTop: 1,
  },
  dosePatient: {
    fontFamily: fontFamilies.medium,
    fontSize: 11.5,
    marginTop: 2,
  },
  more: {
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
    marginBottom: 10,
  },
  moreText: {
    fontFamily: fontFamilies.semibold,
    fontSize: 13.5,
  },
});

export default CompactSlots;
