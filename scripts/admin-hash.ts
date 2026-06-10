#!/usr/bin/env tsx
/**
 * Generate a bcrypt hash for the admin password.
 *
 * Usage:
 *   npm run admin:hash -- 'my-strong-password'
 *
 * Output:
 *   $2a$12$.... (paste into ADMIN_PASSWORD_HASH env var)
 */

import bcrypt from 'bcryptjs';

const password = process.argv[2];
if (!password) {
  console.error('Usage: npm run admin:hash -- <password>');
  process.exit(1);
}
if (password.length < 12) {
  console.error('Password must be at least 12 characters.');
  process.exit(1);
}

const hash = bcrypt.hashSync(password, 12);
console.log(hash);
console.log('\nSet:');
console.log(`  ADMIN_PASSWORD_HASH='${hash}'`);
