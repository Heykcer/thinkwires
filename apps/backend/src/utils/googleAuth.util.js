import crypto from 'crypto';

const GOOGLE_CERTS_URL = 'https://www.googleapis.com/oauth2/v3/certs';
const DEFAULT_CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour

let jwksCache = {
  keys: [],
  expiresAt: 0,
};

const base64UrlDecode = (segment) => {
  const padded = segment
    .replace(/-/g, '+')
    .replace(/_/g, '/')
    .padEnd(Math.ceil(segment.length / 4) * 4, '=');
  return Buffer.from(padded, 'base64');
};

const parseCacheMaxAgeMs = (cacheControlHeader) => {
  if (!cacheControlHeader || typeof cacheControlHeader !== 'string') {
    return DEFAULT_CACHE_TTL_MS;
  }
  const match = cacheControlHeader.match(/max-age=(\d+)/i);
  if (!match) return DEFAULT_CACHE_TTL_MS;
  const seconds = parseInt(match[1], 10);
  return Number.isFinite(seconds) && seconds > 0
    ? seconds * 1000
    : DEFAULT_CACHE_TTL_MS;
};

const fetchGoogleJwks = async (forceRefresh = false) => {
  const now = Date.now();
  if (!forceRefresh && jwksCache.keys.length > 0 && now < jwksCache.expiresAt) {
    return jwksCache.keys;
  }

  const response = await fetch(GOOGLE_CERTS_URL, {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });

  if (!response.ok) {
    throw new Error(`Failed to fetch Google JWKS (HTTP ${response.status}).`);
  }

  const data = await response.json();
  if (!data || !Array.isArray(data.keys) || data.keys.length === 0) {
    throw new Error('Google JWKS response did not contain valid keys.');
  }

  const ttlMs = parseCacheMaxAgeMs(response.headers?.get?.('cache-control'));
  jwksCache = {
    keys: data.keys,
    expiresAt: now + ttlMs,
  };

  return jwksCache.keys;
};

export const clearGoogleJwksCache = () => {
  jwksCache = { keys: [], expiresAt: 0 };
};

/**
 * Cryptographically verifies a Google OIDC ID token against Google's RSA JWKS
 * and validates issuer, audience, expiration, and verified email claims.
 */
export const verifyGoogleIdToken = async (idToken, options = {}) => {
  const configuredClientIds = String(
    options.clientId ?? process.env.GOOGLE_CLIENT_ID ?? ''
  )
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean);

  if (configuredClientIds.length === 0) {
    const err = new Error('Google Sign-In is not configured on this server.');
    err.code = 'GOOGLE_AUTH_NOT_CONFIGURED';
    throw err;
  }

  if (!idToken || typeof idToken !== 'string') {
    const err = new Error('Google ID token is required.');
    err.code = 'INVALID_GOOGLE_TOKEN';
    throw err;
  }

  const parts = idToken.split('.');
  if (parts.length !== 3 || parts.some((p) => !p)) {
    const err = new Error('Malformed Google ID token.');
    err.code = 'INVALID_GOOGLE_TOKEN';
    throw err;
  }

  const [headerB64, payloadB64, signatureB64] = parts;
  let header;
  let payload;
  try {
    header = JSON.parse(base64UrlDecode(headerB64).toString('utf8'));
    payload = JSON.parse(base64UrlDecode(payloadB64).toString('utf8'));
  } catch {
    const err = new Error('Unable to decode Google ID token.');
    err.code = 'INVALID_GOOGLE_TOKEN';
    throw err;
  }

  if (header.alg !== 'RS256' || !header.kid || typeof header.kid !== 'string') {
    const err = new Error('Unsupported Google ID token algorithm or key ID.');
    err.code = 'INVALID_GOOGLE_TOKEN';
    throw err;
  }

  const getKeys = options.fetchJwks || fetchGoogleJwks;
  let keys = await getKeys(false);
  let jwk = keys.find((k) => k.kid === header.kid && k.kty === 'RSA');

  // Retry once on unknown kid in case Google rotated signing keys
  if (!jwk && !options.fetchJwks) {
    keys = await getKeys(true);
    jwk = keys.find((k) => k.kid === header.kid && k.kty === 'RSA');
  }

  if (!jwk) {
    const err = new Error('Matching Google signing key not found.');
    err.code = 'INVALID_GOOGLE_TOKEN';
    throw err;
  }

  let signatureValid = false;
  try {
    const publicKey = crypto.createPublicKey({ key: jwk, format: 'jwk' });
    const signingInput = Buffer.from(`${headerB64}.${payloadB64}`, 'utf8');
    const signature = base64UrlDecode(signatureB64);
    signatureValid = crypto.verify('RSA-SHA256', signingInput, publicKey, signature);
  } catch {
    signatureValid = false;
  }

  if (!signatureValid) {
    const err = new Error('Invalid Google ID token signature.');
    err.code = 'INVALID_GOOGLE_TOKEN';
    throw err;
  }

  const validIssuers = ['https://accounts.google.com', 'accounts.google.com'];
  if (!validIssuers.includes(payload.iss)) {
    const err = new Error('Invalid Google ID token issuer.');
    err.code = 'INVALID_GOOGLE_TOKEN';
    throw err;
  }

  if (!configuredClientIds.includes(payload.aud)) {
    const err = new Error('Google ID token audience mismatch.');
    err.code = 'INVALID_GOOGLE_TOKEN';
    throw err;
  }

  const nowSeconds = options.nowSeconds ?? Math.floor(Date.now() / 1000);
  if (typeof payload.exp !== 'number' || payload.exp + 60 <= nowSeconds) {
    const err = new Error('Google ID token has expired.');
    err.code = 'INVALID_GOOGLE_TOKEN';
    throw err;
  }

  if (!payload.sub || typeof payload.sub !== 'string') {
    const err = new Error('Google ID token missing subject.');
    err.code = 'INVALID_GOOGLE_TOKEN';
    throw err;
  }

  if (
    !payload.email ||
    typeof payload.email !== 'string' ||
    payload.email_verified !== true
  ) {
    const err = new Error('Google account email must be verified.');
    err.code = 'GOOGLE_EMAIL_UNVERIFIED';
    throw err;
  }

  const cleanEmail = payload.email.toLowerCase().trim();
  const safePicture =
    typeof payload.picture === 'string' && /^https:\/\//i.test(payload.picture)
      ? payload.picture
      : '';

  return {
    sub: payload.sub,
    email: cleanEmail,
    name:
      typeof payload.name === 'string' && payload.name.trim()
        ? payload.name.trim()
        : cleanEmail.split('@')[0],
    picture: safePicture,
  };
};
