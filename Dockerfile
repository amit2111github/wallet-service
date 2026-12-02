FROM node:20-alpine AS base
WORKDIR /app
COPY package.json package-lock.json ./

# Includes dev dependencies; used by `docker compose run --rm test`.
FROM base AS test
RUN npm ci
COPY . .
CMD ["npm", "test"]

FROM base AS runtime
ENV NODE_ENV=production
RUN npm ci --omit=dev && npm cache clean --force
COPY src ./src
COPY migrations ./migrations
USER node
EXPOSE 3000
CMD ["node", "src/server.js"]
