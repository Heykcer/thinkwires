import crypto from 'crypto';
import { describe, it, expect, beforeEach } from 'vitest';
import {
  verifyGoogleIdToken,
  clearGoogleJwksCache,
} from '../../utils/googleAuth.util.js';

const base64UrlEncode = (input) =>
  Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');

const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
  modulusLength: 2048,
});

const publicJwk = {
  ...publicKey.export({ format: 'jwk' }),
  kid: 'test-google-kid-1',
  use: 'sig',
  alg: 'RS256',
};

const signTestJwt = (payload, headerOverrides = {}, signingKey = privateKey) => {
  const header = {
    alg: 'RS256',
    typ: 'JWT',
    kid: 'test-google-kid-1',
    ...headerOverrides,
  };
  const headerB64 = base64UrlEncode(JSON.stringify(header));
  const payloadB64 = base64UrlEncode(JSON.stringify(payload));
  const signingInput = `${headerB64}.${payloadB64}`;
  const signature = crypto.sign(
    'RSA-SHA256',
    Buffer.from(signingInput, 'utf8'),
    signingKey
  );
  return `${signingInput}.${base64UrlEncode(signature)}`;
};

describe('Google OIDC ID Token Verification', () => {
  const clientId = '1234567890-test.apps.googleusercontent.com';
  const fetchJwks = async () => [publicJwk];

  beforeEach(() => {
    clearGoogleJwksCache();
  });

  it('verifies a valid RS256 Google ID token and extracts normalized profile', async () => {
    const now = Math.floor(Date.now() / 1000);
    const token = signTestJwt({
      iss: 'https://accounts.google.com',
      aud: clientId,
      sub: 'google-sub-12345',
      email: 'Jane.Doe@gmail.com',
      email_verified: true,
      name: 'Jane Doe',
      picture: 'https://lh3.googleusercontent.com/a/avatar.jpg',
      exp: now + 3600,
    });

    const profile = await verifyGoogleIdToken(token, {
      clientId,
      fetchJwks,
      nowSeconds: now,
    });

    expect(profile).toEqual({
      sub: 'google-sub-12345',
      email: 'jane.doe@gmail.com',
      name: 'Jane Doe',
      picture: 'https://lh3.googleusercontent.com/a/avatar.jpg',
    });
  });

  it('rejects when GOOGLE_CLIENT_ID is missing', async () => {
    await expect(
      verifyGoogleIdToken('a.b.c', { clientId: '', fetchJwks })
    ).rejects.toThrow(/not configured/i);
  });

  it('rejects expired Google ID tokens', async () => {
    const now = Math.floor(Date.now() / 1000);
    const token = signTestJwt({
      iss: 'https://accounts.google.com',
      aud: clientId,
      sub: 'google-sub-12345',
      email: 'jane@gmail.com',
      email_verified: true,
      exp: now - 120,
    });

    await expect(
      verifyGoogleIdToken(token, { clientId, fetchJwks, nowSeconds: now })
    ).rejects.toThrow(/expired/i);
  });

  it('rejects tokens with mismatched audience', async () => {
    const now = Math.floor(Date.now() / 1000);
    const token = signTestJwt({
      iss: 'https://accounts.google.com',
      aud: 'other-client-id.apps.googleusercontent.com',
      sub: 'google-sub-12345',
      email: 'jane@gmail.com',
      email_verified: true,
      exp: now + 3600,
    });

    await expect(
      verifyGoogleIdToken(token, { clientId, fetchJwks, nowSeconds: now })
    ).rejects.toThrow(/audience mismatch/i);
  });

  it('rejects tokens with unverified email', async () => {
    const now = Math.floor(Date.now() / 1000);
    const token = signTestJwt({
      iss: 'https://accounts.google.com',
      aud: clientId,
      sub: 'google-sub-12345',
      email: 'jane@gmail.com',
      email_verified: false,
      exp: now + 3600,
    });

    await expect(
      verifyGoogleIdToken(token, { clientId, fetchJwks, nowSeconds: now })
    ).rejects.toThrow(/verified/i);
  });

  it('rejects tokens signed with a forged RSA key', async () => {
    const { privateKey: attackerKey } = crypto.generateKeyPairSync('rsa', {
      modulusLength: 2048,
    });
    const now = Math.floor(Date.now() / 1000);
    const token = signTestJwt(
      {
        iss: 'https://accounts.google.com',
        aud: clientId,
        sub: 'google-sub-12345',
        email: 'jane@gmail.com',
        email_verified: true,
        exp: now + 3600,
      },
      {},
      attackerKey
    );

    await expect(
      verifyGoogleIdToken(token, { clientId, fetchJwks, nowSeconds: now })
    ).rejects.toThrow(/signature/i);
  });
});
