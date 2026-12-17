import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { SimpleHaccpProfileEntity } from './entities/simple-haccp-profile.entity';
import { SimpleHaccpService } from './simple-haccp.service';
import { SimpleHaccpController } from './simple-haccp.controller';
import { LogsModule } from '../logs/logs.module';
import { Organization } from '../organizations/entities/organization.entity';

@Module({
  imports: [TypeOrmModule.forFeature([SimpleHaccpProfileEntity, Organization]), LogsModule],
  providers: [SimpleHaccpService],
  controllers: [SimpleHaccpController],
})
export class SimpleHaccpModule {}
