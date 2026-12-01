import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { LabOrder } from '@app/core';
import HomeCollectionIndex from '../screens/patient/homeCollection/HomeCollectionIndex';
import LabOrderDetailScreen from '../screens/patient/homeCollection/LabOrderDetailScreen';
import NewLabOrderScreen from '../screens/patient/homeCollection/NewLabOrderScreen';
import FileViewerScreen, { FileViewerParams } from '../screens/common/fileViewer/FileViewerScreen';

export type HomeCollectionStackParamList = {
  HomeCollectionList: undefined;
  /** The list's copy shows at once; the screen then follows the order by its id. */
  LabOrderDetail: { orderId: number; order?: LabOrder };
  NewLabOrder: undefined;
  /** The prescription sent with an order. */
  FileViewer: FileViewerParams;
};

const Stack = createNativeStackNavigator<HomeCollectionStackParamList>();

/** Home Collection — the orders, one order, and booking a new one. */
export const HomeCollectionStackNavigator = () => (
  <Stack.Navigator screenOptions={{ headerShown: false }}>
    <Stack.Screen name="HomeCollectionList" component={HomeCollectionIndex} />
    {/* One screen per order: opening another order never reuses this one's state. */}
    <Stack.Screen
      name="LabOrderDetail"
      component={LabOrderDetailScreen}
      getId={({ params }) => String(params?.orderId ?? '')}
    />
    <Stack.Screen name="NewLabOrder" component={NewLabOrderScreen} />
    <Stack.Screen name="FileViewer" component={FileViewerScreen} />
  </Stack.Navigator>
);

export default HomeCollectionStackNavigator;
