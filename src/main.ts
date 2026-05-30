import 'dotenv/config';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app/app.module';
import * as fs from 'fs';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  const corsOrigins = (process.env.CORS_ORIGINS ?? '')
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean);
  const allowAllInDev =
    process.env.CORS_ALLOW_ALL === 'true' &&
    process.env.NODE_ENV !== 'production';

  app.enableCors({
    origin: (origin, callback) => {
      // Allow non-browser / same-origin requests (no Origin header)
      if (!origin) return callback(null, true);

      // Development escape hatch (matches README)
      if (allowAllInDev) return callback(null, true);

      // Backwards-compatible default: if no allowlist configured, allow all origins.
      if (corsOrigins.length === 0) return callback(null, true);

      return callback(null, corsOrigins.includes(origin));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Authorization',
      'Content-Type',
      'Accept',
      'Origin',
      'idempotency-key',
      'X-Requested-With',
    ],
    exposedHeaders: ['Content-Disposition'],
    optionsSuccessStatus: 204,
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  const config = new DocumentBuilder()
    .setTitle('Water API')
    .setDescription('API documentation for water application')
    .setVersion('1.0')
    .addBearerAuth()
    .build();
  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('api', app, document);
  if (process.env.NODE_ENV === 'development') {
    fs.writeFileSync('./swagger.json', JSON.stringify(document, null, 2));
  }
  await app.listen(process.env.PORT ?? 3000);
  console.log(
    `Water API v1 is running on: http://localhost:${process.env.PORT ?? 3000}`,
  );
}
void bootstrap();
