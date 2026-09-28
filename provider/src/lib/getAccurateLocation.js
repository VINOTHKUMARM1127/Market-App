import * as Location from 'expo-location';
import { Platform } from 'react-native';

/**
 * Captures an accurate location by requesting High accuracy and verifying the reading.
 * If the initial reading is not accurate enough, it retries up to maxAttempts times,
 * keeping the best reading found.
 *
 * @param {Object} options
 * @param {number} [options.maxAccuracyMeters=100] - Acceptable accuracy threshold in meters.
 * @param {number} [options.maxAttempts=3] - Maximum number of location requests to attempt.
 * @param {number} [options.timeoutMsPerAttempt=8000] - Timeout for each request.
 * @param {function} [options.onAttempt] - Callback `(attemptNumber, lastAccuracyMeters)` to report progress.
 * @returns {Promise<{ coords: Object, lowConfidence: boolean }>} The best coordinates found, and a flag indicating if they failed to meet the threshold.
 */
export default async function getAccurateLocation({
  maxAccuracyMeters = 100,
  maxAttempts = 3,
  timeoutMsPerAttempt = 8000,
  onAttempt,
} = {}) {
  let bestLocation = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      // Race the location request against a timeout
      const locationPromise = Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Highest, // Highest accuracy triggers GPS on mobile
        // Pass to underlying Geolocation API on web
        ...(Platform.OS === 'web' ? { enableHighAccuracy: true } : {}),
      });

      const timeoutPromise = new Promise((_, reject) =>
        setTimeout(() => reject(new Error('Location request timed out')), timeoutMsPerAttempt)
      );

      const location = await Promise.race([locationPromise, timeoutPromise]);
      const accuracy = location.coords.accuracy || 9999;

      if (onAttempt) {
        onAttempt(attempt, accuracy);
      }

      // Track the most accurate reading so far
      if (!bestLocation || accuracy < (bestLocation.coords.accuracy || 9999)) {
        bestLocation = location;
      }

      // If we met the threshold, we can stop early
      if (accuracy <= maxAccuracyMeters) {
        return { coords: bestLocation.coords, lowConfidence: false };
      }
    } catch (err) {
      console.warn(`Location attempt ${attempt} failed:`, err.message);
      // Wait briefly before retrying
      if (attempt < maxAttempts) {
        await new Promise(resolve => setTimeout(resolve, 1000));
      }
    }
  }

  // If we exhausted attempts or all were inaccurate, return the best we got but flag it
  if (bestLocation) {
    return { coords: bestLocation.coords, lowConfidence: true };
  } else {
    // If every single attempt failed/timed out, throw an error
    throw new Error('Failed to acquire location after multiple attempts.');
  }
}
