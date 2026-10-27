# Build
FROM node:22.14-alpine AS build
WORKDIR /app
COPY . .
RUN npm install && npm run build

# Runtime
FROM node:22.14-alpine
WORKDIR /app
ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=8080
COPY --from=build /app/.output .output
COPY --from=build /app/node_modules node_modules
# O schema (db/schema.sql) é lido do disco pelo servidor da BD central.
COPY --from=build /app/db db
EXPOSE 8080
CMD ["node", ".output/server/index.mjs"]
