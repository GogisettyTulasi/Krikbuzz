FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json ./
COPY prisma ./prisma
RUN npm ci && npx prisma generate && chown -R node:node /app
COPY src ./src
ENV NODE_ENV=production
USER node
# containers get variables from Compose, so no .env file; production applies migrations
CMD ["sh", "-c", "npx prisma migrate deploy && node src/seed-admin.js && exec node src/index.js"]
