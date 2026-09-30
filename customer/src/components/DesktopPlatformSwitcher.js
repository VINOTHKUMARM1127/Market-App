import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Platform } from 'react-native';
import { useSelector, useDispatch } from 'react-redux';
import { useNavigation } from '@react-navigation/native';
import { selectSections, selectActiveSectionId, setActiveSection } from '../store/slices/themeSlice';
import { getSectionIcon } from '../lib/sectionIcons';
import { ChevronRight } from 'lucide-react-native';
import { COLORS, SPACING, RADIUS, FONTS } from '../constants/theme';

export default function DesktopPlatformSwitcher() {
  const dispatch = useDispatch();
  const navigation = useNavigation();
  const sections = useSelector(selectSections);
  const activeId = useSelector(selectActiveSectionId);

  const handlePlatformPress = (sectionId) => {
    dispatch(setActiveSection(sectionId));
    if (navigation && navigation.navigate) {
      navigation.navigate('HomeTab', { screen: 'Home' });
    }
  };

  return (
    <View style={styles.container}>
      {sections.map((section) => {
        const isActive = section.id === activeId;
        return (
          <TouchableOpacity
            key={section.id}
            onPress={() => handlePlatformPress(section.id)}
            style={[
              styles.item,
              isActive && { backgroundColor: section.theme_color + '15', borderLeftColor: section.theme_color }
            ]}
            activeOpacity={0.7}
            role="button"
          >
            <View style={styles.content}>
              {section.icon && getSectionIcon(section.icon, { size: 20, color: isActive ? section.theme_color : COLORS.textSecondary })}
              <Text style={[
                styles.label,
                isActive ? { color: section.theme_color, ...FONTS.bold } : { color: COLORS.textSecondary }
              ]}>
                {section.name}
              </Text>
            </View>
            <ChevronRight size={16} color={isActive ? section.theme_color : COLORS.textMuted} />
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    paddingVertical: SPACING.md,
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    paddingHorizontal: SPACING.lg,
    borderLeftWidth: 3,
    borderLeftColor: 'transparent',
    ...(Platform.OS === 'web' ? { cursor: 'pointer' } : {}),
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  label: {
    ...FONTS.semibold,
    fontSize: 14,
  },
});
