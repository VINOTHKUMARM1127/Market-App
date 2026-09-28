export function withTimeout(promise, ms = 15000) {
  let timerId;
  const timer = new Promise((_, reject) => {
    timerId = setTimeout(() => reject(new Error('Request timed out')), ms);
  });

  return Promise.race([promise, timer]).finally(() => clearTimeout(timerId));
}
