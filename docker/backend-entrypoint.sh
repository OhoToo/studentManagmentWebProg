#!/bin/sh
set -e
if [ ! -s /app/secrets/jwt-secret ]; then
    umask 077
    head -c 32 /dev/urandom | base64 > /app/secrets/jwt-secret
fi
export JWT_SECRET="${JWT_SECRET:-$(cat /app/secrets/jwt-secret)}"
exec java -jar /app/app.jar
