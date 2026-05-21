import 'dotenv/config';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app/app.module';
import * as fs from 'fs';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  app.enableCors({
    origin: true,
    credentials: true,
  });
  // const corsOrigins = (process.env.CORS_ORIGINS ?? '')
  //   .split(',')
  //   .map((v) => v.trim())
  //   .filter(Boolean);
  // const allowAllInDev = process.env.CORS_ALLOW_ALL === 'true';
  // app.enableCors({
  //   origin: (origin, callback) => {
  //     console.log('CORS ORIGIN =>', origin);
  //     if (!origin) return callback(null, true); // non-browser clients
  //     if (allowAllInDev && process.env.NODE_ENV === 'development') {
  //       return callback(null, true);
  //     }
  //     console.log("corsOrigins", corsOrigins)
  //     if (corsOrigins.length === 0) return callback(null, false);
  //     return callback(null, corsOrigins.includes(origin));
  //   },
  //   credentials: true,
  //   methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  //   allowedHeaders: [
  //     'Authorization',
  //     'Content-Type',
  //     'Accept',
  //     'Origin',
  //     'X-Requested-With',
  //   ],
  //   exposedHeaders: ['Content-Disposition'],
  // });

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
    `Water API is running on: http://localhost:${process.env.PORT ?? 3000}`,
  );
}
void bootstrap();
