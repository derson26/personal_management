# Build
FROM node:22-alpine AS build
WORKDIR /app
COPY . .
RUN npm ci && npm run build

# Runtime
FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/.output .output
COPY --from=build /app/node_modules node_modules
EXPOSE 8080
CMD ["node", ".output/server/index.mjs"]
