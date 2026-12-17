import type { SimpleHaccpProfile } from '@complyfood/shared';
import { buildSimpleHaccpChecks, buildSimpleHaccpPlan } from './simple-haccp-plan';

const profile: Pick<SimpleHaccpProfile, 'businessType' | 'asl' | 'responsiblePerson' | 'servesPastries' | 'servesKitchenDishes' | 'appliances' | 'notes'> = {
  businessType: 'Bar / Caffetteria',
  asl: 'ASL Lanciano Vasto Chieti',
  responsiblePerson: 'Maria Rossi',
  servesPastries: true,
  servesKitchenDishes: false,
  appliances: [
    { name: 'Vetrina refrigerata bar', category: 'fridge', limit: 4 },
    { name: 'Congelatore', category: 'freezer', limit: -18 },
  ],
  notes: null,
};

describe('simple HACCP plan', () => {
  it('builds a short plan tailored to a bar with pastries and the local ASL', () => {
    const plan = buildSimpleHaccpPlan(profile, { name: 'Bar da Maria', address: 'Via Roma 1, Lanciano' });

    const text = plan.sections.flatMap((section) => [section.title, ...section.items]).join('\n');
    expect(plan.title).toContain('Bar / Caffetteria');
    expect(plan.subtitle).toContain('ASL Lanciano Vasto Chieti');
    expect(text).toContain('Bar da Maria');
    expect(text).toContain('Maria Rossi');
    expect(text).toContain('Pastry display');
    expect(text).toContain('2022/C 355/01');
    expect(text).toContain('No invented readings');
    expect(text).not.toContain('Reheating: reheat food');
    expect(plan.disclaimer).toContain('not an official ASL approval');
  });

  it('adds cooking, reheating and hot holding when kitchen dishes are switched on', () => {
    const withKitchen = buildSimpleHaccpPlan({ ...profile, servesKitchenDishes: true }, { name: 'Bar da Maria' });
    const text = withKitchen.sections.flatMap((section) => section.items).join('\n');

    expect(text).toContain('Small kitchen service: dishes such as pasta and panini');
    expect(text).toContain('Cooking: cook pasta');
    expect(text).toContain('Reheating: reheat food');
    expect(text).toContain('Hot holding');
    expect(buildSimpleHaccpChecks({ servesPastries: true, servesKitchenDishes: true }).map((check) => check.key))
      .toContain('kitchen_cooking');
  });

  it('keeps the daily checks minimal and omits the kitchen check until it is enabled', () => {
    const checks = buildSimpleHaccpChecks({ servesPastries: true, servesKitchenDishes: false });
    expect(checks.map((check) => check.key)).toEqual([
      'cold_storage',
      'pastry_display',
      'cleaning',
      'hygiene',
    ]);
  });
});
