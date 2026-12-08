import React from 'react';
import { StyleSheet } from 'react-native';
import { useTheme } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { RouteProp, useRoute } from '@react-navigation/native';
import { SafeAreaView } from 'react-native-safe-area-context';
import ScreenHeader from '../../../components/ScreenHeader';
import { useFocusedStatusBar } from '../../../hooks/useFocusedStatusBar';
import { TrackerStackParamList } from '../../../navigation/TrackerStackNavigator';
import TrackerVisitBody from './TrackerVisitBody';

/** One family member's visits, opened from the people list; their days are switched on this screen. */
export const TrackerVisitScreen = () => {
  const theme = useTheme();
  const { t } = useTranslation();
  const { params } = useRoute<RouteProp<TrackerStackParamList, 'TrackerVisit'>>();
  const patientId = Number(params?.patientId ?? 0) || 0;
  useFocusedStatusBar(theme.dark ? 'light-content' : 'dark-content');

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.container, { backgroundColor: theme.colors.background }]}>
      <ScreenHeader title={t('tracker.title')} subtitle={params?.name ?? ''} leading="back" />
      <TrackerVisitBody patientId={patientId} />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});

export default TrackerVisitScreen;
