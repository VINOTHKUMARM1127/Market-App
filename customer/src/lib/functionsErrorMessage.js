import { FunctionsHttpError } from '@supabase/supabase-js';

export async function functionsErrorMessage(error, fallback) {
  if (!(error instanceof FunctionsHttpError)) return fallback;
  const response = error.context;
  try {
    const body = await response.clone().json();
    const message = body?.error || body?.message;
    if (typeof message === 'string' && message.trim()) return message.trim().slice(0, 300);
  } catch {
    if (response.headers.get('content-type')?.startsWith('text/plain')) {
      const message = await response.text().catch(() => '');
      if (message.trim()) return message.trim().slice(0, 300);
    }
  }
  return fallback;
}
