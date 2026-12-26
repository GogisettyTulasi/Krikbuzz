export async function resolve(spec, context, next) {
  if (spec !== '@prisma/client') return next(spec, context);
  return { url: new URL('./prisma-standin.js', import.meta.url).href, shortCircuit: true };
}
