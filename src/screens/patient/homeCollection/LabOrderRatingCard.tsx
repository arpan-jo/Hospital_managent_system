import React, { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { LabOrder } from '@app/core';
import { CustomButton, CustomInput, fontFamilies } from '@app/ui';
import Stars from '../findDoctors/reviews/Stars';
import { DetailCard } from '../reports/RecordDetail';
import { useLabOrderRating } from './useLabOrderRating';

interface LabOrderRatingCardProps {
  order: LabOrder;
  /** The order as the server answered after the rating — null when it sent none. */
  onSaved: (updated: LabOrder | null) => void;
}

/** "How was your home collection?" — stars, a comment, and the button, as on the portal. */
export const LabOrderRatingCard = memo<LabOrderRatingCardProps>(function LabOrderRatingCard({ order, onSaved }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const viewModel = useLabOrderRating(order, onSaved);

  return (
    <DetailCard>
      <Text style={[styles.title, { color: theme.colors.onSurface }]}>{t('homeCollection.rateTitle')}</Text>
      <View style={styles.stars}>
        <Stars value={viewModel?.rating ?? 0} size={32} onPick={viewModel.setRating} />
      </View>
      <CustomInput
        label={t('homeCollection.rateComment')}
        value={viewModel?.comment ?? ''}
        onChangeText={viewModel.setComment}
        placeholder={t('homeCollection.ratePlaceholder')}
        multiline
        numberOfLines={2}
        compact
        style={styles.comment}
      />
      <CustomButton
        mode={viewModel?.isSent ? 'outlined' : 'contained'}
        icon={viewModel?.isSent ? 'check' : 'send'}
        onPress={viewModel.save}
        loading={viewModel?.isSaving}
        disabled={!viewModel?.canSave}
        style={styles.button}
      >
        {viewModel?.isSent
          ? t('homeCollection.rateSent')
          : viewModel?.hasRating
            ? t('homeCollection.rateUpdate')
            : t('homeCollection.rateSubmit')}
      </CustomButton>
    </DetailCard>
  );
});

const styles = StyleSheet.create({
  title: {
    fontFamily: fontFamilies.bold,
    fontSize: 15,
  },
  // Centred, as the doctor-rating form has them.
  stars: {
    alignItems: 'center',
    marginVertical: 10,
  },
  comment: {
    marginTop: 0,
  },
  button: {
    borderRadius: 12,
    marginTop: 10,
  },
});

export default LabOrderRatingCard;
