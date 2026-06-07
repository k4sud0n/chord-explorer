# ── 1단계: 의존성 설치 ──────────────────────────────────────────────────────────
FROM node:22-slim AS deps
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev

# ── 2단계: TypeScript 빌드 ──────────────────────────────────────────────────────
FROM node:22-slim AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY tsconfig.json ./
COPY src ./src
RUN npm run build

# ── 3단계: 최종 런타임 이미지 ──────────────────────────────────────────────────
FROM node:22-slim AS runner
WORKDIR /app

# node:sqlite 실험적 기능 경고 억제
ENV NODE_ENV=production \
    NODE_NO_WARNINGS=1 \
    PORT=8000

COPY --from=deps /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist

EXPOSE 8000
CMD ["node", "dist/index.js"]
