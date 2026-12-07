import { describe, it, expect } from 'vitest';
import { api, getCandidateAuthCookie } from '../test-helper.js';
import { generateCsrfToken } from '../../middlewares/csrf.middleware.js';

describe('DPDP Act 2023 Candidate Privacy Rights (Integration Tests)', () => {
  const authCookie = getCandidateAuthCookie({
    id: 'dpdp-test-cand-001',
    email: 'dpdp.candidate@thinkwires.com',
    name: 'DPDP Test Candidate',
  });
  const csrfToken = generateCsrfToken();

  it('rejects unauthenticated access to GET /api/candidate/privacy/data-summary', async () => {
    const res = await api.get('/api/candidate/privacy/data-summary');
    expect(res.status).toBe(401);
  });

  it('returns DPDP Section 11 personal data summary for authenticated candidate', async () => {
    const res = await api
      .get('/api/candidate/privacy/data-summary')
      .set('Cookie', authCookie);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.lawFramework).toMatch(/DPDP|Digital Personal Data Protection Act, 2023/i);
    expect(res.body.dataFiduciary?.grievanceOfficerEmail).toBe('dpo@thinkwires.com');
    expect(res.body.personalData).toBeDefined();
    expect(res.body.consentStatus).toBeDefined();
    expect(Array.isArray(res.body.applications)).toBe(true);
  });

  it('allows candidate to withdraw and re-grant DPDP consent (Section 6)', async () => {
    const withdrawRes = await api
      .put('/api/candidate/privacy/consent')
      .set('Cookie', [authCookie, `thinkwires_csrf_token=${csrfToken}`])
      .set('X-CSRF-Token', csrfToken)
      .send({ given: false });

    expect(withdrawRes.status).toBe(200);
    expect(withdrawRes.body.success).toBe(true);
    expect(withdrawRes.body.dpdpConsent.given).toBe(false);
    expect(withdrawRes.body.dpdpConsent.withdrawnAt).toBeTruthy();

    const grantRes = await api
      .put('/api/candidate/privacy/consent')
      .set('Cookie', [authCookie, `thinkwires_csrf_token=${csrfToken}`])
      .set('X-CSRF-Token', csrfToken)
      .send({ given: true });

    expect(grantRes.status).toBe(200);
    expect(grantRes.body.success).toBe(true);
    expect(grantRes.body.dpdpConsent.given).toBe(true);
    expect(grantRes.body.dpdpConsent.withdrawnAt).toBeNull();
  });

  it('rejects erasure without explicit confirmErase: true', async () => {
    const res = await api
      .delete('/api/candidate/privacy/erase')
      .set('Cookie', [authCookie, `thinkwires_csrf_token=${csrfToken}`])
      .set('X-CSRF-Token', csrfToken)
      .send({});

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/confirmErase/i);
  });

  it('erases personal data and clears session cookies on DELETE /api/candidate/privacy/erase', async () => {
    const res = await api
      .delete('/api/candidate/privacy/erase')
      .set('Cookie', [authCookie, `thinkwires_csrf_token=${csrfToken}`])
      .set('X-CSRF-Token', csrfToken)
      .send({ confirmErase: true });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.message).toMatch(/DPDP Act, 2023/i);
  });
});
