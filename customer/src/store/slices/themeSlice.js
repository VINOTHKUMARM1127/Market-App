import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import supabase from '../../lib/supabase';

/**
 * Hydrates groups and sections from DB (via get_catalog_tree RPC or direct query).
 * Groups: Groceries & Food, Fashion & Lifestyle, Electronics & Home, Services.
 * Sections: 9 business categories attached to their groups.
 */
export const fetchSections = createAsyncThunk(
  'theme/fetchSections',
  async () => {
    // 1. Feature Flag: check if catalog groups feature is enabled (defaults to true)
    const isGroupsEnabled = process.env.EXPO_PUBLIC_ENABLE_CATALOG_GROUPS !== 'false';

    if (isGroupsEnabled) {
      try {
        const { data: tree, error: rpcError } = await supabase.rpc('get_catalog_tree', {
          p_include_inactive: false,
        });

      if (!rpcError && Array.isArray(tree) && tree.length > 0) {
        const groups = tree.map((g) => ({
          id: g.id,
          name: g.name,
          slug: g.slug,
          icon: g.icon,
          image_url: g.image_url,
          sort_order: g.sort_order,
          sections: (g.sections || []).map((s) => ({
            ...s,
            group_id: g.id,
          })),
        }));

        const allSections = groups.flatMap((g) => g.sections || []);
        return { groups, sections: allSections };
      }
    } catch {
      // Fallback to table queries below
    }
  }

    // 2. Direct tables fallback (or when feature flag is disabled)
    const [groupRes, secRes] = await Promise.all([
      isGroupsEnabled ? supabase.from('section_groups').select('*').eq('is_active', true).order('sort_order') : Promise.resolve({ data: [] }),
      supabase.from('sections').select('*').eq('is_active', true).order('sort_order'),
    ]);

    if (secRes.error) throw secRes.error;

    const rawGroups = groupRes.data || [];
    const rawSections = secRes.data || [];

    const groups = rawGroups.map((g) => ({
      ...g,
      sections: rawSections.filter((s) => s.group_id === g.id),
    }));

    return { groups, sections: rawSections };
  }
);

const themeSlice = createSlice({
  name: 'theme',
  initialState: {
    groups: [],
    activeGroupId: null,
    sections: [],
    activeSectionId: null,
    activeColor: '#22c55e',
    loading: true,
  },
  reducers: {
    setActiveGroup(state, action) {
      const groupId = action.payload;
      state.activeGroupId = groupId;
      const group = state.groups.find((g) => g.id === groupId);
      const groupSections = group?.sections || state.sections.filter((s) => s.group_id === groupId);
      if (groupSections.length > 0) {
        state.activeSectionId = groupSections[0].id;
        state.activeColor = groupSections[0].theme_color || '#22c55e';
      }
    },
    setActiveSection(state, action) {
      const sectionId = action.payload;
      state.activeSectionId = sectionId;
      if (!sectionId) {
        state.activeColor = '#07843D';
        return;
      }
      const section = state.sections.find((s) => s.id === sectionId);
      if (section) {
        state.activeColor = section.theme_color || '#07843D';
        if (section.group_id && section.group_id !== state.activeGroupId) {
          state.activeGroupId = section.group_id;
        }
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
        const { groups = [], sections = [] } = action.payload || {};
        state.groups = groups;
        state.sections = sections;

        if (groups.length === 0 || sections.length === 0) return;

        // Preserve current active group or default to first
        let currentGroup = groups.find((g) => g.id === state.activeGroupId);
        if (!currentGroup) {
          currentGroup = groups[0];
          state.activeGroupId = currentGroup.id;
        }

        // Keep activeSectionId as null if on multi-category homepage, or preserve if already set
        if (state.activeSectionId) {
          const currentSection = sections.find((s) => s.id === state.activeSectionId);
          if (currentSection) {
            state.activeColor = currentSection.theme_color || '#07843D';
            state.activeGroupId = currentSection.group_id || state.activeGroupId;
          } else {
            state.activeSectionId = null;
            state.activeColor = '#07843D';
          }
        } else {
          state.activeColor = '#07843D';
        }
      })
      .addCase(fetchSections.rejected, (state) => {
        state.loading = false;
      });
  },
});

export const { setActiveGroup, setActiveSection } = themeSlice.actions;

export const selectGroups = (state) => state.theme.groups || [];
export const selectActiveGroupId = (state) => state.theme.activeGroupId;
export const selectSections = (state) => state.theme.sections || [];
export const selectActiveSectionId = (state) => state.theme.activeSectionId;
export const selectActiveColor = (state) => state.theme.activeColor || '#22c55e';

export const selectActiveGroup = (state) =>
  state.theme.groups?.find((g) => g.id === state.theme.activeGroupId) || null;

export const selectActiveSection = (state) =>
  state.theme.sections?.find((s) => s.id === state.theme.activeSectionId) || null;

export const selectCurrentGroupSections = (state) =>
  state.theme.sections?.filter((s) => s.group_id === state.theme.activeGroupId) || [];

export const selectIsServiceSection = (state) => {
  const activeSection = selectActiveSection(state);
  const activeGroup = selectActiveGroup(state);
  return activeSection?.item_type === 'service' || activeGroup?.slug === 'services';
};

export default themeSlice.reducer;
