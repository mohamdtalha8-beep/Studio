FROM node:22-slim

WORKDIR /app

COPY package.json ./
RUN npm install --omit=dev --no-audit --no-fund

COPY server.mjs ./
COPY studio ./studio
RUN mkdir -p generated && chown -R node:node /app

ENV NODE_ENV=production
ENV PORT=8787

USER node
EXPOSE 8787

CMD ["node", "server.mjs"]
