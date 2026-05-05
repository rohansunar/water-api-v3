import 'dotenv/config';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import { AppModule } from './app/app.module';
import * as fs from "fs";


async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  const config = new DocumentBuilder()
    .setTitle("Water API")
    .setDescription("API documentation for water application")
    .setVersion("1.0")
    .addBearerAuth()
    .build();
  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup("api", app, document);
  if (process.env.NODE_ENV === "development") {
    fs.writeFileSync("./swagger.json", JSON.stringify(document, null, 2));
  }
  await app.listen(process.env.PORT ?? 3000);
  console.log(
    `Water API is running on: http://localhost:${process.env.PORT ?? 3000}`,
  );
}
void bootstrap();
