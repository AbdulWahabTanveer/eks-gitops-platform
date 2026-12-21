# syntax=docker/dockerfile:1.7
FROM node:26-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM node:26-alpine AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM node:26-alpine
# Pick up OS security fixes released after the base image was built, and drop npm and corepack:
# the app never runs them, and their bundled dependencies are most of the image's CVE surface.
RUN apk upgrade --no-cache \
 && rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack \
      /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack
ARG APP_VERSION=dev
ARG GIT_SHA=local
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0 APP_VERSION=${APP_VERSION} GIT_SHA=${GIT_SHA}
WORKDIR /app
COPY --from=build --chown=1000:1000 /app/.next/standalone ./
COPY --from=build --chown=1000:1000 /app/.next/static ./.next/static
USER 1000:1000
EXPOSE 3000
LABEL org.opencontainers.image.source="https://github.com/AbdulWahabTanveer/eks-gitops-platform" \
      org.opencontainers.image.description="Course platform web front end" \
      org.opencontainers.image.licenses="MIT"
CMD ["node", "server.js"]
