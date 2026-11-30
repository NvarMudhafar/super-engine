# For hosts other than Render (Koyeb, Railway, Fly.io, a VPS…). Listens on $PORT (default 8080).
FROM node:22-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY . .
ENV NODE_ENV=production
EXPOSE 8080
CMD ["node", "server.js"]
