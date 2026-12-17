import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  SIMPLE_HACCP_DEFAULT_ASL,
  type SimpleHaccpAppliance,
  type SimpleHaccpConfirmation,
  type SimpleHaccpDeviation,
  type SimpleHaccpPack,
  type SimpleHaccpProfile,
  type SimpleHaccpToday,
} from '@complyfood/shared';
import { SimpleHaccpProfileEntity } from './entities/simple-haccp-profile.entity';
import { Organization } from '../organizations/entities/organization.entity';
import { LogsService } from '../logs/logs.service';
import { LogEntry, LogType } from '../logs/entities/log-entry.entity';
import { buildSimpleHaccpChecks, buildSimpleHaccpPlan } from './simple-haccp-plan';

export const SIMPLE_HACCP_MARKER_FIELD = 'Simple HACCP';
export const SIMPLE_HACCP_DAILY_MARKER = 'Daily self-check';
export const SIMPLE_HACCP_DEVIATION_MARKER = 'Deviation';

export interface SaveSimpleHaccpProfileInput {
  businessType: string;
  asl: string;
  responsiblePerson?: string;
  servesPastries: boolean;
  servesKitchenDishes: boolean;
  appliances: SimpleHaccpAppliance[];
  notes?: string;
}

export interface ConfirmSimpleHaccpDailyInput {
  date: string;
  checks: string[];
  note?: string;
}

function toIso(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString();
  return value;
}

function assertCalendarDate(value: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value ?? '')) {
    throw new BadRequestException('date must use YYYY-MM-DD format');
  }
  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw new BadRequestException('date must be a valid calendar date');
  }
  return value;
}

function mapProfile(entity: SimpleHaccpProfileEntity): SimpleHaccpProfile {
  return {
    id: entity.id,
    orgId: entity.orgId,
    businessType: entity.businessType,
    asl: entity.asl,
    responsiblePerson: entity.responsiblePerson ?? null,
    servesPastries: Boolean(entity.servesPastries),
    servesKitchenDishes: Boolean(entity.servesKitchenDishes),
    appliances: Array.isArray(entity.appliances) ? entity.appliances : [],
    notes: entity.notes ?? null,
    setupCompletedAt: toIso(entity.setupCompletedAt),
    createdAt: toIso(entity.createdAt) ?? '',
    updatedAt: toIso(entity.updatedAt) ?? '',
  };
}

function isDailyConfirmation(entry: LogEntry): boolean {
  return entry.type === LogType.CHECKLIST
    && entry.fields?.[SIMPLE_HACCP_MARKER_FIELD] === SIMPLE_HACCP_DAILY_MARKER
    && typeof entry.fields?.['Date'] === 'string';
}

function mapConfirmation(entry: LogEntry): SimpleHaccpConfirmation {
  const rawChecks = entry.fields?.['Checks completed'];
  return {
    id: entry.id,
    date: String(entry.fields?.['Date'] ?? ''),
    submittedAt: toIso(entry.submittedAt ?? entry.createdAt),
    checks: typeof rawChecks === 'string' ? rawChecks.split('; ').filter(Boolean) : [],
    note: typeof entry.fields?.['Note'] === 'string' && entry.fields['Note'].trim()
      ? entry.fields['Note']
      : null,
  };
}

function mapDeviation(entry: LogEntry): SimpleHaccpDeviation {
  return {
    id: entry.id,
    createdAt: toIso(entry.createdAt) ?? '',
    fields: entry.fields ?? {},
  };
}

@Injectable()
export class SimpleHaccpService {
  constructor(
    @InjectRepository(SimpleHaccpProfileEntity)
    private readonly profileRepo: Repository<SimpleHaccpProfileEntity>,
    @InjectRepository(Organization)
    private readonly orgRepo: Repository<Organization>,
    private readonly logsService: LogsService,
  ) {}

  async getProfile(orgId: string): Promise<SimpleHaccpProfile | null> {
    const profile = await this.profileRepo.findOne({ where: { orgId } });
    return profile ? mapProfile(profile) : null;
  }

  private async getProfileEntityOrThrow(orgId: string): Promise<SimpleHaccpProfileEntity> {
    const profile = await this.profileRepo.findOne({ where: { orgId } });
    if (!profile) {
      throw new BadRequestException('Complete Simple HACCP setup first');
    }
    return profile;
  }

  async saveProfile(orgId: string, input: SaveSimpleHaccpProfileInput): Promise<SimpleHaccpProfile> {
    const businessType = String(input.businessType ?? '').trim();
    if (businessType.length < 2 || businessType.length > 120) {
      throw new BadRequestException('Business type must be between 2 and 120 characters');
    }
    const asl = String(input.asl ?? '').trim() || SIMPLE_HACCP_DEFAULT_ASL;
    if (asl.length > 160) {
      throw new BadRequestException('ASL name must be 160 characters or fewer');
    }
    const responsiblePerson = input.responsiblePerson?.trim() || null;
    if (responsiblePerson && responsiblePerson.length > 120) {
      throw new BadRequestException('Responsible person must be 120 characters or fewer');
    }
    const notes = input.notes?.trim() || null;
    if (notes && notes.length > 2000) {
      throw new BadRequestException('Notes must be 2000 characters or fewer');
    }
    const appliances = this.normalizeAppliances(input.appliances ?? []);

    const existing = await this.profileRepo.findOne({ where: { orgId } });
    const entity = existing ?? this.profileRepo.create({ orgId, setupCompletedAt: null });
    entity.businessType = businessType;
    entity.asl = asl;
    entity.responsiblePerson = responsiblePerson;
    entity.servesPastries = Boolean(input.servesPastries);
    entity.servesKitchenDishes = Boolean(input.servesKitchenDishes);
    entity.appliances = appliances;
    entity.notes = notes;
    entity.setupCompletedAt = entity.setupCompletedAt ?? new Date();
    const saved = await this.profileRepo.save(entity);
    return mapProfile(saved);
  }

  private normalizeAppliances(raw: SimpleHaccpAppliance[]): SimpleHaccpAppliance[] {
    if (!Array.isArray(raw)) {
      throw new BadRequestException('Appliances must be a list');
    }
    if (raw.length > 30) {
      throw new BadRequestException('List 30 appliances or fewer');
    }
    const seen = new Set<string>();
    return raw.map((item, index) => {
      const name = String(item?.name ?? '').trim();
      if (!name || name.length > 80) {
        throw new BadRequestException(`Appliance ${index + 1} needs a name of 1 to 80 characters`);
      }
      const key = name.toLocaleLowerCase();
      if (seen.has(key)) {
        throw new BadRequestException(`Duplicate appliance name: ${name}`);
      }
      seen.add(key);
      const category = item?.category;
      if (!['fridge', 'freezer', 'other'].includes(String(category))) {
        throw new BadRequestException(`Appliance ${name} has an unsupported category`);
      }
      if (category === 'other') {
        return { name, category, limit: null };
      }
      if (item?.limit === null || item?.limit === undefined || String(item.limit).trim() === '') {
        throw new BadRequestException(`Appliance ${name} needs a temperature limit between -100 and 200 °C`);
      }
      const limit = Number(item.limit);
      if (!Number.isFinite(limit) || limit < -100 || limit > 200) {
        throw new BadRequestException(`Appliance ${name} needs a temperature limit between -100 and 200 °C`);
      }
      return { name, category, limit };
    });
  }

  async getPlan(orgId: string) {
    const profile = await this.getProfileEntityOrThrow(orgId);
    const org = await this.orgRepo.findOne({ where: { id: orgId } });
    return buildSimpleHaccpPlan(profile, org);
  }

  async getToday(orgId: string, dateInput?: string): Promise<SimpleHaccpToday> {
    const date = dateInput ? assertCalendarDate(dateInput) : new Date().toISOString().slice(0, 10);
    const profile = await this.getProfile(orgId);
    const checks = buildSimpleHaccpChecks(profile ?? { servesPastries: true, servesKitchenDishes: false });
    const logs = await this.logsService.findAll(orgId);
    const confirmations = logs.filter(isDailyConfirmation);
    const todayEntry = confirmations.find((entry) => entry.fields['Date'] === date);
    const recentConfirmations = [...confirmations]
      .sort((a, b) => String(b.fields['Date']).localeCompare(String(a.fields['Date'])))
      .slice(0, 14)
      .map((entry) => ({
        id: entry.id,
        date: String(entry.fields['Date']),
        submittedAt: toIso(entry.submittedAt ?? entry.createdAt),
      }));
    const recentDeviations = logs
      .filter((entry) => entry.type === LogType.INCIDENT)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .slice(0, 10)
      .map(mapDeviation);

    return {
      date,
      checks,
      confirmed: todayEntry ? mapConfirmation(todayEntry) : null,
      recentConfirmations,
      recentDeviations,
    };
  }

  async confirmDaily(
    orgId: string,
    userId: string,
    input: ConfirmSimpleHaccpDailyInput,
  ): Promise<SimpleHaccpConfirmation> {
    const date = assertCalendarDate(input.date);
    const profile = await this.getProfileEntityOrThrow(orgId);
    const applicable = buildSimpleHaccpChecks(profile);
    const submitted = Array.isArray(input.checks) ? input.checks : [];
    const unknown = submitted.filter((key) => !applicable.some((check) => check.key === key));
    if (unknown.length > 0) {
      throw new BadRequestException(`Unknown check: ${unknown.join(', ')}`);
    }
    const missing = applicable.filter((check) => !submitted.includes(check.key));
    if (missing.length > 0) {
      throw new BadRequestException(
        `Complete all checks before confirming. Missing: ${missing.map((check) => check.label).join('; ')}. If a check failed, record a deviation instead.`,
      );
    }
    const note = input.note?.trim() ?? '';
    if (note.length > 2000) {
      throw new BadRequestException('Note must be 2000 characters or fewer');
    }

    const existingLogs = await this.logsService.findAll(orgId, LogType.CHECKLIST);
    if (existingLogs.some((entry) => isDailyConfirmation(entry) && entry.fields['Date'] === date)) {
      throw new ConflictException('The daily check for this date is already recorded');
    }

    const fields: Record<string, any> = {
      [SIMPLE_HACCP_MARKER_FIELD]: SIMPLE_HACCP_DAILY_MARKER,
      Date: date,
      'Checks completed': applicable.map((check) => check.label).join('; '),
      Result: 'Checked — no deviations reported',
      'Business type': profile.businessType,
      ASL: profile.asl,
      ...(note ? { Note: note } : {}),
    };
    const created = await this.logsService.create(orgId, userId, {
      type: LogType.CHECKLIST,
      fields,
    });
    const confirmed = await this.logsService.confirm(created.id, orgId, userId);
    return mapConfirmation(confirmed);
  }

  async getPack(orgId: string): Promise<SimpleHaccpPack> {
    const profile = await this.getProfileEntityOrThrow(orgId);
    const org = await this.orgRepo.findOne({ where: { id: orgId } });
    const plan = buildSimpleHaccpPlan(profile, org);
    const logs = await this.logsService.findAll(orgId);
    const confirmations = logs
      .filter(isDailyConfirmation)
      .map(mapConfirmation)
      .sort((a, b) => b.date.localeCompare(a.date));
    const deviations = logs
      .filter((entry) => entry.type === LogType.INCIDENT)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .map(mapDeviation);

    return {
      generatedAt: new Date().toISOString(),
      organization: { name: org?.name ?? 'Food business', address: org?.address ?? null },
      profile: {
        businessType: profile.businessType,
        asl: profile.asl,
        responsiblePerson: profile.responsiblePerson ?? null,
        servesPastries: Boolean(profile.servesPastries),
        servesKitchenDishes: Boolean(profile.servesKitchenDishes),
        appliances: Array.isArray(profile.appliances) ? profile.appliances : [],
        notes: profile.notes ?? null,
      },
      plan,
      confirmations,
      deviations,
    };
  }

  async exportPackPdf(orgId: string): Promise<Buffer> {
    const pack = await this.getPack(orgId);
    return this.buildPdf(this.packLines(pack));
  }

  private packLines(pack: SimpleHaccpPack): string[] {
    const lines: string[] = [
      pack.plan.title,
      `Generated: ${pack.generatedAt}`,
      `Business: ${pack.organization.name}`,
      ...(pack.organization.address ? [`Address: ${pack.organization.address}`] : []),
      `Business type: ${pack.profile.businessType}`,
      `Competent authority: ${pack.profile.asl}`,
      `Responsible person: ${pack.profile.responsiblePerson ?? '—'}`,
      '',
    ];
    for (const section of pack.plan.sections) {
      lines.push(section.title);
      for (const item of section.items) {
        lines.push(...this.wrapPdfLines(`- ${item}`));
      }
      lines.push('');
    }
    lines.push(`Daily check confirmations (${pack.confirmations.length})`);
    if (pack.confirmations.length === 0) {
      lines.push('No daily confirmations recorded yet.');
    } else {
      for (const confirmation of pack.confirmations) {
        lines.push(...this.wrapPdfLines(
          `${confirmation.date} | confirmed ${confirmation.submittedAt ?? ''} | ${confirmation.checks.join('; ')}${confirmation.note ? ` | Note: ${confirmation.note}` : ''}`,
        ));
      }
    }
    lines.push('');
    lines.push(`Deviations and corrective actions (${pack.deviations.length})`);
    if (pack.deviations.length === 0) {
      lines.push('No deviations recorded.');
    } else {
      for (const deviation of pack.deviations) {
        const fields = deviation.fields ?? {};
        const parts = [
          deviation.createdAt,
          fields['Description of deviation / problem'] ?? fields.description ?? '',
          fields['Immediate correction taken'] ? `Immediate correction: ${fields['Immediate correction taken']}` : '',
          fields['Product disposition'] ? `Food disposition: ${fields['Product disposition']}` : '',
          fields['Preventative action to avoid repeat'] ? `Prevention: ${fields['Preventative action to avoid repeat']}` : '',
        ].filter(Boolean);
        lines.push(...this.wrapPdfLines(parts.join(' | ')));
      }
    }
    lines.push('', pack.plan.disclaimer);
    return lines;
  }

  private wrapPdfLines(text: string, maxLength = 98): string[] {
    const words = text.split(/\s+/).filter(Boolean);
    if (words.length === 0) return [''];
    const lines: string[] = [];
    let current = '';
    for (const word of words) {
      if (!current) {
        current = word;
      } else if (`${current} ${word}`.length <= maxLength) {
        current = `${current} ${word}`;
      } else {
        lines.push(current);
        current = word;
      }
    }
    if (current) lines.push(current);
    return lines;
  }

  private pdfSafe(value: string) {
    return value
      .replace(/\u2192/g, '->')
      .replace(/[\u2013\u2014]/g, '-')
      .replace(/\u2264/g, '<=')
      .replace(/\u2265/g, '>=')
      .replace(/[\u2018\u2019]/g, "'")
      .replace(/[\u201c\u201d]/g, '"')
      .replace(/[^\u0020-\u00FF]/g, '');
  }

  private buildPdf(lines: string[]): Buffer {
    const linesPerPage = 52;
    const safeLines = lines.map((line) => this.pdfSafe(line));
    const chunks = safeLines.reduce<string[][]>((acc, line) => {
      const current = acc[acc.length - 1];
      if (!current || current.length >= linesPerPage) {
        acc.push([line]);
      } else {
        current.push(line);
      }
      return acc;
    }, []);
    if (chunks.length === 0) chunks.push(['ComplyFood Simple HACCP inspection pack']);

    const objects: string[] = [];
    objects.push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj');
    const pageObjectIds: number[] = [];
    const contentObjectIds: number[] = [];
    const fontObjectId = 3;
    let nextObjectId = 4;
    chunks.forEach(() => {
      pageObjectIds.push(nextObjectId);
      contentObjectIds.push(nextObjectId + 1);
      nextObjectId += 2;
    });
    objects.push(
      `2 0 obj\n<< /Type /Pages /Kids [${pageObjectIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageObjectIds.length} >>\nendobj`,
    );
    objects.push(`${fontObjectId} 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj`);
    chunks.forEach((pageLines, index) => {
      const textCommands = pageLines
        .map((line, lineIndex) => `1 0 0 1 50 ${780 - lineIndex * 14} Tm (${this.escapePdfText(line)}) Tj`)
        .join('\n');
      const stream = `BT\n/F1 10 Tf\n${textCommands}\nET`;
      const pageObjectId = pageObjectIds[index];
      const contentObjectId = contentObjectIds[index];
      objects.push(
        `${pageObjectId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${fontObjectId} 0 R >> >> /Contents ${contentObjectId} 0 R >>\nendobj`,
      );
      objects.push(
        `${contentObjectId} 0 obj\n<< /Length ${Buffer.byteLength(stream, 'utf8')} >>\nstream\n${stream}\nendstream\nendobj`,
      );
    });

    let pdf = '%PDF-1.4\n';
    const offsets = [0];
    for (const object of objects) {
      offsets.push(Buffer.byteLength(pdf, 'utf8'));
      pdf += `${object}\n`;
    }
    const xrefOffset = Buffer.byteLength(pdf, 'utf8');
    pdf += `xref\n0 ${objects.length + 1}\n`;
    pdf += '0000000000 65535 f \n';
    for (let i = 1; i < offsets.length; i += 1) {
      pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
    }
    pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
    return Buffer.from(pdf, 'latin1');
  }

  private escapePdfText(value: string) {
    return value
      .replace(/\\/g, '\\\\')
      .replace(/\(/g, '\\(')
      .replace(/\)/g, '\\)');
  }
}
