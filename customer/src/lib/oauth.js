export const nativeCallback = 'door2lifecustomer://auth/callback';
export const customerOrigin = 'https://market-app-customer.vercel.app';
export const callbackPath = '/auth/callback';
export const intentKey = 'door2life_google_intent';
const returnKey = 'door2life_redirect';
const lifetime = 30 * 60 * 1000;

export function redirectUrl(origin, dev) {
  const url = new URL(origin);
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.origin !== customerOrigin && !(dev && local && /^https?:$/.test(url.protocol))) {
    throw Error('Open the secure customer site to sign in.');
  }
  return url.origin + callbackPath;
}

export function webCallback(location) {
  const { pathname, origin, href } = location;
  // Accept in-flight sign-ins started by older web builds at the Site URL.
  if (pathname === '/' && !/[?#&](code|error|error_code|error_description)=/.test(href)) return;
  if (pathname === '/' || pathname === callbackPath) return { url: href, target: origin + pathname };
}

export function rememberReturnPath() {
  try {
    sessionStorage.setItem(returnKey, JSON.stringify({ path: window.location.pathname, time: Date.now() }));
  } catch { /* A return path is optional. */ }
}

export function takeReturnPath() {
  try {
    const raw = sessionStorage.getItem(returnKey);
    sessionStorage.removeItem(returnKey);
    if (!raw) return;
    const { path, time } = JSON.parse(raw);
    if (!Number.isFinite(time) || Date.now() - time > lifetime || typeof path !== 'string') return;
    if (!/^\/[^/\\]/.test(path) || /[?#\\]/.test(path)) return;
    const url = new URL(path, window.location.origin);
    if (url.origin !== window.location.origin || url.pathname !== path ||
        /^\/(auth|login|signup|otp|profile-setup)(\/|$)/i.test(path)) return;
    return path;
  } catch { return undefined; }
}

export function authScreen(raw) {
  try {
    const { screen, time } = JSON.parse(raw);
    if (screen === 'Signup' && Date.now() - time < lifetime) return 'Signup';
  } catch { /* Missing or stale intent returns to Login. */ }
  return 'Login';
}

const exchanges = new Map();
let denial;
export function beginAttempt(screen) {
  denial = undefined;
  return JSON.stringify({ screen, time: Date.now() });
}

export async function finishNativeLogin(result, exchange, report) {
  if (result.type === 'cancel' || result.type === 'dismiss') return false;
  const task = result.type === 'success' && processCallback(result.url, nativeCallback, exchange, report);
  if (!task) {
    report('Google sign-in failed. Please try again.');
    return false;
  }
  return task;
}

// Android may deliver a callback through both Linking and the browser session.
// Share the in-flight result and ignore late replays of recently handled codes.
export function processCallback(url, callback, exchange, report) {
  if (!url || url.split(/[?#]/)[0] !== callback) return;
  const params = new URLSearchParams(url.split(/[?#]/).slice(1).join('&'));
  const code = params.get('code');
  const failure = params.get('error') || params.get('error_code') || params.get('error_description');
  if (failure || !code) {
    if (!denial) {
      denial = Promise.resolve().then(() => {
        report(failure === 'access_denied' ? 'Sign-in cancelled.' : 'Google sign-in failed. Please try again.');
        return false;
      });
    }
    return denial;
  }
  if (exchanges.has(code)) return exchanges.get(code);
  const task = Promise.resolve().then(async () => {
    const { data, error } = await exchange(code);
    if (error || !data?.session?.user?.id) throw Error();
    return true;
  }).catch(() => {
    report('Could not complete Google sign-in. Try again on this device.');
    return false;
  });
  if (exchanges.size >= 12) exchanges.delete(exchanges.keys().next().value);
  exchanges.set(code, task);
  return task;
}
