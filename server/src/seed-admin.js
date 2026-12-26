import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
const { ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
if (ADMIN_EMAIL && ADMIN_PASSWORD) {
  const db = new PrismaClient();
  const data = { role: 'admin', password: await bcrypt.hash(ADMIN_PASSWORD, 10) };
  const email = ADMIN_EMAIL.toLowerCase();
  await db.user.upsert({ where: { email }, update: data, create: { email, name: 'Admin', ...data } });
  await db.$disconnect();
}
