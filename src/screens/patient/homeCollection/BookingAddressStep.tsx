import React, { memo } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { ActivityIndicator, Text, useTheme } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { formatTaka } from '@app/core';
import { CustomInput, fontFamilies } from '@app/ui';
import LiveMap from '../../../components/LiveMap';
import { DONE } from './LabOrderCard';
import { ADDRESS_LABELS, zoneCharge } from './labOrderUi';
import type { NewLabOrderViewModel } from './useNewLabOrder';

/**
 * Step 2 — where the collector comes, as the portal's address screen asks:
 * "Use my location" (it picks the area and fills the address), the area (where the hospital has areas; one not open yet is shown, not
 * picked), the house and road, a landmark, the kind of place, and the mobile
 * number the collector calls — required, and a Bangladesh mobile.
 */
export const BookingAddressStep = memo<{ viewModel: NewLabOrderViewModel }>(function BookingAddressStep({ viewModel }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const muted = theme.colors.onSurfaceVariant;
  const [doneInk, doneTint] = theme.dark ? DONE.dark : DONE.light;
  const zone = viewModel?.zone ?? null;
  const phone = viewModel?.phone ?? '';
  const warnInk = theme.dark ? '#F5C26B' : '#8A5A00';
  const warnTint = theme.dark ? '#3A2E14' : '#FEF3E0';
  const locating = !!viewModel?.isLocating;
  const pinned = !!viewModel?.coords;
  const phoneHint = viewModel?.phoneOk
    ? ''
    : phone
      ? t('homeCollection.phoneInvalid')
      : t('homeCollection.phoneNeeded');

  return (
    <ScrollView
      style={styles.flex}
      contentContainerStyle={styles.form}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      {/* ── The pin: the area and the address from the phone's position ── */}
      {/* A card only around the map; the dashed button alone needs none. */}
      <View style={[styles.location, pinned && [styles.locationCard, { backgroundColor: theme.colors.surface }]]}>
        {viewModel?.coords ? (
          <LiveMap
            points={[{ lat: viewModel.coords?.lat ?? 0, lng: viewModel.coords?.lng ?? 0, label: t('map.you'), tone: 'brand' }]}
            height={170}
          />
        ) : null}
        <Pressable
          onPress={viewModel.locate}
          disabled={locating}
          accessibilityRole="button"
          accessibilityState={{ busy: locating }}
          style={({ pressed }) => [
            styles.locate,
            { borderColor: theme.colors.primary, backgroundColor: theme.colors.primaryContainer, opacity: pressed ? 0.85 : 1 },
          ]}
        >
          {locating ? (
            <ActivityIndicator size={18} color={theme.colors.primary} />
          ) : (
            <Icon name={pinned ? 'crosshairs-gps' : 'crosshairs'} size={20} color={theme.colors.primary} />
          )}
          <View style={styles.flex}>
            <Text style={[styles.locateText, { color: theme.colors.primary }]}>
              {locating
                ? t('homeCollection.location.finding')
                : pinned
                  ? t('homeCollection.location.update')
                  : t('homeCollection.location.use')}
            </Text>
            <Text style={[styles.locateHint, { color: muted }]}>
              {pinned ? t('homeCollection.location.pinned') : t('homeCollection.location.fillHint')}
            </Text>
          </View>
          {pinned && !locating ? <Icon name="check-circle" size={18} color={doneInk} /> : null}
        </Pressable>
        {viewModel?.locationNote ? (
          <View style={[styles.locationNote, { backgroundColor: warnTint }]}>
            <Icon name="map-marker-alert-outline" size={16} color={warnInk} />
            <Text style={[styles.locationNoteText, { color: warnInk }]}>{t(viewModel.locationNote)}</Text>
          </View>
        ) : null}
      </View>

      {viewModel?.isSetupLoading ? (
        <View style={styles.setupRow}>
          <ActivityIndicator size={16} color={theme.colors.primary} />
          <Text style={[styles.locateHint, { color: muted }]}>{t('homeCollection.areasLoading')}</Text>
        </View>
      ) : viewModel?.setupError !== null && viewModel?.setupError !== undefined ? (
        <View style={[styles.locationNote, { backgroundColor: warnTint }]}>
          <Icon name="map-marker-alert-outline" size={16} color={warnInk} />
          <Text style={[styles.locationNoteText, { color: warnInk }]}>
            {viewModel?.setupError || t('homeCollection.areasFailed')}
          </Text>
          <Pressable onPress={viewModel?.retrySetup} hitSlop={8} accessibilityRole="button">
            <Text style={[styles.retryText, { color: theme.colors.primary }]}>{t('reports.tryAgain')}</Text>
          </Pressable>
        </View>
      ) : null}

      {viewModel?.hasZones ? (
        <View style={styles.block}>
          <Text style={[styles.label, { color: theme.colors.onSurface }]}>{t('homeCollection.yourArea')} *</Text>
          <View style={styles.zones}>
            {(viewModel?.zones ?? []).map(row => {
              const open = row?.status === 'active';
              const active = open && row?.zoneId === zone?.zoneId;
              return (
                <Pressable
                  key={row?.zoneId}
                  disabled={!open}
                  onPress={() => viewModel.pickZone(row?.zoneId ?? 0)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active, disabled: !open }}
                  style={[
                    styles.zone,
                    {
                      backgroundColor: active ? theme.colors.primaryContainer : theme.colors.surface,
                      borderColor: active ? theme.colors.primary : theme.colors.outlineVariant,
                    },
                    !open && styles.zoneClosed,
                  ]}
                >
                  <Text style={[styles.zoneText, { color: active ? theme.colors.primary : theme.colors.onSurface }]}>
                    {open ? row?.zoneName : `${row?.zoneName ?? ''} · ${t('homeCollection.comingSoon')}`}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          {zone ? (
            <View style={[styles.zoneNote, { backgroundColor: doneTint }]}>
              <Icon name="check-circle-outline" size={16} color={doneInk} />
              <Text style={[styles.zoneNoteText, { color: theme.colors.onSurface }]}>
                <Text style={styles.strong}>{`${t('homeCollection.serviceAvailable')} · ${zone?.zoneName ?? ''}`}</Text>
                {` — ${t('homeCollection.charge')} ${formatTaka(zoneCharge(zone, viewModel?.totals?.tests ?? 0))}`}
                {(zone?.freeAbove ?? 0) > 0
                  ? ` · ${t('homeCollection.freeAbove', { amount: formatTaka(zone?.freeAbove) })}`
                  : ''}
              </Text>
            </View>
          ) : null}
        </View>
      ) : null}

      <CustomInput
        label={`${t('homeCollection.houseRoad')} *`}
        value={viewModel?.address ?? ''}
        onChangeText={viewModel.setAddress}
        placeholder={t('homeCollection.addressPlaceholder')}
        leftIcon="home-outline"
        multiline
        numberOfLines={2}
        compact
      />
      <CustomInput
        label={`${t('homeCollection.landmark')} (${t('homeCollection.optional')})`}
        value={viewModel?.landmark ?? ''}
        onChangeText={viewModel.setLandmark}
        placeholder={t('homeCollection.landmarkPlaceholder')}
        leftIcon="map-marker-radius-outline"
        compact
      />

      <View style={styles.block}>
        <Text style={[styles.label, { color: theme.colors.onSurface }]}>{t('homeCollection.addressType')}</Text>
        <View
          style={[styles.segment, { backgroundColor: theme.colors.surface, borderColor: theme.colors.outlineVariant }]}
        >
          {ADDRESS_LABELS.map(label => {
            const active = viewModel?.addressLabel === label;
            return (
              <Pressable
                key={label}
                onPress={() => viewModel.setAddressLabel(label)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                style={[styles.segmentItem, active && { backgroundColor: theme.colors.primaryContainer }]}
              >
                <Text style={[styles.segmentText, { color: active ? theme.colors.onPrimaryContainer : muted }]}>
                  {t(`homeCollection.addressLabel.${label}`)}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <CustomInput
        label={`${t('homeCollection.collectorPhone')} *`}
        value={phone}
        onChangeText={viewModel.setPhone}
        placeholder="01XXXXXXXXX"
        leftIcon="phone-outline"
        keyboardType="phone-pad"
        error={phone && !viewModel?.phoneOk ? phoneHint : undefined}
        compact
      />
      {!phone ? <Text style={[styles.hint, { color: muted }]}>{phoneHint}</Text> : null}
    </ScrollView>
  );
});

const styles = StyleSheet.create({
  setupRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 4,
  },
  retryText: {
    fontFamily: fontFamilies.semibold,
    fontSize: 13,
  },
  flex: {
    flex: 1,
  },
  form: {
    paddingHorizontal: 16,
    paddingBottom: 20,
    gap: 12,
  },
  block: {
    gap: 8,
  },
  label: {
    fontFamily: fontFamilies.semibold,
    fontSize: 13.5,
  },
  zones: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  zone: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  zoneClosed: {
    opacity: 0.55,
  },
  zoneText: {
    fontFamily: fontFamilies.semibold,
    fontSize: 13,
  },
  zoneNote: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  zoneNoteText: {
    flex: 1,
    fontFamily: fontFamilies.regular,
    fontSize: 12.5,
  },
  strong: {
    fontFamily: fontFamilies.semibold,
  },
  segment: {
    flexDirection: 'row',
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 4,
    gap: 4,
  },
  segmentItem: {
    flex: 1,
    alignItems: 'center',
    borderRadius: 9,
    paddingVertical: 8,
  },
  segmentText: {
    fontFamily: fontFamilies.semibold,
    fontSize: 13,
  },
  // The compact phone field keeps 3 below it and the form adds 12: -7 sets the hint 8 under the field.
  hint: {
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    marginTop: -7,
  },
  location: {
    gap: 8,
  },
  locationCard: {
    borderRadius: 16,
    padding: 12,
  },
  locate: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  locateText: {
    fontFamily: fontFamilies.semibold,
    fontSize: 14,
  },
  locateHint: {
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    marginTop: 1,
  },
  locationNote: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  locationNoteText: {
    flex: 1,
    fontFamily: fontFamilies.regular,
    fontSize: 12.5,
  },
});

export default BookingAddressStep;
