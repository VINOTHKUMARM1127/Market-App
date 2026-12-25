export const nativeCallback = 'door2lifecustomer://auth/callback';
export function redirectUrl(origin, dev) {
  if (!origin) throw Error('Missing sign-in origin.');
  const url = new URL(origin);
  const local = /^(localhost|127\.|0\.0\.0\.0|\[::1\])/.test(url.hostname);
  if ((!dev && local) || (url.protocol !== 'https:' && !(dev && url.protocol === 'http:'))) {
    throw Error('Open the secure customer site to sign in.');
  }
  return url.origin + '/';
}

// Android can deliver the same code to Linking and the browser session.
let previous;
export function processCallback(url, callback, exchange, report) {
  if (!url || url.split(/[?#]/)[0] !== callback) return;
  const params = new URLSearchParams(url.split(/[?#]/).slice(1).join('&'));
  const code = params.get('code');
  const failure = params.get('error') || params.get('error_code');
  if (!code && !failure) return;
  const key = code || failure;
  if (key === previous?.key) return previous.promise;
  const promise = Promise.resolve().then(async () => {
    if (failure) {
      report(failure === 'access_denied' ? 'Sign-in cancelled.' : 'Google sign-in failed. Please try again.');
      return;
    }
    const { error } = await exchange(code);
    if (error) throw error;
  }).catch(() => report('Could not complete Google sign-in. Try again on this device.'));
  previous = { key, promise };
  return promise;
}
