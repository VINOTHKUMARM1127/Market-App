import React, { useEffect } from 'react';
import { NavigationContainer, DefaultTheme } from '@react-navigation/native';
import { useSelector, useDispatch } from 'react-redux';
import { setSession, setLoading, fetchProfile } from '../store/slices/authSlice';
import { fetchSections } from '../store/slices/themeSlice';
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
      if (s?.user) {
        dispatch(fetchProfile(s.user.id));
      }
      dispatch(setLoading(false));
    });

    // Listen for auth changes
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (_event, newSession) => {
        dispatch(setSession(newSession));
        if (newSession?.user) {
          dispatch(fetchProfile(newSession.user.id));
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
