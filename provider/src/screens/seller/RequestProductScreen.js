import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, TextInput, TouchableOpacity, ScrollView, ActivityIndicator, Alert, Image, KeyboardAvoidingView, Platform } from 'react-native';
import { useSelector, useDispatch } from 'react-redux';
import { Picker } from '@react-native-picker/picker';
import * as ImagePicker from 'expo-image-picker';
import supabase from '../../lib/supabase';
import { uploadImage } from '../../lib/cloudflare';
import { submitProductRequest } from '../../store/slices/sellerSlice';
import { ArrowLeft, ImageIcon, X } from '../../constants/icons';
import AnimatedPressable from '../../components/AnimatedPressable';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';

export default function RequestProductScreen({ navigation }) {
  const dispatch = useDispatch();
  const { store } = useSelector((state) => state.auth);
  
  const [categories, setCategories] = useState([]);
  const [loadingCats, setLoadingCats] = useState(true);
  
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [unit, setUnit] = useState('');
  const [price, setPrice] = useState('');
  const [imageUri, setImageUri] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    fetchCategories();
  }, []);

  async function fetchCategories() {
    try {
      const { data, error } = await supabase
        .from('categories')
        .select('id, name')
        .eq('section_id', store.section_id)
        .eq('is_active', true)
        .order('name');
        
      if (error) throw error;
      setCategories(data || []);
      if (data && data.length > 0) {
        setCategoryId(data[0].id);
      }
    } catch (err) {
      console.warn('Failed to load categories', err);
    } finally {
      setLoadingCats(false);
    }
  }

  async function pickImage() {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Permission needed', 'Sorry, we need camera roll permissions to make this work!');
      return;
    }

    let result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.8,
    });

    if (!result.canceled) {
      setImageUri(result.assets[0].uri);
    }
  }

  async function handleSubmit() {
    if (!name.trim() || !categoryId) {
      Alert.alert('Required Fields', 'Please provide a product name and category.');
      return;
    }

    setSubmitting(true);
    try {
      let imageUrls = [];
      if (imageUri) {
        const publicUrl = await uploadImage(imageUri, `request-${Date.now()}.jpg`);
        imageUrls.push(publicUrl);
      }

      const requestData = {
        store_id: store.id,
        submitted_by: store.owner_id,
        name: name.trim(),
        description: description.trim(),
        category_id: categoryId,
        section_id: store.section_id,
        unit: unit.trim() || null,
        proposed_price: price ? parseFloat(price) : null,
        images: imageUrls,
      };

      await dispatch(submitProductRequest(requestData)).unwrap();
      
      Alert.alert('Request Submitted', 'Your product request has been sent for admin review.', [
        { text: 'OK', onPress: () => navigation.goBack() }
      ]);
    } catch (err) {
      Alert.alert('Submission Failed', err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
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
              Can't find a product in our master catalog? Submit a request here. Once approved by our team, it will automatically be added to your inventory.
            </Text>
          </View>

          <View style={styles.formGroup}>
            <Text style={styles.label}>Product Name *</Text>
            <TextInput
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
              ) : (
                <Picker
                  selectedValue={categoryId}
                  onValueChange={setCategoryId}
                  style={styles.picker}
                >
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
                placeholder="e.g. 1 kg, 500g"
                placeholderTextColor={COLORS.textMuted}
                value={unit}
                onChangeText={setUnit}
              />
            </View>
            <View style={[styles.formGroup, { flex: 1 }]}>
              <Text style={styles.label}>Your Price (₹)</Text>
              <TextInput
                style={styles.input}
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
            {imageUri ? (
              <View style={styles.imagePreviewContainer}>
                <Image source={{ uri: imageUri }} style={styles.imagePreview} />
                <TouchableOpacity style={styles.removeImageBtn} onPress={() => setImageUri(null)}>
                  <X color={COLORS.white} size={16} />
                </TouchableOpacity>
              </View>
            ) : (
              <TouchableOpacity style={styles.imageUploadBtn} onPress={pickImage} activeOpacity={0.7}>
                <ImageIcon color={COLORS.textMuted} size={32} style={{ marginBottom: 8 }} />
                <Text style={styles.imageUploadText}>Tap to upload a photo</Text>
              </TouchableOpacity>
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      <View style={styles.footer}>
        <AnimatedPressable 
          style={[styles.submitBtn, submitting && { opacity: 0.7 }]} 
          onPress={handleSubmit}
          disabled={submitting}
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
