/**
 * Module-level store for background location error state.
 * Readable by UI components to show "location not sending" banners.
 */

let lastError = null;

export function setLocationError(message) {
  lastError = {
    message,
    time: new Date().toISOString(),
  };
}

export function clearLocationError() {
  lastError = null;
}

export function getLocationError() {
  return lastError;
}
