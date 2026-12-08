import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import TrackerHomeScreen from '../screens/patient/tracker/TrackerHomeScreen';
import TrackerVisitScreen from '../screens/patient/tracker/TrackerVisitScreen';

export type TrackerStackParamList = {
  /** Everyone on the account; with one person, that person's visits straight away. */
  TrackerHome: undefined;
  /** One person's visits — their days are switched on the screen itself. */
  TrackerVisit: { patientId: number; name: string };
};

const Stack = createNativeStackNavigator<TrackerStackParamList>();

/** The drawer's "Tracker" screen, opened from Home's card (it has no menu item) — its own back stack, own headers. */
export const TrackerStackNavigator = () => (
  <Stack.Navigator screenOptions={{ headerShown: false }}>
    <Stack.Screen name="TrackerHome" component={TrackerHomeScreen} />
    <Stack.Screen name="TrackerVisit" component={TrackerVisitScreen} />
  </Stack.Navigator>
);

export default TrackerStackNavigator;
