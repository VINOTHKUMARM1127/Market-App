import { useState, useEffect } from 'react';
import supabase from '../lib/supabase';

/**
 * Hook to resolve a KYC document URL.
 * If the input is a full URL (legacy public URL, starts with http), it returns it directly.
 * If the input is an R2 key (e.g., "kyc-docs/uuid.jpg"), it fetches a short-lived presigned URL.
 * 
 * @param {string} source - The url or key from the database
 * @returns {{ url: string | null, loading: boolean, error: string | null }}
 */
export function useSignedKycUrl(source) {
  const [url, setUrl] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    let mounted = true;
    let refreshTimer;

    async function resolveUrl() {
      if (!source) {
        setUrl(null);
        setLoading(false);
        return;
      }

      // Legacy public URLs are already full URLs
      if (source.startsWith('http')) {
        setUrl(source);
        setLoading(false);
        return;
      }

      // It's a key path, fetch a signed URL
      setLoading(true);
      setError(null);
      
      try {
        const { data, error: fnError } = await supabase.functions.invoke('kyc-doc-url', {
          body: { key: source },
        });

        if (fnError) throw fnError;
        if (!data?.signedUrl) throw new Error('No signed URL returned');

        if (mounted) {
          setUrl(data.signedUrl);
          
          // Signed URL expires in 5 minutes (300s). 
          // Set up a refresh in 4.5 minutes (270s) to keep it active if the user stays on the page.
          refreshTimer = setTimeout(resolveUrl, 270 * 1000);
        }
      } catch (err) {
        console.error('Failed to resolve KYC doc URL:', err);
        if (mounted) setError(err.message);
      } finally {
        if (mounted) setLoading(false);
      }
    }

    resolveUrl();

    return () => {
      mounted = false;
      if (refreshTimer) clearTimeout(refreshTimer);
    };
  }, [source]);

  return { url, loading, error };
}
