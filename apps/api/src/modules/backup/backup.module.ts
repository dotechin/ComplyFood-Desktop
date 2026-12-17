import { Module } from '@nestjs/common';
import { BackupController, BackupGoogleCallbackController } from './backup.controller';
import { BackupService } from './backup.service';
import { BackupSettingsService } from './backup-settings.service';
import { GoogleDriveService } from './google-drive.service';

@Module({
  controllers: [BackupController, BackupGoogleCallbackController],
  providers: [BackupSettingsService, GoogleDriveService, BackupService],
})
export class BackupModule {}
