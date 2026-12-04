import assert from 'node:assert/strict';
import { buildInviteShareText, normalizePhoneForWhatsApp } from './invite-share';

assert.equal(
  buildInviteShareText({
    inviteUrl: 'https://example.de/einladung/abc',
    email: 'a@b.de',
    tempPassword: 'secret',
    expiresAtIso: '2026-12-01T12:00:00.000Z',
  }).includes('Einladungslink: https://example.de/einladung/abc'),
  true,
);

assert.equal(normalizePhoneForWhatsApp('0170 1234567'), '491701234567');
assert.equal(normalizePhoneForWhatsApp('+49 170 1234567'), '491701234567');
assert.equal(normalizePhoneForWhatsApp(null), null);

console.log('invite-share.test.ts ok');