FROM node:22-alpine

ENV NODE_ENV=production
WORKDIR /app

COPY package.json package-lock.json ./
RUN apk add --no-cache tzdata && npm ci --omit=dev --ignore-scripts && npm cache clean --force
COPY config.json ./
COPY src ./src
RUN mkdir -p /app/data && chown node:node /app/data

USER node
CMD ["node", "src/index.js"]
