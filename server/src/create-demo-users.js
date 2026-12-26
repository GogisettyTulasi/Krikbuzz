// Creates or resets two judge accounts with random passwords, printed once. Other accounts are untouched.
import { randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';
const db = new PrismaClient();
for (const role of ['fan', 'admin']) {
  const email = `judge-${role}@krikbuzz.local`, password = randomBytes(12).toString('base64url');
  const data = { role, password: await bcrypt.hash(password, 10) };
  await db.user.upsert({ where: { email }, update: data, create: { email, name: `Judge ${role}`, ...data } });
  console.log(`${role}: ${email}  ${password}`);
}
await db.$disconnect();
