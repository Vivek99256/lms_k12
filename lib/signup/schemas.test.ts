import assert from 'node:assert/strict';
import test from 'node:test';
import { completeSchema, isSignupStep, startSchema, verifySchema } from './schemas';

const validStart = {
  first_name: 'Asha',
  last_name: 'Patel',
  email: 'asha@example.com',
  mobile: '9876543210',
  institute_name: 'Greenwood School',
  institute_type: 'school',
};

test('startSchema accepts a complete admin sign-up', () => {
  assert.equal(startSchema.safeParse(validStart).success, true);
});

test('startSchema trims names and rejects digits or symbols in them', () => {
  assert.equal(startSchema.parse({ ...validStart, first_name: '  Asha  ' }).first_name, 'Asha');
  assert.equal(startSchema.safeParse({ ...validStart, first_name: 'Asha2' }).success, false);
  assert.equal(startSchema.safeParse({ ...validStart, last_name: "O'Neil" }).success, false);
});

test('startSchema needs a ten-digit mobile number and a known institute type', () => {
  assert.equal(startSchema.safeParse({ ...validStart, mobile: '98765' }).success, false);
  assert.equal(startSchema.safeParse({ ...validStart, mobile: '+919876543210' }).success, false);
  assert.equal(startSchema.safeParse({ ...validStart, institute_type: 'university' }).success, false);
});

test('verifySchema takes exactly six digits', () => {
  assert.equal(verifySchema.safeParse({ mobile: '9876543210', otp: '123456' }).success, true);
  assert.equal(verifySchema.safeParse({ mobile: '9876543210', otp: '12345' }).success, false);
  assert.equal(verifySchema.safeParse({ mobile: '9876543210', otp: '12345a' }).success, false);
});

test('completeSchema: preload needs no setup, institute needs a board and a section', () => {
  const base = { mobile: '9876543210', institute_type: 'school' };
  assert.equal(completeSchema.safeParse({ ...base, mode: 'preload' }).success, true);
  assert.equal(completeSchema.safeParse({ ...base, mode: 'institute', boards: [], sections: ['PRIMARY'] }).success, false);
  assert.equal(completeSchema.safeParse({ ...base, mode: 'institute', boards: ['CBSE'], sections: [] }).success, false);
  assert.equal(completeSchema.safeParse({ ...base, mode: 'institute', boards: ['CBSE'], sections: ['PRIMARY'] }).success, true);
  assert.equal(completeSchema.safeParse({ ...base, mode: 'institute', boards: ['ICSE'], sections: ['PRIMARY'] }).success, false);
});

test('completeSchema only accepts image data URIs for the logo', () => {
  const base = { mobile: '9876543210', institute_type: 'school', mode: 'institute', boards: ['CBSE'], sections: ['PRIMARY'] };
  assert.equal(completeSchema.safeParse({ ...base, logo: 'data:image/png;base64,AAAA' }).success, true);
  assert.equal(completeSchema.safeParse({ ...base, logo: 'data:image/svg+xml;base64,AAAA' }).success, false);
  assert.equal(completeSchema.safeParse({ ...base, logo: 'https://example.com/logo.png' }).success, false);
});

test('isSignupStep only recognises the four steps', () => {
  for (const step of ['start', 'verify', 'resend', 'complete']) assert.equal(isSignupStep(step), true);
  for (const step of ['toString', '__proto__', 'login', '']) assert.equal(isSignupStep(step), false);
});
