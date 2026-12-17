#!/bin/sh
set -e
npx prisma migrate deploy --schema=packages/database/prisma/schema.prisma
node packages/database/dist/seed.js
exec node apps/api/dist/server.js
