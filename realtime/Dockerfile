FROM node:24-alpine

WORKDIR /app
COPY server.mjs audit.mjs authorization.mjs notifications.mjs csv.mjs student-csv.mjs ./
RUN mkdir -m 700 /app/data && chown node:node /app/data

ENV HOST=0.0.0.0 \
    AUDIT_FILE=/app/data/student-events.jsonl
USER node
EXPOSE 3001
CMD ["node", "server.mjs"]
