import { Global, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { validateEnv, type AppEnv } from './env.js';

export const APP_ENV = Symbol('APP_ENV');

@Global()
@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      validate: (raw) => {
        validateEnv(raw as NodeJS.ProcessEnv);
        return raw;
      },
    }),
  ],
  providers: [
    {
      provide: APP_ENV,
      useFactory: (): AppEnv => validateEnv(process.env),
    },
  ],
  exports: [APP_ENV],
})
export class AppConfigModule {}
