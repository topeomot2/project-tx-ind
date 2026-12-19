# The broker's image, built from the repo root so the workspace lockfile is
# used:  fly deploy . --config packages/broker/fly.toml --dockerfile packages/broker/Dockerfile
# Holds no secrets: the keys are set as the host's secrets at runtime.
# Same Node as .nvmrc.
FROM node:26.13.1-slim

ENV NODE_ENV=production
WORKDIR /repo
# Node 25+ ships without corepack; pin the pnpm the repo uses.
RUN npm install -g pnpm@12.23.0

# Only what installing the broker's runtime dependencies needs.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/broker/package.json packages/broker/
RUN pnpm install --frozen-lockfile --prod --ignore-scripts --filter @repo/broker

COPY packages/broker/src packages/broker/src

USER node
WORKDIR /repo/packages/broker
EXPOSE 8787
CMD ["node", "src/server.ts"]
