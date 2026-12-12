FROM node:22-alpine

WORKDIR /app

COPY package*.json ./
RUN npm ci --omit=dev

COPY . .

RUN mkdir -p /app/storage/pdfs

EXPOSE 5000

CMD ["node", "src/server.js"]
