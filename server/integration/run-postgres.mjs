// Refuses to run unless pointed at a separate test database, because the tests write data.
import { execSync } from 'node:child_process';
const url = process.env.TEST_DATABASE_URL;
if (!url || !new URL(url).pathname.includes('test')) {
  console.error('Set TEST_DATABASE_URL to an EMPTY database whose name contains "test".');
  process.exit(1);
}
const env = { ...process.env, DATABASE_URL: url, REDIS_URL: '' }; // set values win over .env
for (const cmd of ['npx prisma migrate deploy', 'node --test integration/api.mjs']) execSync(cmd, { stdio: 'inherit', env });
