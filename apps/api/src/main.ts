import { Logger, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import { resolve } from 'node:path';
import helmet from 'helmet';
import { AppModule } from './app.module.js';
import { APP_ENV } from './config/config.module.js';
import type { AppEnv } from './config/env.js';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { bufferLogs: true });
  const env = app.get<AppEnv>(APP_ENV);
  const logger = new Logger('Bootstrap');

  app.setGlobalPrefix(env.apiPrefix);
  app.set('trust proxy', env.trustProxy ? 1 : false);
  app.disable('x-powered-by');
  app.use(
    helmet({
      contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } },
      crossOriginResourcePolicy: { policy: 'same-site' },
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
      hsts: env.nodeEnv === 'production' ? { maxAge: 15552000, includeSubDomains: true } : false,
    }),
  );
  app.use(cookieParser());
  if (env.storage.driver === 'local') {
    app.useStaticAssets(resolve(env.uploadsDir), {
      prefix: `/${env.apiPrefix}/uploads/`,
      index: false,
      dotfiles: 'deny',
      maxAge: '365d',
      immutable: true,
      setHeaders: (res) => {
        res.setHeader('Cross-Origin-Resource-Policy', 'same-site');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
      },
    });
  }
  app.useBodyParser('json', { limit: '64kb' });
  app.enableCors({
    origin: [...new Set([...env.webOrigins, ...env.hub.origins])],
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'X-Correlation-ID'],
    maxAge: 600,
  });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: false },
      stopAtFirstError: true,
    }),
  );
  app.enableShutdownHooks();

  if (env.nodeEnv !== 'production') {
    const document = SwaggerModule.createDocument(
      app,
      new DocumentBuilder().setTitle('LoopGate API').setVersion('1.0').addBearerAuth().build(),
    );
    SwaggerModule.setup(`${env.apiPrefix}/docs`, app, document);
  }

  await app.listen(env.port, '0.0.0.0');
  logger.log(`API listening on port ${env.port} with prefix /${env.apiPrefix} (${env.nodeEnv})`);
}

await bootstrap();
