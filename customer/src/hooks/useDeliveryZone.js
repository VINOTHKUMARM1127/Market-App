import { useState, useCallback } from 'react';
import supabase from '../lib/supabase';

/**
 * Delivery zone check hook — rule 4.3.
 * Calls the DB function, never reimplements distance/zone logic client-side.
 */
export function useDeliveryZone() {
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);

  const resetZone = useCallback(() => {
    setResult(null);
    setError(null);
  }, []);

  const checkZone = useCallback(async (lat, lng) => {
    setChecking(true);
    setError(null);
    try {
      const { data, error: rpcError } = await supabase
        .rpc('check_delivery_zone', { p_lat: lat, p_lng: lng });

      if (rpcError) throw rpcError;

      const zoneResult = Array.isArray(data) ? data[0] : data;
      setResult(zoneResult);
      return zoneResult;
    } catch (err) {
      setError(err.message);
      return null;
    } finally {
      setChecking(false);
    }
  }, []);

  return { checkZone, checking, result, error, resetZone };
}
