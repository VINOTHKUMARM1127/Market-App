import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import supabase from '../../lib/supabase';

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
    sections: [],
    activeSectionId: null,
    activeColor: '#6366f1', // fallback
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
        state.sections = action.payload;
        state.loading = false;
        // Default to first section if none active
        if (!state.activeSectionId && action.payload.length > 0) {
          state.activeSectionId = action.payload[0].id;
          state.activeColor = action.payload[0].theme_color;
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
