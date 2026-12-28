import { Inject, Module, type OnModuleInit, Logger } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AppConfigModule, APP_ENV } from './config/config.module.js';
import type { AppEnv } from './config/env.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { AuthModule } from './auth/auth.module.js';
import { UsersModule } from './users/users.module.js';
import { ProfilesModule } from './profiles/profiles.module.js';
import { LinksModule } from './links/links.module.js';
import { SocialIconsModule } from './social-icons/social-icons.module.js';
import { PublicModule } from './public/public.module.js';
import { UploadsModule } from './uploads/uploads.module.js';
import { StorageModule } from './storage/storage.module.js';
import { GalleryModule } from './gallery/gallery.module.js';
import { GenerationsModule } from './generations/generations.module.js';
import { MailModule } from './mail/mail.module.js';
import { BillingModule } from './billing/billing.module.js';
import { CampaignsModule } from './campaigns/campaigns.module.js';
import { AdsModule } from './ads/ads.module.js';
import { ConversionsModule } from './conversions/conversions.module.js';
import { MetaModule } from './meta/meta.module.js';
import { CreditsModule } from './credits/credits.module.js';
import { RendersModule } from './renders/renders.module.js';
import { PublishModule } from './publish/publish.module.js';
import { PaymentsModule } from './payments/payments.module.js';
import { GeoModule } from './geo/geo.module.js';
import { FxModule } from './fx/fx.module.js';
import { ReferralsModule } from './referrals/referrals.module.js';
import { NotificationsModule } from './notifications/notifications.module.js';
import { TrackingModule } from './tracking/tracking.module.js';
import { HubModule } from './hub/hub.module.js';
import { HealthController } from './health/health.controller.js';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard.js';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter.js';
import { TokenService } from './auth/token.service.js';

@Module({
  imports: [
    AppConfigModule,
    PrismaModule,
    ThrottlerModule.forRootAsync({
      inject: [APP_ENV],
      useFactory: (env: AppEnv) => ({
        throttlers: [{ name: 'default', ttl: env.throttleTtl * 1000, limit: env.throttleLimit }],
      }),
    }),
    AuthModule,
    UsersModule,
    ProfilesModule,
    LinksModule,
    SocialIconsModule,
    PublicModule,
    StorageModule,
    UploadsModule,
    GalleryModule,
    GenerationsModule,
    MailModule,
    BillingModule,
    CreditsModule,
    CampaignsModule,
    RendersModule,
    AdsModule,
    ConversionsModule,
    MetaModule,
    PublishModule,
    PaymentsModule,
    GeoModule,
    FxModule,
    ReferralsModule,
    NotificationsModule,
    TrackingModule,
    HubModule,
  ],
  controllers: [HealthController],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
  ],
})
export class AppModule implements OnModuleInit {
  private readonly logger = new Logger(AppModule.name);

  constructor(
    @Inject(APP_ENV) private readonly env: AppEnv,
    private readonly tokens: TokenService,
  ) {}

  onModuleInit(): void {
    if (!this.env.googleClientId) this.logger.warn('GOOGLE_CLIENT_ID not configured: Google sign-in disabled');
    if (!this.env.pix.key || !this.env.pix.receiver) {
      this.logger.warn('PIX_KEY/PIX_RECEIVER_NAME not configured: paid checkout is unavailable');
    }
    if (this.env.mail.driver === 'log') {
      this.logger.warn('MAIL_DRIVER=log: transactional e-mails are only written to the log');
    }
    if (this.env.hub.upstreamUrl && this.env.hub.adminPassword) {
      this.logger.warn('HUB_UPSTREAM_URL and HUB_ADMIN_PASSWORD are both set: the Sylux API checks the password and the local one is ignored');
    }
    if (!this.env.hub.upstreamUrl && !this.env.hub.adminPassword) {
      this.logger.warn('Neither HUB_UPSTREAM_URL nor HUB_ADMIN_PASSWORD is configured: the Sylux Hub console cannot sign in');
    } else {
      if (!this.env.hub.adminEmail) this.logger.warn('HUB_ADMIN_EMAIL not configured: the Sylux Hub console cannot sign in');
      if (this.env.hub.origins.length === 0) this.logger.warn('HUB_ORIGIN not configured: browsers on the Sylux Hub will be refused');
    }
    if (this.env.nodeEnv === 'production' && !this.env.cookieSecure) {
      this.logger.warn('COOKIE_SECURE=false in production: refresh cookies will be sent over plain HTTP');
    }
    const purge = () =>
      this.tokens
        .purgeExpired()
        .then((count) => count > 0 && this.logger.log(`Purged ${count} expired refresh tokens`))
        .catch((error: Error) => this.logger.warn(`Refresh token purge failed: ${error.message}`));
    void purge();
    setInterval(purge, 6 * 60 * 60 * 1000).unref();
  }
}
