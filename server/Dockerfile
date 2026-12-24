FROM node:20-alpine AS builder

WORKDIR /app
COPY package*.json ./
COPY prisma ./prisma
RUN apk add --no-cache openssl && npm ci

COPY . .
RUN npm run build

FROM node:20-alpine
WORKDIR /app
# Never run the image in development mode by accident
ENV NODE_ENV=production
# Prisma's engines need OpenSSL; the Prisma CLI (a runtime dependency) applies the migrations at start-up
RUN apk add --no-cache openssl
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/package*.json ./
COPY --from=builder /app/prisma ./prisma
RUN npm ci --only=production && npx prisma generate

EXPOSE 5000
# Apply pending migrations (idempotent), then start the API
CMD ["sh", "-c", "npx prisma migrate deploy && node dist/server.js"]
