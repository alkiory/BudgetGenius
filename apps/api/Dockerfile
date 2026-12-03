# Multi-stage build for the API.
#
# Why two stages: the previous single stage installed every workspace project
# (web client and landing included), kept devDependencies and ran migrations
# with `ts-node`. The runtime only needs the compiled API and its production
# dependencies, so the builder does the install/build and `pnpm deploy` emits a
# self-contained tree for the final image.
FROM node:22-alpine AS builder

# Same Node major (22) as CI and the web image; pnpm matches packageManager.
RUN npm install -g pnpm@12.23.0
WORKDIR /app

# Manifests first: a source-only change reuses the dependency layer.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json ./apps/api/
RUN pnpm install --frozen-lockfile --filter api...

COPY apps/api ./apps/api
RUN pnpm --filter api build

# One production tree with no devDependencies and no links to workspace
# projects. `pnpm deploy` prunes node_modules; the compiled `dist/` is copied
# into the runtime stage below because the pack step skips gitignored paths.
RUN pnpm --filter api deploy --prod /prod/api \
    && rm -rf /prod/api/src /prod/api/test /prod/api/logs /prod/api/uploads \
       /prod/api/Dockerfile /prod/api/README.md /prod/api/jest.config.ts \
       /prod/api/nest-cli.json /prod/api/tsconfig*.json /prod/api/pnpm-*.yaml \
       /prod/api/*.tsbuildinfo

FROM node:22-alpine AS runner

ENV NODE_ENV=production \
    PORT=5000
WORKDIR /app

COPY --from=builder /prod/api ./
# `pnpm deploy` packs like npm and skips gitignored paths, so the compiled
# output is copied explicitly instead of relying on the deploy tree.
COPY --from=builder /app/apps/api/dist ./dist

EXPOSE 5000

# Migrations are a separate one-shot compose service (`bg-migrate-prod`), so a
# backend restart does not re-run them and the API boots straight into Node.
CMD ["node", "dist/src/main.js"]
