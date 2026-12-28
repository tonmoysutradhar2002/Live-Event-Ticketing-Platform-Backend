# Builds the web app from its own repository, so "docker compose up" needs only this one
FROM node:22-alpine
WORKDIR /app
ADD https://github.com/tonmoysutradhar2002/Live-Event-Ticketing-Platform-Dashboard.git#main .
RUN npm ci
# Next.js writes this address into the JavaScript for the browser, so it is needed while building
ARG NEXT_PUBLIC_API_URL
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL
RUN npm run build
CMD ["npm", "start"]
