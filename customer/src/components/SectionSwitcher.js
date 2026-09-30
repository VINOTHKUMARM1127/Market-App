import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ScrollView } from 'react-native';
import { useSelector, useDispatch } from 'react-redux';
import { selectSections, selectActiveSectionId, setActiveSection } from '../store/slices/themeSlice';
import Animated, { useAnimatedStyle, withTiming } from 'react-native-reanimated';
import { getSectionIcon } from '../lib/sectionIcons';
import { COLORS, SPACING, RADIUS, FONTS } from '../constants/theme';

function SectionTab({ section, isActive, onPress }) {
  const animatedStyle = useAnimatedStyle(() => {
    return {
      backgroundColor: withTiming(isActive ? 'rgba(255,255,255,0.2)' : 'rgba(255,255,255,0.08)', { duration: 250 }),
    };
  });

  return (
    <TouchableOpacity onPress={onPress} activeOpacity={0.8} style={styles.tabContainer}>
      <Animated.View style={[styles.iconWrapper, animatedStyle]}>
        {section.icon ? (
          getSectionIcon(section.icon, { size: 24, color: COLORS.white })
        ) : null}
      </Animated.View>
      <Text style={[styles.label, { opacity: isActive ? 1 : 0.7 }]}>
        {section.name}
      </Text>
    </TouchableOpacity>
  );
}

export default function SectionSwitcher() {
  const dispatch = useDispatch();
  const sections = useSelector(selectSections);
  const activeId = useSelector(selectActiveSectionId);

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.container}
    >
      {sections.map((section) => (
        <SectionTab
          key={section.id}
          section={section}
          isActive={section.id === activeId}
          onPress={() => dispatch(setActiveSection(section.id))}
        />
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: SPACING.xl,
    paddingTop: SPACING.sm,
    paddingBottom: SPACING.md,
    gap: SPACING.xl,
    justifyContent: 'space-between',
    width: '100%',
  },
  tabContainer: {
    alignItems: 'center',
    gap: SPACING.xs,
  },
  iconWrapper: {
    width: 48,
    height: 48,
    borderRadius: 24,
    justifyContent: 'center',
    alignItems: 'center',
  },
  label: {
    ...FONTS.bold,
    fontSize: 10,
    color: COLORS.white,
    textTransform: 'uppercase',
  },
});
