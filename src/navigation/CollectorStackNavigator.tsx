import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { CollectorJob } from '@app/core';
import CollectorHomeScreen from '../screens/collector/CollectorHomeScreen';
import CollectorJobScreen from '../screens/collector/CollectorJobScreen';
import FileViewerScreen, { FileViewerParams } from '../screens/common/fileViewer/FileViewerScreen';

/** The collector's four sections, as the portal's menu names them. */
export type CollectorTab = 'jobs' | 'route' | 'handover' | 'me';

export type CollectorStackParamList = {
  /** `tab` and `openedAt` — a menu row opening one section. */
  CollectorHome: { tab?: CollectorTab; openedAt?: number } | undefined;
  /** The list's copy shows at once; the screen then follows the job in the day's list. */
  CollectorJob: { orderId: number; job?: CollectorJob };
  /** A bill's invoice. */
  FileViewer: FileViewerParams;
};

const Stack = createNativeStackNavigator<CollectorStackParamList>();

/** Collector mode — the day, and one visit. */
export const CollectorStackNavigator = () => (
  <Stack.Navigator screenOptions={{ headerShown: false }}>
    <Stack.Screen name="CollectorHome" component={CollectorHomeScreen} />
    {/* One screen per job: opening another never reuses this one's inputs. */}
    <Stack.Screen
      name="CollectorJob"
      component={CollectorJobScreen}
      getId={({ params }) => String(params?.orderId ?? '')}
    />
    <Stack.Screen name="FileViewer" component={FileViewerScreen} />
  </Stack.Navigator>
);

export default CollectorStackNavigator;
