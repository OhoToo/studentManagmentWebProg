FROM node:24-alpine AS build
WORKDIR /app
COPY . .
WORKDIR /app/frontend
RUN npm ci --ignore-scripts
RUN npm run build

FROM node:24-alpine AS frontend
WORKDIR /app
COPY --from=build /app/frontend/build ./build
COPY --from=build /app/frontend/node_modules ./node_modules
COPY --from=build /app/frontend/package.json ./package.json
USER node
CMD ["node", "build"]

FROM nginx:stable-alpine AS web
COPY docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/frontend/build/client /usr/share/nginx/html
