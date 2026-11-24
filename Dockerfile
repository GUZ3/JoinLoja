# Imagem de produção da JoinLoja (backend + frontend no mesmo container)
FROM node:22-alpine
WORKDIR /app

# dependências primeiro (o Docker reaproveita essa camada se o package.json não mudou)
COPY backend/package*.json backend/
RUN cd backend && npm ci --omit=dev

COPY backend/src backend/src
COPY frontend frontend

ENV NODE_ENV=production PORT=3000 UPLOAD_DIR=/data/uploads
# pasta das fotos enviadas (monte um volume aqui para não perdê-las ao atualizar)
RUN mkdir -p /data/uploads && chown -R node:node /data /app
USER node

WORKDIR /app/backend
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1
CMD ["node", "src/server.js"]
