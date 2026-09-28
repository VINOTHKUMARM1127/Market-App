import { useState, useRef, useEffect, useCallback } from 'react';
import * as Location from 'expo-location';
import { Platform, Linking } from 'react-native';
import getAccurateLocation from '../lib/getAccurateLocation';

export default function useLocation() {
  const [status, setStatus] = useState('idle');
  const [coords, setCoords] = useState(null);
  const [lowConfidence, setLowConfidence] = useState(false);
  const [hint, setHint] = useState(null);
  const [errorMessage, setErrorMessage] = useState(null);
  
  const isMounted = useRef(true);
  
  useEffect(() => {
    return () => {
      isMounted.current = false;
    };
  }, []);

  const requestLocation = useCallback(async () => {
    if (!isMounted.current) return;
    setStatus('requesting_permission');
    setErrorMessage(null);
    setHint(null);
    setLowConfidence(false);

    try {
      // 1. Check services
      const servicesEnabled = await Location.hasServicesEnabledAsync();
      if (!servicesEnabled) {
        if (Platform.OS === 'android') {
          try {
            await Location.enableNetworkProviderAsync();
          } catch (e) {
            // User rejected or it failed
            if (!isMounted.current) return;
            setStatus('services_off');
            setErrorMessage('Location services are turned off.');
            return;
          }
        } else {
          if (!isMounted.current) return;
          setStatus('services_off');
          setErrorMessage('Location services are turned off. Please enable them in your device settings.');
          return;
        }
      }

      // 2. Check permission
      const permission = await Location.requestForegroundPermissionsAsync();
      if (permission.status !== 'granted') {
        if (!isMounted.current) return;
        if (!permission.canAskAgain) {
          setStatus('blocked');
          setErrorMessage('Location permission is permanently denied. Please enable it in Settings.');
        } else {
          setStatus('denied');
          setErrorMessage('Location permission was denied.');
        }
        return;
      }

      // 3. Location is go
      if (!isMounted.current) return;
      setStatus('locating');

      // Try fast initial
      try {
        const lastKnown = await Location.getLastKnownPositionAsync({ maxAge: 60000 });
        if (lastKnown && isMounted.current) {
          setCoords({ latitude: lastKnown.coords.latitude, longitude: lastKnown.coords.longitude });
          // Temporarily set to ready while we refine
          setStatus('ready');
          setLowConfidence(true); 
        }
      } catch (e) {
        // Ignore error and proceed to accurate request
      }

      // Refine
      const { coords: refinedCoords, lowConfidence: isLowConf } = await getAccurateLocation({
        onAttempt: (attempt, accuracy) => {
          if (isMounted.current) {
            setHint(`Refining location… (±${Math.round(accuracy)}m)`);
          }
        }
      });

      if (!isMounted.current) return;
      setCoords({ latitude: refinedCoords.latitude, longitude: refinedCoords.longitude });
      setLowConfidence(isLowConf);
      setStatus('ready');
      setHint(null);

    } catch (err) {
      if (!isMounted.current) return;
      if (err.message && err.message.includes('timed out')) {
        setStatus('timeout');
        setErrorMessage('Location request timed out. Please try again.');
      } else {
        setStatus('error');
        setErrorMessage(err.message || 'An unknown error occurred while locating.');
      }
      setHint(null);
    }
  }, []);

  const openSettings = useCallback(() => {
    Linking.openSettings().catch(() => {
      console.warn('Failed to open settings');
    });
  }, []);

  return {
    status,
    coords,
    lowConfidence,
    hint,
    errorMessage,
    requestLocation,
    openSettings
  };
}
