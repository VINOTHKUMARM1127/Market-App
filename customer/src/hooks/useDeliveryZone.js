import { useState, useCallback, useRef } from 'react';
import supabase from '../lib/supabase';
import { withTimeout } from '../lib/fetchWithTimeout';

/**
 * Delivery zone check hook — rule 4.3.
 * Calls the DB function, never reimplements distance/zone logic client-side.
 */
export function useDeliveryZone() {
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const request = useRef(0);

  const resetZone = useCallback(() => {
    request.current += 1;
    setChecking(false);
    setResult(null);
    setError(null);
  }, []);

  const checkZone = useCallback(async (lat, lng) => {
    const requestId = ++request.current;
    setResult(null);
    setChecking(true);
    setError(null);
    try {
      const { data, error: rpcError } = await withTimeout(
        supabase.rpc('check_delivery_zone', { p_lat: lat, p_lng: lng })
      );

      if (rpcError) throw rpcError;

      const zoneResult = Array.isArray(data) ? data[0] : data;
      if (!zoneResult) throw Error('Delivery check unavailable');
      if (requestId !== request.current) return null;
      setResult(zoneResult);
      return zoneResult;
    } catch (err) {
      if (requestId === request.current) setError(err.message);
      return null;
    } finally {
      if (requestId === request.current) setChecking(false);
    }
  }, []);

  return { checkZone, checking, result, error, resetZone };
}
