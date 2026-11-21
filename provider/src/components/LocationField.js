import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import LocationSelectScreen from '../screens/shared/LocationSelectScreen';
import { COLORS, SPACING, RADIUS, FONTS } from '../constants/theme';
import { MapPin } from '../constants/icons';

export default function LocationField({ value, onChange, title, error }) {
  const [modalVisible, setModalVisible] = useState(false);

  const handleConfirm = (locationData) => {
    onChange(locationData);
    setModalVisible(false);
  };

  return (
    <View style={styles.container}>
      <View style={[styles.fieldBox, error && styles.fieldBoxError]}>
        <View style={styles.iconBox}>
          <MapPin color={error ? COLORS.danger : COLORS.brand} size={20} />
        </View>
        <View style={styles.content}>
          {value ? (
            <>
              {value.address ? (
                <Text style={styles.addressText} numberOfLines={2}>{value.address}</Text>
              ) : null}
              <Text style={styles.coordText}>
                {value.latitude?.toFixed(6)}, {value.longitude?.toFixed(6)}
              </Text>
            </>
          ) : (
            <Text style={styles.emptyText}>No location selected</Text>
          )}
        </View>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={value ? 'Change pickup location' : 'Select pickup location'}
          style={styles.actionBtn} 
          onPress={() => setModalVisible(true)}
        >
          <Text style={styles.actionBtnText}>
            {value ? 'Change' : 'Select'}
          </Text>
        </TouchableOpacity>
      </View>
      
      {error ? <Text style={styles.errorText}>{error}</Text> : null}

      {modalVisible && <LocationSelectScreen
        visible={modalVisible}
        initialLocation={value}
        title={title}
        onConfirm={handleConfirm}
        onCancel={() => setModalVisible(false)}
      />}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { width: '100%' },
  fieldBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surfaceLight,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
  },
  fieldBoxError: {
    borderColor: COLORS.danger + '50',
    backgroundColor: COLORS.danger + '05',
  },
  iconBox: {
    marginRight: SPACING.md,
  },
  content: {
    flex: 1,
    marginRight: SPACING.sm,
  },
  addressText: {
    ...FONTS.medium,
    fontSize: 13,
    color: COLORS.textPrimary,
    marginBottom: 2,
  },
  coordText: {
    ...FONTS.caption,
    fontFamily: 'monospace',
    fontSize: 11,
    color: COLORS.textSecondary,
  },
  emptyText: {
    ...FONTS.regular,
    fontSize: 14,
    color: COLORS.textMuted,
  },
  actionBtn: {
    backgroundColor: COLORS.brand + '20',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADIUS.full,
  },
  actionBtnText: {
    ...FONTS.semibold,
    fontSize: 12,
    color: COLORS.brandDark,
  },
  errorText: {
    ...FONTS.caption,
    color: COLORS.danger,
    marginTop: SPACING.xs,
    marginLeft: SPACING.xs,
  },
});
