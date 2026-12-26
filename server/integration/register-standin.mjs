// Test-only: resolves @prisma/client to the in-memory stand-in.
import { register } from 'node:module';
register('./standin-hooks.mjs', import.meta.url);
