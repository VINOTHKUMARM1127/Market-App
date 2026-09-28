import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import supabase from '../../lib/supabase';

/**
 * Hardcoded fallback sections — matches the 4 seeded sections in 012_seed_data.sql.
 * Used for first-frame rendering before fetchSections() resolves.
 * IDs are placeholder strings (prefixed with 'fallback_') so we can detect them.
 */
const FALLBACK_SECTIONS = [
  { id: 'fallback_groceries',  name: 'Groceries', theme_color: '#22c55e', icon: 'shopping-basket', sort_order: 1 },
  { id: 'fallback_meat',       name: 'Meat',      theme_color: '#ef4444', icon: 'beef',            sort_order: 2 },
  { id: 'fallback_clothing',   name: 'Clothing',  theme_color: '#8b5cf6', icon: 'shirt',           sort_order: 3 },
  { id: 'fallback_services',   name: 'Services',  theme_color: '#3b82f6', icon: 'wrench',          sort_order: 4 },
];

/**
 * Theme slice — reads sections from DB so that colors/icons
 * update live when admin edits ThemeSettings, with zero app code changes.
 */
export const fetchSections = createAsyncThunk(
  'theme/fetchSections',
  async () => {
    const { data, error } = await supabase
      .from('sections')
      .select('id, name, theme_color, icon, sort_order')
      .eq('is_active', true)
      .order('sort_order');
    if (error) throw error;
    return data;
  }
);

const themeSlice = createSlice({
  name: 'theme',
  initialState: {
    sections: FALLBACK_SECTIONS,
    activeSectionId: FALLBACK_SECTIONS[0].id,
    activeColor: FALLBACK_SECTIONS[0].theme_color,
    loading: false,
  },
  reducers: {
    setActiveSection(state, action) {
      state.activeSectionId = action.payload;
      const section = state.sections.find((s) => s.id === action.payload);
      if (section) {
        state.activeColor = section.theme_color;
      }
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchSections.pending, (state) => {
        state.loading = true;
      })
      .addCase(fetchSections.fulfilled, (state, action) => {
        state.loading = false;
        const liveData = action.payload;
        if (liveData.length === 0) return; // safety: don't clear if DB returned nothing

        // Find which section the user was viewing (by name, since fallback IDs differ)
        const currentSection = state.sections.find(s => s.id === state.activeSectionId);
        const currentName = currentSection?.name?.toLowerCase();

        state.sections = liveData;

        // Try to preserve the user's active section by matching name
        const matchByName = liveData.find(s => s.name?.toLowerCase() === currentName);
        if (matchByName) {
          state.activeSectionId = matchByName.id;
          state.activeColor = matchByName.theme_color;
        } else {
          // Fallback to first live section
          state.activeSectionId = liveData[0].id;
          state.activeColor = liveData[0].theme_color;
        }
      })
      .addCase(fetchSections.rejected, (state) => {
        state.loading = false;
      });
  },
});

export const { setActiveSection } = themeSlice.actions;
export const selectSections = (state) => state.theme.sections;
export const selectActiveSectionId = (state) => state.theme.activeSectionId;
export const selectActiveColor = (state) => state.theme.activeColor;
export default themeSlice.reducer;
