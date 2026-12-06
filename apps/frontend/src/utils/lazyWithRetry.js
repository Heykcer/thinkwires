import React from 'react';

const RELOAD_STORAGE_KEY = 'tw_chunk_reload_ts';
const RELOAD_COOLDOWN_MS = 15000;

/**
 * Wraps React.lazy dynamic imports with automatic transient retry and a
 * single guarded page reload if a deployment invalidated old chunk hashes.
 */
export const lazyWithRetry = (importFn) =>
  React.lazy(async () => {
    const maxAttempts = 3;
    let lastError;

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      try {
        const mod = await importFn();
        if (typeof window !== 'undefined' && window.sessionStorage) {
          window.sessionStorage.removeItem(RELOAD_STORAGE_KEY);
        }
        return mod;
      } catch (err) {
        lastError = err;
        if (attempt < maxAttempts) {
          await new Promise((resolve) => setTimeout(resolve, 250 * attempt));
        }
      }
    }

    // If all retries failed (e.g., stale chunk hash after deploy), reload once
    if (typeof window !== 'undefined' && window.sessionStorage) {
      const lastReload = Number(
        window.sessionStorage.getItem(RELOAD_STORAGE_KEY) || '0'
      );
      const now = Date.now();
      if (!lastReload || now - lastReload > RELOAD_COOLDOWN_MS) {
        window.sessionStorage.setItem(RELOAD_STORAGE_KEY, String(now));
        window.location.reload();
        // Keep Suspense pending while browser reloads instead of flashing error
        return new Promise(() => {});
      }
    }

    throw lastError;
  });

export default lazyWithRetry;
