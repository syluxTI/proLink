import { Module } from '@nestjs/common';
import { AppConfigModule } from '../config/config.module.js';
import { PrismaModule } from '../prisma/prisma.module.js';
import { RendersModule } from '../renders/renders.module.js';

@Module({
  imports: [AppConfigModule, PrismaModule, RendersModule],
})
export class WorkerModule {}
