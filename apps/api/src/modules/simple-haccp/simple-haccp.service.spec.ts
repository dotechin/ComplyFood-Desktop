import { BadRequestException, ConflictException } from '@nestjs/common';
import { LogType } from '../logs/entities/log-entry.entity';
import { SimpleHaccpService } from './simple-haccp.service';

const profileEntity = {
  id: 'profile-1',
  orgId: 'org-1',
  businessType: 'Bar / Caffetteria',
  asl: 'ASL Lanciano Vasto Chieti',
  responsiblePerson: 'Maria Rossi',
  servesPastries: true,
  servesKitchenDishes: false,
  appliances: [{ name: 'Frigorifero', category: 'fridge', limit: 4 }],
  notes: null,
  setupCompletedAt: new Date('2026-12-17T08:00:00.000Z'),
  createdAt: new Date('2026-12-17T08:00:00.000Z'),
  updatedAt: new Date('2026-12-17T08:00:00.000Z'),
};

function makeService(overrides: {
  existingProfile?: any;
  org?: any;
  logs?: any[];
  createdLog?: any;
  confirmedLog?: any;
} = {}) {
  const profileRepo = {
    findOne: jest.fn(async () => overrides.existingProfile ?? null),
    create: jest.fn((value) => value),
    save: jest.fn(async (value) => ({
      id: 'profile-1',
      createdAt: new Date('2026-12-17T08:00:00.000Z'),
      updatedAt: new Date('2026-12-17T08:00:00.000Z'),
      ...value,
    })),
  };
  const orgRepo = {
    findOne: jest.fn(async () => overrides.org ?? { id: 'org-1', name: 'Bar da Maria', address: 'Via Roma 1' }),
  };
  const logsService = {
    findAll: jest.fn(async () => overrides.logs ?? []),
    create: jest.fn(async (_orgId, _userId, data) => overrides.createdLog ?? { id: 'log-1', ...data }),
    confirm: jest.fn(async () => overrides.confirmedLog ?? {
      id: 'log-1',
      fields: {
        'Simple HACCP': 'Daily self-check',
        Date: '2026-12-17',
        'Checks completed': 'Fridges and freezers checked — within their limits; Pastry display, packaging and labels checked; Daily cleaning done; Staff hygiene, waste and allergen information checked',
      },
      submittedAt: new Date('2026-12-17T09:30:00.000Z'),
      createdAt: new Date('2026-12-17T09:30:00.000Z'),
    }),
  };
  return {
    service: new SimpleHaccpService(profileRepo as any, orgRepo as any, logsService as any),
    profileRepo,
    orgRepo,
    logsService,
  };
}

describe('SimpleHaccpService', () => {
  it('saves a trimmed profile and marks setup complete', async () => {
    const { service, profileRepo } = makeService();
    const saved = await service.saveProfile('org-1', {
      businessType: '  Bar / Caffetteria ',
      asl: '',
      responsiblePerson: ' Maria Rossi ',
      servesPastries: true,
      servesKitchenDishes: false,
      appliances: [{ name: ' Frigorifero ', category: 'fridge', limit: 4 }],
      notes: '  ',
    });

    expect(profileRepo.save).toHaveBeenCalledWith(expect.objectContaining({
      orgId: 'org-1',
      businessType: 'Bar / Caffetteria',
      asl: 'ASL Lanciano Vasto Chieti',
      responsiblePerson: 'Maria Rossi',
      notes: null,
      appliances: [{ name: 'Frigorifero', category: 'fridge', limit: 4 }],
    }));
    expect(saved.setupCompletedAt).toBeTruthy();
    expect(saved.notes).toBeNull();
  });

  it('rejects duplicate appliance names and invalid limits', async () => {
    const { service, profileRepo } = makeService();
    const base = {
      businessType: 'Bar / Caffetteria',
      asl: 'ASL Lanciano Vasto Chieti',
      servesPastries: true,
      servesKitchenDishes: false,
    };

    await expect(service.saveProfile('org-1', {
      ...base,
      appliances: [
        { name: 'Frigo', category: 'fridge', limit: 4 },
        { name: 'frigo', category: 'freezer', limit: -18 },
      ],
    })).rejects.toBeInstanceOf(BadRequestException);

    await expect(service.saveProfile('org-1', {
      ...base,
      appliances: [{ name: 'Frigo', category: 'fridge', limit: 999 }],
    })).rejects.toBeInstanceOf(BadRequestException);
    expect(profileRepo.save).not.toHaveBeenCalled();
  });

  it('records a real daily confirmation as a confirmed checklist log', async () => {
    const { service, logsService } = makeService({ existingProfile: profileEntity });
    const result = await service.confirmDaily('org-1', 'user-1', {
      date: '2026-12-17',
      checks: ['cold_storage', 'pastry_display', 'cleaning', 'hygiene'],
      note: 'All good this morning',
    });

    expect(logsService.create).toHaveBeenCalledWith('org-1', 'user-1', {
      type: LogType.CHECKLIST,
      fields: expect.objectContaining({
        'Simple HACCP': 'Daily self-check',
        Date: '2026-12-17',
        Result: 'Checked — no deviations reported',
        'Business type': 'Bar / Caffetteria',
        ASL: 'ASL Lanciano Vasto Chieti',
        Note: 'All good this morning',
      }),
    });
    expect(logsService.confirm).toHaveBeenCalledWith('log-1', 'org-1', 'user-1');
    expect(result.date).toBe('2026-12-17');
    expect(result.checks).toHaveLength(4);
  });

  it('requires every applicable check before confirming and does not invent readings', async () => {
    const { service, logsService } = makeService({ existingProfile: profileEntity });

    await expect(service.confirmDaily('org-1', 'user-1', {
      date: '2026-12-17',
      checks: ['cold_storage'],
    })).rejects.toBeInstanceOf(BadRequestException);
    expect(logsService.create).not.toHaveBeenCalled();

    const kitchenService = makeService({
      existingProfile: { ...profileEntity, servesKitchenDishes: true },
    });
    await expect(kitchenService.service.confirmDaily('org-1', 'user-1', {
      date: '2026-12-17',
      checks: ['cold_storage', 'pastry_display', 'cleaning', 'hygiene'],
    })).rejects.toThrow(/Cooking and reheating/);
  });

  it('rejects a second confirmation for the same date', async () => {
    const { service, logsService } = makeService({
      existingProfile: profileEntity,
      logs: [{
        id: 'log-old',
        type: LogType.CHECKLIST,
        fields: { 'Simple HACCP': 'Daily self-check', Date: '2026-12-17' },
      }],
    });

    await expect(service.confirmDaily('org-1', 'user-1', {
      date: '2026-12-17',
      checks: ['cold_storage', 'pastry_display', 'cleaning', 'hygiene'],
    })).rejects.toBeInstanceOf(ConflictException);
    expect(logsService.create).not.toHaveBeenCalled();
  });

  it('returns today status with the checks, confirmation and recent deviations', async () => {
    const confirmation = {
      id: 'log-1',
      type: LogType.CHECKLIST,
      fields: {
        'Simple HACCP': 'Daily self-check',
        Date: '2026-12-17',
        'Checks completed': 'Fridges and freezers checked — within their limits; Daily cleaning done',
        Note: 'Morning check',
      },
      submittedAt: new Date('2026-12-17T09:30:00.000Z'),
      createdAt: new Date('2026-12-17T09:30:00.000Z'),
    };
    const deviation = {
      id: 'log-2',
      type: LogType.INCIDENT,
      fields: { 'Description of deviation / problem': 'Fridge at 6°C' },
      createdAt: new Date('2026-12-16T10:00:00.000Z'),
    };
    const { service } = makeService({
      existingProfile: profileEntity,
      logs: [confirmation, deviation, { id: 'log-3', type: LogType.TEMPERATURE, fields: {}, createdAt: new Date() }],
    });

    const today = await service.getToday('org-1', '2026-12-17');

    expect(today.checks.map((check) => check.key)).toEqual(['cold_storage', 'pastry_display', 'cleaning', 'hygiene']);
    expect(today.confirmed).toEqual({
      id: 'log-1',
      date: '2026-12-17',
      submittedAt: '2026-12-17T09:30:00.000Z',
      checks: ['Fridges and freezers checked — within their limits', 'Daily cleaning done'],
      note: 'Morning check',
    });
    expect(today.recentDeviations).toHaveLength(1);
    expect(today.recentDeviations[0].fields['Description of deviation / problem']).toBe('Fridge at 6°C');
  });

  it('builds an inspection pack and PDF with plan and recorded history', async () => {
    const { service } = makeService({ existingProfile: profileEntity });

    const pack = await service.getPack('org-1');
    expect(pack.plan.asl).toBe('ASL Lanciano Vasto Chieti');
    expect(pack.organization.name).toBe('Bar da Maria');
    expect(pack.confirmations).toEqual([]);
    expect(pack.deviations).toEqual([]);

    const pdf = await service.exportPackPdf('org-1');
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    expect(pdf.toString('latin1')).toContain('Daily check confirmations');
  });
});
