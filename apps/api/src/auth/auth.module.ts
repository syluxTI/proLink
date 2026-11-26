import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { TokenService } from './token.service.js';
import { GoogleVerifier } from './providers/google.verifier.js';
import { AppleVerifier } from './providers/apple.verifier.js';

@Module({
  imports: [JwtModule.register({})],
  controllers: [AuthController],
  providers: [AuthService, TokenService, GoogleVerifier, AppleVerifier],
  exports: [TokenService],
})
export class AuthModule {}
