# syntax=docker/dockerfile:1.7
FROM node:26-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

FROM node:26-alpine
# Pick up OS security fixes released after the base image was built, and drop npm and corepack:
# the app never runs them, and their bundled dependencies are most of the image's CVE surface.
RUN apk upgrade --no-cache \
 && rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack \
      /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack
ARG APP_VERSION=dev
ARG GIT_SHA=local
ENV NODE_ENV=production APP_VERSION=${APP_VERSION} GIT_SHA=${GIT_SHA}
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY package.json ./
COPY src ./src
COPY migrations ./migrations
# The node user (uid 1000) exists in the base image; the chart also enforces runAsNonRoot.
USER 1000:1000
EXPOSE 8080
LABEL org.opencontainers.image.source="https://github.com/AbdulWahabTanveer/eks-gitops-platform" \
      org.opencontainers.image.description="Course platform API" \
      org.opencontainers.image.licenses="MIT"
CMD ["node", "src/server.js"]
