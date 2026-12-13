// Prisma 7 no longer reads .env by itself, so load it for CLI commands
// (generate, migrate, studio). At runtime the URL comes from @nestjs/config instead.
import 'dotenv/config';
import { defineConfig, env } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
  },
  datasource: {
    // In v7 the connection URL lives here, not in schema.prisma.
    url: env('DATABASE_URL'),
  },
});
