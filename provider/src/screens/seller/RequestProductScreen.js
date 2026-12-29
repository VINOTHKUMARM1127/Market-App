import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, StyleSheet, TextInput, TouchableOpacity, ScrollView, ActivityIndicator, Image, KeyboardAvoidingView, Platform } from 'react-native';
import { useSelector, useDispatch } from 'react-redux';
import { Picker } from '@react-native-picker/picker';
import * as ImagePicker from 'expo-image-picker';
import supabase from '../../lib/supabase';
import { Alert } from '../../lib/alert';
import { uploadImage } from '../../lib/cloudflare';
import { withTimeout } from '../../lib/fetchWithTimeout';
import ScreenStatus from '../../components/ScreenStatus';
import { submitProductRequest } from '../../store/slices/sellerSlice';
import { ArrowLeft, ImageIcon, X } from '../../constants/icons';
import AnimatedPressable from '../../components/AnimatedPressable';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';

export default function RequestProductScreen({ navigation }) {
  const dispatch = useDispatch();
  const { store, user } = useSelector((state) => state.auth);
  
  const [categories, setCategories] = useState([]);
  const [loadingCats, setLoadingCats] = useState(true);
  const [categoryError, setCategoryError] = useState(null);
  
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [unit, setUnit] = useState('');
  const [price, setPrice] = useState('');
  const [image, setImage] = useState(null);
  const [error, setError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const fetchCategories = useCallback(async () => {
    setLoadingCats(true);
    setCategoryError(null);
    try {
      const { data, error } = await withTimeout(supabase.from('categories')
        .select('id, name, parent_id')
        .eq('section_id', store.section_id)
        .eq('is_active', true)
        .not('parent_id', 'is', null)
        .order('name'));
      if (error) throw error;
      const parents = new Set(data.map((category) => category.parent_id));
      const available = data.filter((category) => category.parent_id && !parents.has(category.id));
      setCategories(available);
      setCategoryId((current) => available.some((category) => category.id === current) ? current : '');
    } catch (error) {
      setCategoryError(error.message);
    } finally {
      setLoadingCats(false);
    }
  }, [store.section_id]);

  useEffect(() => {
    fetchCategories();
  }, [fetchCategories]);

  async function pickImage() {
    try {
      if (Platform.OS !== 'web') {
        const { granted } = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!granted) {
          Alert.alert('Permission needed', 'Allow access to your photos to select a product image.');
          return;
        }
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: Platform.OS !== 'web',
        aspect: [1, 1],
        quality: 0.8,
      });
      if (!result.canceled) setImage(result.assets[0]);
    } catch (error) {
      setError(error.message);
    }
  }

  async function handleSubmit() {
    if (submitting) return;
    setError(null);
    if (!name.trim() || !categoryId) {
      setError('Enter a product name and choose a category.');
      return;
    }
    const proposedPrice = Number(price);
    if (!Number.isFinite(proposedPrice) || proposedPrice < 0.01 || proposedPrice >= 100000000) {
      setError('Enter a valid price of at least ₹0.01.');
      return;
    }

    setSubmitting(true);
    try {
      const images = image ? [await uploadImage(image)] : [];
      await dispatch(submitProductRequest({
        store_id: store.id,
        submitted_by: user.id,
        name: name.trim(),
        description: description.trim(),
        category_id: categoryId,
        section_id: store.section_id,
        unit: unit.trim() || null,
        proposed_price: proposedPrice,
        images,
      })).unwrap();

      navigation.replace('MyProductRequests');
    } catch (error) {
      setError(error.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Back to inventory"
          onPress={() => navigation.getState().index > 0 ? navigation.goBack() : navigation.navigate('Inventory')} style={styles.backButton}>
          <ArrowLeft color={COLORS.textPrimary} size={24} />
        </TouchableOpacity>
        <Text style={styles.title}>Request New Product</Text>
      </View>

      <KeyboardAvoidingView 
        style={{ flex: 1 }} 
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={styles.scroll}>
          <View style={styles.infoBox}>
            <Text style={styles.infoText}>
              Request a product that is missing from the catalog. An approved product is added to your inventory at the price you enter.
            </Text>
          </View>

          <View style={styles.formGroup}>
            <Text style={styles.label}>Product Name *</Text>
            <TextInput
              accessibilityLabel="Product name"
              style={styles.input}
              placeholder="e.g. Aashirvaad Atta"
              placeholderTextColor={COLORS.textMuted}
              value={name}
              onChangeText={setName}
            />
          </View>

          <View style={styles.formGroup}>
            <Text style={styles.label}>Category *</Text>
            <View style={styles.pickerContainer}>
              {loadingCats ? (
                <ActivityIndicator color={COLORS.brand} style={{ padding: 12 }} />
              ) : categoryError ? (
                <ScreenStatus message={categoryError} onRetry={fetchCategories} />
              ) : categories.length === 0 ? (
                <Text style={styles.infoText}>There are no active categories for your store section.</Text>
              ) : (
                <Picker
                  accessibilityLabel="Category"
                  selectedValue={categoryId}
                  onValueChange={setCategoryId}
                  style={styles.picker}
                >
                  <Picker.Item label="Choose a category" value="" />
                  {categories.map(cat => (
                    <Picker.Item key={cat.id} label={cat.name} value={cat.id} color={Platform.OS === 'ios' ? COLORS.textPrimary : undefined} />
                  ))}
                </Picker>
              )}
            </View>
          </View>

          <View style={styles.row}>
            <View style={[styles.formGroup, { flex: 1, marginRight: SPACING.md }]}>
              <Text style={styles.label}>Unit (Optional)</Text>
              <TextInput
                style={styles.input}
                accessibilityLabel="Unit"
                placeholder="e.g. 1 kg, 500g"
                placeholderTextColor={COLORS.textMuted}
                value={unit}
                onChangeText={setUnit}
              />
            </View>
            <View style={[styles.formGroup, { flex: 1 }]}>
              <Text style={styles.label}>Your Price (₹) *</Text>
              <TextInput
                style={styles.input}
                accessibilityLabel="Your price"
                placeholder="e.g. 150"
                placeholderTextColor={COLORS.textMuted}
                keyboardType="numeric"
                value={price}
                onChangeText={setPrice}
              />
            </View>
          </View>

          <View style={styles.formGroup}>
            <Text style={styles.label}>Description (Optional)</Text>
            <TextInput
              style={[styles.input, styles.textArea]}
              accessibilityLabel="Description"
              placeholder="Any specific details..."
              placeholderTextColor={COLORS.textMuted}
              value={description}
              onChangeText={setDescription}
              multiline
              numberOfLines={3}
              textAlignVertical="top"
            />
          </View>

          <View style={styles.formGroup}>
            <Text style={styles.label}>Product Image (Optional)</Text>
            {image ? (
              <View style={styles.imagePreviewContainer}>
                <Image source={{ uri: image.uri }} style={styles.imagePreview} />
                <TouchableOpacity accessibilityRole="button" accessibilityLabel="Remove photo" style={styles.removeImageBtn} onPress={() => setImage(null)}>
                  <X color={COLORS.white} size={16} />
                </TouchableOpacity>
              </View>
            ) : (
              <TouchableOpacity accessibilityRole="button" style={styles.imageUploadBtn} onPress={pickImage} activeOpacity={0.7}>
                <ImageIcon color={COLORS.textMuted} size={32} style={{ marginBottom: 8 }} />
                <Text style={styles.imageUploadText}>Choose a photo</Text>
              </TouchableOpacity>
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      <View style={styles.footer}>
        {Boolean(error) && <Text accessibilityRole="alert" style={styles.errorText}>{error}</Text>}
        <AnimatedPressable 
          style={[styles.submitBtn, submitting && { opacity: 0.7 }]} 
          onPress={handleSubmit}
          disabled={submitting || loadingCats || categories.length === 0}
        >
          {submitting ? (
            <ActivityIndicator color={COLORS.black} />
          ) : (
            <Text style={styles.submitBtnText}>Submit Request</Text>
          )}
        </AnimatedPressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  errorText: { ...FONTS.regular, color: COLORS.danger, marginBottom: SPACING.sm },
  container: { flex: 1, backgroundColor: COLORS.bg },
  header: { flexDirection: 'row', alignItems: 'center', padding: SPACING.lg },
  backButton: { marginRight: SPACING.md, padding: SPACING.xs },
  title: { ...FONTS.h1, fontSize: 20 },
  scroll: { padding: SPACING.lg, paddingBottom: 40 },
  infoBox: {
    backgroundColor: COLORS.info + '15',
    padding: SPACING.md,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.info + '30',
    marginBottom: SPACING.xl,
  },
  infoText: { ...FONTS.regular, color: COLORS.textSecondary, fontSize: 13, lineHeight: 18 },
  formGroup: { marginBottom: SPACING.lg },
  row: { flexDirection: 'row' },
  label: { ...FONTS.medium, color: COLORS.textPrimary, marginBottom: 8, fontSize: 14 },
  input: {
    backgroundColor: COLORS.surfaceLight,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    color: COLORS.textPrimary,
    ...FONTS.regular,
  },
  textArea: { minHeight: 80 },
  pickerContainer: {
    backgroundColor: COLORS.surfaceLight,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    overflow: 'hidden',
  },
  picker: { height: 50, color: COLORS.textPrimary },
  imageUploadBtn: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderStyle: 'dashed',
    borderRadius: RADIUS.md,
    padding: SPACING.xl,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.surfaceLight,
  },
  imageUploadText: { ...FONTS.medium, color: COLORS.textMuted, fontSize: 13 },
  imagePreviewContainer: { position: 'relative', width: 120, height: 120 },
  imagePreview: { width: '100%', height: '100%', borderRadius: RADIUS.md },
  removeImageBtn: {
    position: 'absolute',
    top: -8,
    right: -8,
    backgroundColor: COLORS.danger,
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: COLORS.bg,
  },
  footer: {
    padding: SPACING.lg,
    backgroundColor: COLORS.surface,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  submitBtn: {
    backgroundColor: COLORS.brand,
    paddingVertical: 14,
    borderRadius: RADIUS.md,
    alignItems: 'center',
  },
  submitBtnText: { ...FONTS.bold, color: COLORS.black, fontSize: 16 },
});
