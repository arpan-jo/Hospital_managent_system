import { useCallback } from 'react';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { PortalDoctor } from '@app/core';
import { FindDoctorsStackParamList } from '../../../navigation/FindDoctorsStackNavigator';
import { useRequirePatientProfile } from '../../../hooks/useRequirePatientProfile';

/**
 * Opens a doctor's page from Find Doctors or from AI Doctor Match.
 *
 * A doctor's page is where the visit is booked, and a booking is always for a
 * complete patient profile — so, as on the portal, the page opens only once
 * the profile is complete; otherwise the patient is sent to finish it.
 */
export const useOpenDoctor = () => {
  const navigation =
    useNavigation<NativeStackNavigationProp<FindDoctorsStackParamList>>();
  const { ensureProfile } = useRequirePatientProfile();

  return useCallback(
    async (doctor: PortalDoctor) => {
      if (!doctor?.employeeId) return;
      if (!(await ensureProfile(doctor.employeeId))) return;
      navigation.navigate('DoctorDetails', { employeeId: doctor.employeeId });
    },
    [navigation, ensureProfile],
  );
};

export default useOpenDoctor;
