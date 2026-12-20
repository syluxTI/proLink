import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { ReferralsModule } from '../referrals/referrals.module.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { TokenService } from './token.service.js';
import { GoogleVerifier } from './providers/google.verifier.js';

@Module({
  imports: [JwtModule.register({}), ReferralsModule],
  controllers: [AuthController],
  providers: [AuthService, TokenService, GoogleVerifier],
  exports: [TokenService],
})
export class AuthModule {}
