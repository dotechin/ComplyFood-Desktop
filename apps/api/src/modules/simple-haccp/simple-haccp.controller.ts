import { Body, Controller, Get, Patch, Post, Query, Res, UseGuards } from '@nestjs/common';
import { Response } from 'express';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles, UserRole } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { SimpleHaccpService } from './simple-haccp.service';

class SimpleHaccpApplianceDto {
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  name: string;

  @IsIn(['fridge', 'freezer', 'other'])
  category: 'fridge' | 'freezer' | 'other';

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-100)
  @Max(200)
  limit?: number | null;
}

class SaveSimpleHaccpProfileDto {
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  businessType: string;

  @IsString()
  @MinLength(2)
  @MaxLength(160)
  asl: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  responsiblePerson?: string;

  @IsBoolean()
  servesPastries: boolean;

  @IsBoolean()
  servesKitchenDishes: boolean;

  @IsArray()
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => SimpleHaccpApplianceDto)
  appliances: SimpleHaccpApplianceDto[];

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;
}

class ConfirmSimpleHaccpDailyDto {
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'date must use YYYY-MM-DD format' })
  date: string;

  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  checks: string[];

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  note?: string;
}

@Controller('simple-haccp')
@UseGuards(JwtAuthGuard, RolesGuard)
export class SimpleHaccpController {
  constructor(private readonly simpleHaccpService: SimpleHaccpService) {}

  @Get('profile')
  getProfile(@CurrentUser() user: any) {
    return this.simpleHaccpService.getProfile(user.orgId);
  }

  @Patch('profile')
  @Roles(UserRole.ADMIN)
  saveProfile(@CurrentUser() user: any, @Body() dto: SaveSimpleHaccpProfileDto) {
    return this.simpleHaccpService.saveProfile(user.orgId, {
      ...dto,
      appliances: dto.appliances.map((appliance) => ({
        name: appliance.name,
        category: appliance.category,
        limit: appliance.limit ?? null,
      })),
    });
  }

  @Get('plan')
  getPlan(@CurrentUser() user: any) {
    return this.simpleHaccpService.getPlan(user.orgId);
  }

  @Get('today')
  getToday(@CurrentUser() user: any, @Query('date') date?: string) {
    return this.simpleHaccpService.getToday(user.orgId, date);
  }

  @Post('confirm')
  @Roles(UserRole.ADMIN, UserRole.STAFF)
  confirmDaily(@CurrentUser() user: any, @Body() dto: ConfirmSimpleHaccpDailyDto) {
    return this.simpleHaccpService.confirmDaily(user.orgId, user.id, dto);
  }

  @Get('pack/pdf')
  async exportPackPdf(@CurrentUser() user: any, @Res() res: Response) {
    const pdf = await this.simpleHaccpService.exportPackPdf(user.orgId);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'attachment; filename="simple-haccp-inspection-pack.pdf"');
    res.send(pdf);
  }

  @Get('pack')
  getPack(@CurrentUser() user: any) {
    return this.simpleHaccpService.getPack(user.orgId);
  }
}
