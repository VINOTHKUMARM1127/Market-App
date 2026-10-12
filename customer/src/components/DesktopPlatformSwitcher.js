import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Platform } from 'react-native';
import { useSelector, useDispatch } from 'react-redux';
import { useNavigation } from '@react-navigation/native';
import { selectGroups, selectActiveSectionId, setActiveSection } from '../store/slices/themeSlice';
import { getSectionIcon } from '../lib/sectionIcons';
import { ChevronRight } from 'lucide-react-native';
import { COLORS, SPACING, FONTS } from '../constants/theme';

export default function DesktopPlatformSwitcher() {
  const dispatch = useDispatch();
  const navigation = useNavigation();
  const groups = useSelector(selectGroups);
  const activeId = useSelector(selectActiveSectionId);

  const handlePlatformPress = (sectionId) => {
    dispatch(setActiveSection(sectionId));
    if (navigation && navigation.navigate) {
      navigation.navigate('HomeTab', { screen: 'Home' });
    }
  };

  return (
    <View style={styles.container}>
      {groups.map((group) => {
        const groupSections = group.sections || [];
        if (groupSections.length === 0) return null;

        return (
          <View key={group.id} style={styles.groupBlock}>
            <Text style={styles.groupHeader}>{group.name}</Text>
            {groupSections.map((section) => {
              const isActive = section.id === activeId;
              return (
                <TouchableOpacity
                  key={section.id}
                  onPress={() => handlePlatformPress(section.id)}
                  style={[
                    styles.item,
                    isActive && { backgroundColor: (section.theme_color || COLORS.brand) + '15', borderLeftColor: section.theme_color || COLORS.brand }
                  ]}
                  activeOpacity={0.7}
                  role="button"
                >
                  <View style={styles.content}>
                    {section.icon && getSectionIcon(section.icon, { size: 18, color: isActive ? (section.theme_color || COLORS.brand) : COLORS.textSecondary })}
                    <Text style={[
                      styles.label,
                      isActive ? { color: section.theme_color || COLORS.brand, ...FONTS.bold } : { color: COLORS.textSecondary }
                    ]}>
                      {section.name}
                    </Text>
                  </View>
                  <ChevronRight size={14} color={isActive ? (section.theme_color || COLORS.brand) : COLORS.textMuted} />
                </TouchableOpacity>
              );
            })}
          </View>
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
  groupBlock: {
    marginBottom: SPACING.md,
  },
  groupHeader: {
    ...FONTS.bold,
    fontSize: 11,
    textTransform: 'uppercase',
    color: COLORS.textMuted,
    letterSpacing: 0.8,
    paddingHorizontal: SPACING.lg,
    paddingBottom: 6,
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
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
