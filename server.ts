import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import path from 'path';
import fs from 'fs';
import { createServer as createViteServer } from 'vite';
import { getDb } from './server/db/schema.ts';
import { seedDatabaseIfEmpty } from './server/db/seed.ts';
import authRoutes from './server/routes/authRoutes.ts';
import academicRoutes from './server/routes/academicRoutes.ts';
import qaRoutes from './server/routes/qaRoutes.ts';

async function bootstrap() {
  // Initialize SQLite schema & seed realistic demo dataset
  getDb();
  seedDatabaseIfEmpty();

  const app = express();
  const PORT = Number(process.env.PORT || 3000);

  app.set('trust proxy', 1);
  app.use(
    cors({
      origin: true,
      credentials: true,
    })
  );
  app.use(express.json({ limit: '4mb' }));

  // Mount versioned REST API
  app.use('/api/v1/auth', authRoutes);
  app.use('/api/v1', authRoutes); // exposes /api/v1/users cleanly
  app.use('/api/v1', academicRoutes);
  app.use('/api/v1', qaRoutes);

  // Serve Vite in dev or built dist in production
  const distDir = path.resolve(process.cwd(), 'dist');
  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(distDir);

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ARMS & QA Platform running on http://0.0.0.0:${PORT}`);
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
