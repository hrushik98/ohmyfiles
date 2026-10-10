FROM node:24-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build
FROM node:24-slim
WORKDIR /app
COPY --from=build /app/dist ./dist
COPY --from=build /app/src/tools/registry.json ./src/tools/registry.json
COPY server.mjs ./server.mjs
COPY server ./server
ENV NODE_ENV=production
USER node
EXPOSE 8080
CMD ["node", "server.mjs"]
