# The built site comes from the app image (the repo's root Dockerfile); the tests run in a Playwright image.
FROM rzero-build AS app

FROM mcr.microsoft.com/playwright:v1.66.1-noble
WORKDIR /work
COPY package.json package-lock.json ./
RUN npm ci
COPY --from=app /build /site
COPY . .
CMD ["npx", "playwright", "test"]
