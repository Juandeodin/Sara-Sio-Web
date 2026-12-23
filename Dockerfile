FROM node:22-alpine

# su-exec: para arrancar como usuario sin privilegios tras ajustar permisos
RUN apk add --no-cache su-exec

WORKDIR /app
COPY package.json ./
COPY server ./server
COPY public ./public
# Contenido inicial: se copia a /app/storage/data solo si está vacío
COPY data ./data
COPY docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
RUN chmod +x /usr/local/bin/docker-entrypoint.sh

ENV NODE_ENV=production \
    PORT=8080 \
    DATA_DIR=/app/storage/data \
    MEDIA_DIR=/app/storage/media

EXPOSE 8080
VOLUME ["/app/storage/data", "/app/storage/media"]

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
  CMD wget -qO- http://127.0.0.1:${PORT}/api/session >/dev/null || exit 1

ENTRYPOINT ["docker-entrypoint.sh"]
CMD ["node", "server/server.js"]
