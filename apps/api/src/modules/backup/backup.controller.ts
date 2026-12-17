import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import { Response } from 'express';
import { IsBoolean, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles, UserRole } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { BackupService } from './backup.service';

class BackupSettingsDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(300)
  googleClientId?: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  googleClientSecret?: string;

  @IsOptional()
  @IsString()
  @MinLength(8)
  @MaxLength(200)
  password?: string;

  @IsOptional()
  @IsString()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/)
  dailyTime?: string;

  @IsOptional()
  @IsBoolean()
  enabled?: boolean;
}

class BackupFileDto {
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  fileId: string;

  @IsString()
  @MinLength(1)
  @MaxLength(200)
  password: string;
}

@Controller('backup')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
export class BackupController {
  constructor(private readonly backupService: BackupService) {}

  @Get('status')
  getStatus() {
    return this.backupService.getStatus();
  }

  @Post('settings')
  @HttpCode(200)
  updateSettings(@Body() body: BackupSettingsDto) {
    return this.backupService.updateSettings(body);
  }

  @Get('google/connect')
  async connect(@CurrentUser() user: any) {
    return { url: await this.backupService.getConnectUrl(user?.email) };
  }

  @Post('google/disconnect')
  @HttpCode(200)
  disconnect() {
    return this.backupService.disconnectGoogle();
  }

  @Post('run')
  @HttpCode(200)
  runBackup() {
    return this.backupService.createBackup();
  }

  @Get('files')
  listFiles() {
    return this.backupService.listBackups();
  }

  @Post('restore/preview')
  @HttpCode(200)
  preview(@Body() body: BackupFileDto) {
    return this.backupService.previewBackup(body.fileId, body.password);
  }

  @Post('restore')
  @HttpCode(200)
  restore(@Body() body: BackupFileDto) {
    return this.backupService.restoreBackup(body.fileId, body.password);
  }

  @Delete('files/:id')
  deleteFile(@Param('id') id: string) {
    return this.backupService.deleteBackup(id);
  }
}

/**
 * Google redirects the browser here without our login header. The random
 * state value created by an authenticated admin proves the callback belongs
 * to a connection started in this app.
 */
@Controller('backup/google')
export class BackupGoogleCallbackController {
  constructor(private readonly backupService: BackupService) {}

  @Get('callback')
  async callback(
    @Query('code') code: string,
    @Query('state') state: string,
    @Query('error') error: string,
    @Res() response: Response,
  ) {
    const webUrl = (process.env.WEB_URL || 'http://localhost:3000')
      .split(',')
      .map((value) => value.trim())
      .filter(Boolean)[0]
      .replace(/\/+$/, '');
    try {
      if (error || !code || !state) throw new Error('Google sign-in was cancelled.');
      await this.backupService.completeGoogleConnect(code, state);
      response.redirect(302, `${webUrl}/settings?backup=connected`);
    } catch {
      response.redirect(302, `${webUrl}/settings?backup=error`);
    }
  }
}
