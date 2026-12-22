FROM node:24-bookworm-slim
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json prisma.config.ts ./
COPY prisma ./prisma
RUN npm ci
COPY . .
RUN npm run build && mkdir -p /app/volume /app/heartbeat && chown -R node:node /app/.next /app/volume /app/heartbeat

USER node
ENV NODE_ENV=production
ENV PAYMENT_PROVIDER=disabled
ENV LOCK_PROVIDER=disabled
EXPOSE 3000
CMD ["node", "node_modules/next/dist/bin/next", "start", "--hostname", "0.0.0.0"]
