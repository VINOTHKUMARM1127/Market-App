import { translate, useLanguage as useCustomerLanguage } from '../lib/language';
import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Modal, TextInput, Switch } from 'react-native';
import { ChevronDown, SlidersHorizontal, X, RotateCcw } from 'lucide-react-native';
import { COLORS, SPACING, RADIUS, FONTS } from '../constants/theme';

export default function SortFilterBar({
  sortBy,
  onSortChange,
  themeColor = COLORS.brand,
  filters = {},
  onFilterChange = () => {},
}) {
  useCustomerLanguage();
  const [showSortModal, setShowSortModal] = useState(false);
  const [showFilterModal, setShowFilterModal] = useState(false);

  // Local state for filter modal inputs before applying
  const [tempMinPrice, setTempMinPrice] = useState(filters.minPrice ? String(filters.minPrice) : '');
  const [tempMaxPrice, setTempMaxPrice] = useState(filters.maxPrice ? String(filters.maxPrice) : '');
  const [tempInStockOnly, setTempInStockOnly] = useState(!!filters.inStockOnly);

  const getSortLabel = () => {
    switch (sortBy) {
      case 'popular': return 'Popular';
      case 'price_asc': return translate("Price: Low to High");
      case 'price_desc': return translate("Price: High to Low");
      case 'newest': return 'Newest';
      default: return 'Relevance';
    }
  };

  const activeFilterCount = (
    (filters.minPrice !== undefined && filters.minPrice !== null && filters.minPrice !== '' ? 1 : 0) +
    (filters.maxPrice !== undefined && filters.maxPrice !== null && filters.maxPrice !== '' ? 1 : 0) +
    (filters.inStockOnly ? 1 : 0)
  );

  const handleOpenFilter = () => {
    setTempMinPrice(filters.minPrice ? String(filters.minPrice) : '');
    setTempMaxPrice(filters.maxPrice ? String(filters.maxPrice) : '');
    setTempInStockOnly(!!filters.inStockOnly);
    setShowFilterModal(true);
  };

  const handleApplyFilters = () => {
    const min = tempMinPrice.trim() !== '' ? Number(tempMinPrice.trim()) : null;
    const max = tempMaxPrice.trim() !== '' ? Number(tempMaxPrice.trim()) : null;
    onFilterChange({
      minPrice: isNaN(min) ? null : min,
      maxPrice: isNaN(max) ? null : max,
      inStockOnly: tempInStockOnly,
    });
    setShowFilterModal(false);
  };

  const handleResetFilters = () => {
    setTempMinPrice('');
    setTempMaxPrice('');
    setTempInStockOnly(false);
    onFilterChange({
      minPrice: null,
      maxPrice: null,
      inStockOnly: false,
    });
    setShowFilterModal(false);
  };

  const handleSortChange = (key) => {
    onSortChange(key);
    setShowSortModal(false);
  };

  return (
    <>
      <View style={styles.filterContainer}>
        {/* Sort Chip */}
        <TouchableOpacity
          style={styles.filterChip}
          onPress={() => setShowSortModal(true)}
          activeOpacity={0.8}
        >
          <Text style={styles.filterChipText}>{translate("Sort:")} {getSortLabel()}</Text>
          <ChevronDown size={14} color={COLORS.textPrimary} />
        </TouchableOpacity>

        {/* Filter Chip */}
        <TouchableOpacity
          style={[
            styles.filterChip,
            activeFilterCount > 0 && { borderColor: themeColor, backgroundColor: themeColor + '14' },
          ]}
          onPress={handleOpenFilter}
          activeOpacity={0.8}
        >
          <SlidersHorizontal size={14} color={activeFilterCount > 0 ? themeColor : COLORS.textPrimary} />
          <Text style={[styles.filterChipText, activeFilterCount > 0 && { color: themeColor, fontWeight: '700' }]}>{translate("Filter")} </Text>
          {activeFilterCount > 0 && (
            <View style={[styles.badge, { backgroundColor: themeColor }]}>
              <Text style={styles.badgeText}>{activeFilterCount}</Text>
            </View>
          )}
        </TouchableOpacity>
      </View>

      {/* Sort Modal */}
      <Modal visible={showSortModal} transparent animationType="slide" onRequestClose={() => setShowSortModal(false)}>
        <TouchableOpacity style={styles.modalOverlay} activeOpacity={1} onPress={() => setShowSortModal(false)}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{translate("Sort By")}</Text>
              <TouchableOpacity onPress={() => setShowSortModal(false)}>
                <X size={24} color={COLORS.textPrimary} />
              </TouchableOpacity>
            </View>
            {[
              { key: 'relevance', label: translate("Relevance") },
              { key: 'popular', label: translate("Popular") },
              { key: 'price_asc', label: translate("Price: Low to High") },
              { key: 'price_desc', label: translate("Price: High to Low") },
              { key: 'newest', label: translate("Newest") },
            ].map(({ key, label }) => (
              <TouchableOpacity
                key={key}
                style={styles.sortOption}
                onPress={() => handleSortChange(key)}
              >
                <Text style={[
                  styles.sortOptionText,
                  sortBy === key && { color: themeColor, fontWeight: 'bold' },
                ]}>
                  {label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Filter Modal */}
      <Modal visible={showFilterModal} transparent animationType="slide" onRequestClose={() => setShowFilterModal(false)}>
        <TouchableOpacity style={styles.modalOverlay} activeOpacity={1} onPress={() => setShowFilterModal(false)}>
          <View style={[styles.modalContent, styles.filterModalContent]}>
            <View style={styles.modalHeader}>
              <View style={styles.filterTitleRow}>
                <SlidersHorizontal size={20} color={themeColor} />
                <Text style={styles.modalTitle}>{translate("Filters")}</Text>
              </View>
              <TouchableOpacity onPress={() => setShowFilterModal(false)}>
                <X size={24} color={COLORS.textPrimary} />
              </TouchableOpacity>
            </View>

            {/* Price Range Section */}
            <View style={styles.filterSection}>
              <Text style={styles.sectionLabel}>{translate("Price Range (₹)")}</Text>
              <View style={styles.priceRow}>
                <View style={styles.priceInputBox}>
                  <Text style={styles.currencyPrefix}>₹</Text>
                  <TextInput
                    style={styles.priceInput}
                    placeholder={translate("Min")}
                    placeholderTextColor={COLORS.textTertiary}
                    keyboardType="numeric"
                    value={tempMinPrice}
                    onChangeText={setTempMinPrice}
                  />
                </View>
                <Text style={styles.priceDash}>–</Text>
                <View style={styles.priceInputBox}>
                  <Text style={styles.currencyPrefix}>₹</Text>
                  <TextInput
                    style={styles.priceInput}
                    placeholder={translate("Max")}
                    placeholderTextColor={COLORS.textTertiary}
                    keyboardType="numeric"
                    value={tempMaxPrice}
                    onChangeText={setTempMaxPrice}
                  />
                </View>
              </View>
            </View>

            {/* In-Stock Only Section */}
            <View style={[styles.filterSection, styles.switchRow]}>
              <View>
                <Text style={styles.sectionLabel}>{translate("In Stock Only")}</Text>
                <Text style={styles.sectionDesc}>{translate("Hide items currently out of stock")}</Text>
              </View>
              <Switch
                value={tempInStockOnly}
                onValueChange={setTempInStockOnly}
                trackColor={{ false: COLORS.border, true: themeColor + '80' }}
                thumbColor={tempInStockOnly ? themeColor : COLORS.surface}
              />
            </View>

            {/* Action Buttons */}
            <View style={styles.actionRow}>
              <TouchableOpacity style={styles.resetBtn} onPress={handleResetFilters}>
                <RotateCcw size={16} color={COLORS.textSecondary} />
                <Text style={styles.resetBtnText}>{translate("Reset")}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.applyBtn, { backgroundColor: themeColor }]}
                onPress={handleApplyFilters}
              >
                <Text style={styles.applyBtnText}>{translate("Apply Filters")}</Text>
              </TouchableOpacity>
            </View>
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
    gap: 6,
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
  badge: {
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 4,
    marginLeft: 2,
  },
  badgeText: {
    color: '#fff',
    fontSize: 10,
    fontWeight: 'bold',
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
    maxHeight: '80%',
  },
  filterModalContent: {
    paddingBottom: SPACING.xxl,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.lg,
  },
  filterTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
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
  filterSection: {
    marginVertical: SPACING.md,
  },
  sectionLabel: {
    ...FONTS.bodyBold,
    color: COLORS.textPrimary,
    fontSize: 14,
    marginBottom: SPACING.xs,
  },
  sectionDesc: {
    ...FONTS.caption,
    color: COLORS.textSecondary,
  },
  priceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    marginTop: SPACING.xs,
  },
  priceInputBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surfaceLight,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACING.md,
    height: 44,
  },
  currencyPrefix: {
    ...FONTS.bodyBold,
    color: COLORS.textSecondary,
    marginRight: 4,
  },
  priceInput: {
    flex: 1,
    height: '100%',
    ...FONTS.body,
    color: COLORS.textPrimary,
    fontSize: 14,
  },
  priceDash: {
    fontSize: 18,
    color: COLORS.textSecondary,
    fontWeight: 'bold',
  },
  switchRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: SPACING.sm,
  },
  actionRow: {
    flexDirection: 'row',
    gap: SPACING.md,
    marginTop: SPACING.xl,
  },
  resetBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 48,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surfaceLight,
  },
  resetBtnText: {
    ...FONTS.bodyBold,
    color: COLORS.textSecondary,
    fontSize: 14,
  },
  applyBtn: {
    flex: 2,
    alignItems: 'center',
    justifyContent: 'center',
    height: 48,
    borderRadius: RADIUS.md,
  },
  applyBtnText: {
    ...FONTS.bodyBold,
    color: '#fff',
    fontSize: 15,
  },
});
