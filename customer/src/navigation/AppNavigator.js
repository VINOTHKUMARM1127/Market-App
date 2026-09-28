import React, { useEffect } from 'react';
import { NavigationContainer, DefaultTheme } from '@react-navigation/native';
import { useSelector, useDispatch } from 'react-redux';
import { setSession, setLoading, fetchProfile, clearAuth } from '../store/slices/authSlice';
import { fetchSections } from '../store/slices/themeSlice';
import { fetchWishlist } from '../store/slices/wishlistSlice';
import { fetchCart } from '../store/slices/cartSlice';
import supabase from '../lib/supabase';
import AuthStack from './AuthStack';
import MainTabs from './MainTabs';
import SplashScreen from '../screens/auth/SplashScreen';
import { COLORS } from '../constants/theme';

const navTheme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    primary: COLORS.brand,
    background: COLORS.bg,
    card: COLORS.surface,
    text: COLORS.textPrimary,
    border: COLORS.border,
    notification: COLORS.danger,
  },
};

export default function AppNavigator() {
  const dispatch = useDispatch();
  const { session, profile, loading } = useSelector((state) => state.auth);

  useEffect(() => {
    // Check initial session
    supabase.auth.getSession().then(({ data: { session: s } }) => {
      dispatch(setSession(s));
      // Don't hide splash yet — wait for profile fetch triggered by onAuthStateChange.
      // If there's no session, we can safely hide splash now.
      if (!s) dispatch(setLoading(false));
    });

    // Listen for auth changes
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (event, newSession) => {
        dispatch(setSession(newSession));
        // Fetch data on sign-in, initial session, or token refresh
        if ((event === 'SIGNED_IN' || event === 'INITIAL_SESSION') && newSession?.user) {
          dispatch(fetchProfile(newSession.user.id));
          dispatch(fetchWishlist(newSession.user.id));
          dispatch(fetchCart(newSession.user.id));
        }
        // Re-sync wishlist from DB on token refresh to stay current
        if (event === 'TOKEN_REFRESHED' && newSession?.user) {
          dispatch(fetchWishlist(newSession.user.id));
        }
        if (event === 'SIGNED_OUT') {
          dispatch(clearAuth());
        }
      }
    );

    // Load sections for theming
    dispatch(fetchSections());

    return () => subscription.unsubscribe();
  }, [dispatch]);

  if (loading) {
    return <SplashScreen />;
  }

  const needsProfileSetup = session && profile && !profile.name;

  return (
    <NavigationContainer theme={navTheme}>
      {!session ? (
        <AuthStack />
      ) : needsProfileSetup ? (
        <AuthStack initialRoute="ProfileSetup" />
      ) : (
        <MainTabs />
      )}
    </NavigationContainer>
  );
}
