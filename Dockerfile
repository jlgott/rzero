FROM node:22-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts
COPY . .
RUN npx tsc -p tsconfig.json \
 && npx tsc -p tsconfig.test.json \
 && node --test out/test/test/*.test.js
RUN mkdir /build \
 && cp web/index.html web/style.css web/manifest.json web/sw.js /build/ \
 && cp -r docs/js /build/js \
 && sed -i "s/__BUILD__/$(cat /build/index.html /build/style.css /build/manifest.json /build/js/*.js | sha256sum | cut -c1-12)/" /build/sw.js
