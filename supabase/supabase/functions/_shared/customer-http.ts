const origins = new Set([
  "https://door2life.in",
  "https://www.door2life.in",
  "https://market-app-customer.vercel.app",
]);

const previewOrigin = /^https:\/\/market-app-customer-[a-z0-9-]+-vinothkumarm1127s-projects\.vercel\.app$/;

export function customerHeaders(req: Request) {
  const origin = req.headers.get("Origin");
  if (origin && !origins.has(origin) && !previewOrigin.test(origin)) return null;

  return new Headers({
    ...(origin ? { "Access-Control-Allow-Origin": origin } : {}),
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Vary": "Origin",
  });
}

export function json(body: unknown, status: number, headers: Headers | null) {
  const responseHeaders = new Headers(headers ?? undefined);
  responseHeaders.set("Content-Type", "application/json");
  responseHeaders.set("Cache-Control", "no-store");
  responseHeaders.set("Vary", "Origin");
  return new Response(JSON.stringify(body), { status, headers: responseHeaders });
}

export function requiredEnv(name: string): string {
  const value = Deno.env.get(name);
  if (!value?.trim()) throw new Error(`Missing required environment variable ${name}`);
  return value;
}

export function bearerToken(req: Request) {
  return req.headers.get("Authorization")?.match(/^Bearer ([^\s]+)$/i)?.[1];
}
