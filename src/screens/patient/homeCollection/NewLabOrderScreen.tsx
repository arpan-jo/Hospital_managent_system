import React, { useCallback, useLayoutEffect, useRef } from 'react';
import { BackHandler, StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { formatLongDate, formatTaka } from '@app/core';
import { CustomButton, fontFamilies } from '@app/ui';
import ScreenHeader from '../../../components/ScreenHeader';
import { useFocusedStatusBar } from '../../../hooks/useFocusedStatusBar';
import { useKeyboardOverlap } from '../../../hooks/useKeyboardOverlap';
import { useMonthNames } from '../../../hooks/useMonthNames';
import { HomeCollectionStackParamList } from '../../../navigation/HomeCollectionStackNavigator';
import BookingAddressStep from './BookingAddressStep';
import BookingReviewStep from './BookingReviewStep';
import BookingTestsStep from './BookingTestsStep';
import BookingTimeStep from './BookingTimeStep';
import { zoneCharge } from './labOrderUi';
import { BookingStep, useNewLabOrder } from './useNewLabOrder';

const STEP_KEYS = [
  'homeCollection.stepTests',
  'homeCollection.stepAddress',
  'homeCollection.stepTime',
  'homeCollection.stepConfirm',
] as const;

/**
 * Booking a home collection, as the portal's four screens: the tests, the
 * address, the day and time, and the review — on a phone, one full screen with
 * the steps on top and the way on pinned to the bottom, above the keyboard.
 * Back goes a step back. Once placed, the new order opens, with its door OTP.
 */
export const NewLabOrderScreen = () => {
  const theme = useTheme();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const months = useMonthNames();
  const navigation = useNavigation<NativeStackNavigationProp<HomeCollectionStackParamList>>();
  const viewModel = useNewLabOrder();
  const rootRef = useRef<View>(null);
  const { overlap, isKeyboardOpen, remeasure } = useKeyboardOverlap(rootRef);
  useFocusedStatusBar(theme.dark ? 'light-content' : 'dark-content');

  const muted = theme.colors.onSurfaceVariant;
  const { step, setStep } = viewModel;

  // The iOS edge swipe would leave the whole booking; past the first step it is off,
  // so going back is one step at a time, as with the header and Android back.
  useLayoutEffect(() => {
    navigation?.setOptions?.({ gestureEnabled: step === 1 });
  }, [navigation, step]);

  const goBack = useCallback(() => {
    if (step > 1) {
      setStep((step - 1) as BookingStep);
      return;
    }
    if (navigation?.canGoBack?.()) navigation.goBack();
  }, [step, setStep, navigation]);

  useFocusEffect(
    useCallback(() => {
      const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
        if (step > 1) {
          setStep((step - 1) as BookingStep);
          return true;
        }
        return false;
      });
      return () => subscription?.remove?.();
    }, [step, setStep]),
  );

  const place = useCallback(async () => {
    const order = await viewModel.place();
    if (!order) return;
    // The new order, with the OTP the patient will tell the collector.
    if (order?.orderId) navigation.replace('LabOrderDetail', { orderId: order?.orderId, order });
    else if (navigation?.canGoBack?.()) navigation.goBack();
  }, [viewModel, navigation]);

  // Over the keyboard the bar needs no room for the gesture bar.
  const footerBottom = isKeyboardOpen ? 12 : insets.bottom + 12;
  const testCount = viewModel?.picked?.length ?? 0;
  const zone = viewModel?.zone ?? null;
  const addressStatus = viewModel?.addressMissing
    ? t(viewModel.addressMissing)
    : zone
      ? `${zone?.zoneName ?? ''} · ${t('homeCollection.charge')} ${formatTaka(zoneCharge(zone, viewModel?.totals?.tests ?? 0))}`
      : t('homeCollection.readyForTime');

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.container, { backgroundColor: theme.colors.background }]}>
      <View ref={rootRef} onLayout={remeasure} style={[styles.container, { paddingBottom: overlap }]}>
        <ScreenHeader
          title={t('homeCollection.book')}
          subtitle={t('homeCollection.stepOf', { step, total: STEP_KEYS.length, label: t(STEP_KEYS[step - 1] ?? '') })}
          leading="back"
          onLeadingPress={goBack}
        />

        {/* ── The four steps, on a surface strip so the ones not reached yet still show ── */}
        <View
          style={[styles.steps, { backgroundColor: theme.colors.surface, borderColor: theme.colors.outlineVariant }]}
        >
          {STEP_KEYS.map((key, index) => {
            const number = index + 1;
            const reached = step >= number;
            return (
              <React.Fragment key={key}>
                <View style={styles.stepItem}>
                  <View style={[styles.stepDot, { backgroundColor: reached ? theme.colors.primary : theme.colors.surfaceVariant }]}>
                    {step > number ? (
                      <Icon name="check" size={12} color={theme.colors.onPrimary} />
                    ) : (
                      <Text style={[styles.stepNumber, { color: reached ? theme.colors.onPrimary : muted }]}>{number}</Text>
                    )}
                  </View>
                  {step === number ? (
                    <Text numberOfLines={1} style={[styles.stepLabel, { color: theme.colors.onSurface }]}>
                      {t(key)}
                    </Text>
                  ) : null}
                </View>
                {index < STEP_KEYS.length - 1 ? (
                  <View style={[styles.stepBar, { backgroundColor: step > number ? theme.colors.primary : theme.colors.outlineVariant }]} />
                ) : null}
              </React.Fragment>
            );
          })}
        </View>

        {step === 1 ? <BookingTestsStep viewModel={viewModel} /> : null}
        {step === 2 ? <BookingAddressStep viewModel={viewModel} /> : null}
        {step === 3 ? <BookingTimeStep viewModel={viewModel} /> : null}
        {step === 4 ? <BookingReviewStep viewModel={viewModel} onEdit={setStep} /> : null}

        {/* ── Where it stands, and the way on ── */}
        <View
          style={[
            styles.footer,
            { backgroundColor: theme.colors.surface, borderTopColor: theme.colors.outlineVariant, paddingBottom: footerBottom },
          ]}
        >
          {step === 1 ? (
            <>
              <View style={styles.flex}>
                <Text style={[styles.footerMain, { color: theme.colors.onSurface }]}>
                  <Text style={[styles.footerCount, { color: muted }]}>
                    {`${t('homeCollection.testCount', { count: testCount })} · `}
                  </Text>
                  {formatTaka(viewModel?.subtotal)}
                </Text>
                {testCount ? (
                  <Text style={[styles.footerHint, { color: muted }]}>{t('homeCollection.chargeLater')}</Text>
                ) : null}
              </View>
              <CustomButton onPress={() => setStep(2)} disabled={!viewModel?.canContinueTests} style={styles.footerButton}>
                {t('homeCollection.continue')}
              </CustomButton>
            </>
          ) : null}

          {step === 2 ? (
            <>
              <Text numberOfLines={2} style={[styles.flex, styles.footerHint, { color: muted }]}>
                {addressStatus}
              </Text>
              <CustomButton onPress={() => setStep(3)} disabled={!viewModel?.canContinueAddress} style={styles.footerButton}>
                {t('homeCollection.chooseTime')}
              </CustomButton>
            </>
          ) : null}

          {step === 3 ? (
            <>
              <View style={styles.flex}>
                <Text numberOfLines={1} style={[styles.footerHint, { color: muted }]}>
                  {viewModel?.date ? formatLongDate(viewModel?.date, months) : ''}
                </Text>
                <Text numberOfLines={1} style={[styles.footerMain, { color: theme.colors.onSurface }]}>
                  {viewModel?.whenLabel || t('homeCollection.pickTime')}
                </Text>
              </View>
              <CustomButton onPress={() => setStep(4)} disabled={!viewModel?.canContinueTime} style={styles.footerButton}>
                {t('homeCollection.continue')}
              </CustomButton>
            </>
          ) : null}

          {step === 4 ? (
            <>
              <View style={styles.flex}>
                <Text style={[styles.footerHint, { color: muted }]}>{t('homeCollection.cashAtDoor')}</Text>
                <Text style={[styles.footerMain, { color: theme.colors.onSurface }]}>{formatTaka(viewModel?.payable)}</Text>
              </View>
              <CustomButton
                icon="truck-fast-outline"
                onPress={place}
                disabled={!viewModel?.canPlace}
                loading={viewModel?.isPlacing}
                style={styles.footerButton}
              >
                {t('homeCollection.confirmOrder')}
              </CustomButton>
            </>
          ) : null}
        </View>
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  steps: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 16,
    marginBottom: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
  },
  stepItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  stepDot: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepNumber: {
    fontFamily: fontFamilies.bold,
    fontSize: 11,
  },
  stepLabel: {
    fontFamily: fontFamilies.semibold,
    fontSize: 12.5,
    maxWidth: 120,
  },
  stepBar: {
    flex: 1,
    height: 2,
    borderRadius: 1,
    marginHorizontal: 8,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  footerMain: {
    fontFamily: fontFamilies.bold,
    fontSize: 16,
  },
  footerCount: {
    fontFamily: fontFamilies.regular,
    fontSize: 13,
  },
  footerHint: {
    fontFamily: fontFamilies.regular,
    fontSize: 12,
  },
  footerButton: {
    borderRadius: 12,
    marginVertical: 0,
  },
});

export default NewLabOrderScreen;
