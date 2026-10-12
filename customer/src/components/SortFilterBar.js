import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Modal } from 'react-native';
import { ChevronDown, SlidersHorizontal, X } from 'lucide-react-native';
import { COLORS, SPACING, RADIUS, FONTS } from '../constants/theme';

export default function SortFilterBar({ sortBy, onSortChange, themeColor }) {
  const [showSortModal, setShowSortModal] = useState(false);

  const getSortLabel = () => {
    switch (sortBy) {
      case 'popular': return 'Popular';
      case 'price_asc': return 'Price: Low to High';
      case 'price_desc': return 'Price: High to Low';
      case 'newest': return 'Newest';
      default: return 'Relevance';
    }
  };

  const handleSortChange = (key) => {
    onSortChange(key);
    setShowSortModal(false);
  };

  return (
    <>
      <View style={styles.filterContainer}>
        <TouchableOpacity style={styles.filterChip} onPress={() => setShowSortModal(true)}>
          <Text style={styles.filterChipText}>Sort: {getSortLabel()}</Text>
          <ChevronDown size={14} color={COLORS.textPrimary} />
        </TouchableOpacity>
        <View style={styles.filterChip}>
          <Text style={styles.filterChipText}>Filter</Text>
          <SlidersHorizontal size={14} color={COLORS.textPrimary} />
        </View>
      </View>

      <Modal visible={showSortModal} transparent animationType="slide" onRequestClose={() => setShowSortModal(false)}>
        <TouchableOpacity style={styles.modalOverlay} activeOpacity={1} onPress={() => setShowSortModal(false)}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Sort By</Text>
              <TouchableOpacity onPress={() => setShowSortModal(false)}>
                <X size={24} color={COLORS.textPrimary} />
              </TouchableOpacity>
            </View>
            {['relevance', 'popular', 'price_asc', 'price_desc', 'newest'].map((sortKey) => (
              <TouchableOpacity 
                key={sortKey} 
                style={styles.sortOption} 
                onPress={() => handleSortChange(sortKey)}
              >
                <Text style={[
                  styles.sortOptionText, 
                  sortBy === sortKey && { color: themeColor, fontWeight: 'bold' }
                ]}>
                  {sortKey === 'relevance' && 'Relevance'}
                  {sortKey === 'popular' && 'Popular'}
                  {sortKey === 'price_asc' && 'Price: Low to High'}
                  {sortKey === 'price_desc' && 'Price: High to Low'}
                  {sortKey === 'newest' && 'Newest'}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </TouchableOpacity>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  filterContainer: {
    flexDirection: 'row',
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.sm,
    gap: SPACING.sm,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderLight,
    backgroundColor: COLORS.surface,
  },
  filterChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.surfaceLight,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.full,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  filterChipText: {
    ...FONTS.bold,
    fontSize: 12,
    color: COLORS.textPrimary,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: COLORS.surface,
    borderTopLeftRadius: RADIUS.xl,
    borderTopRightRadius: RADIUS.xl,
    padding: SPACING.lg,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.lg,
  },
  modalTitle: {
    ...FONTS.bold,
    fontSize: 18,
    color: COLORS.textPrimary,
  },
  sortOption: {
    paddingVertical: SPACING.md,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderLight,
  },
  sortOptionText: {
    ...FONTS.medium,
    fontSize: 16,
    color: COLORS.textPrimary,
  },
});
