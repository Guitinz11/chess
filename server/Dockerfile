# Servidor do modo online. Construa a partir da RAIZ do projeto (o servidor usa /shared):
#   docker build -f server/Dockerfile -t xadrez-server .
#   docker run -p 4000:4000 -e CORS_ORIGIN=https://seu-site.vercel.app xadrez-server
FROM node:22-alpine
WORKDIR /app/server
COPY server/package.json ./
RUN npm install --omit=dev && npm cache clean --force
COPY shared /app/shared
COPY server/src ./src
ENV NODE_ENV=production \
    PORT=4000 \
    HOST=0.0.0.0 \
    TRUST_PROXY=1
EXPOSE 4000
USER node
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:${PORT}/health || exit 1
CMD ["npx", "tsx", "src/index.ts"]
