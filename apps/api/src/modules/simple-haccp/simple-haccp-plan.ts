import type {
  SimpleHaccpCheck,
  SimpleHaccpPlan,
  SimpleHaccpPlanSection,
  SimpleHaccpProfile,
} from '@complyfood/shared';

type ProfileLike = Pick<
  SimpleHaccpProfile,
  'businessType' | 'asl' | 'responsiblePerson' | 'servesPastries' | 'servesKitchenDishes' | 'appliances' | 'notes'
>;

type OrganizationLike = { name: string; address?: string | null } | null | undefined;

const APPLIANCE_LABELS: Record<string, string> = {
  fridge: 'chilled',
  freezer: 'frozen',
  other: 'other unit',
};

function applianceLine(appliance: { name: string; category: string; limit: number | null }) {
  const category = APPLIANCE_LABELS[appliance.category] ?? appliance.category;
  const limit = appliance.category === 'other' || appliance.limit === null || appliance.limit === undefined
    ? 'no fixed temperature limit set'
    : `keep at or below ${appliance.limit}°C`;
  return `${appliance.name} (${category}) — ${limit}`;
}

/** Real, minimal checks shown on the Today screen. No readings are invented. */
export function buildSimpleHaccpChecks(
  profile: Pick<ProfileLike, 'servesPastries' | 'servesKitchenDishes'>,
): SimpleHaccpCheck[] {
  const checks: SimpleHaccpCheck[] = [
    {
      key: 'cold_storage',
      label: 'Fridges and freezers checked — within their limits',
      hint: 'Look at the thermometer or display of each cold unit. Record a problem if a unit is outside its limit.',
    },
  ];
  if (profile.servesPastries) {
    checks.push({
      key: 'pastry_display',
      label: 'Pastry display, packaging and labels checked',
      hint: 'Pastries are protected, within date, and allergen information is available.',
    });
  }
  if (profile.servesKitchenDishes) {
    checks.push({
      key: 'kitchen_cooking',
      label: 'Cooking and reheating checked — pasta, panini and fillings',
      hint: 'Food is cooked or reheated fully. If you use a probe, write down the reading you really measured.',
    });
  }
  checks.push(
    {
      key: 'cleaning',
      label: 'Daily cleaning done',
      hint: 'Bar counters, work surfaces, equipment, sinks and handwash station are clean.',
    },
    {
      key: 'hygiene',
      label: 'Staff hygiene, waste and allergen information checked',
      hint: 'Clean hands and clothes, bins closed, allergen information ready for customers.',
    },
  );
  return checks;
}

export function buildSimpleHaccpPlan(
  profile: ProfileLike,
  organization: OrganizationLike,
  generatedAt: Date = new Date(),
): SimpleHaccpPlan {
  const businessName = organization?.name?.trim() || 'Food business';
  const businessAddress = organization?.address?.trim() || null;
  const asl = profile.asl.trim() || 'your local ASL';
  const responsible = profile.responsiblePerson?.trim() || 'the business owner';
  const checks = buildSimpleHaccpChecks(profile);
  const appliances = profile.appliances ?? [];

  const activities: string[] = [
    'Bar and caffetteria service (coffee, drinks, cold and ambient food).',
  ];
  if (profile.servesPastries) {
    activities.push('Service of pastries and baked goods, including display and packaging.');
  }
  if (profile.servesKitchenDishes) {
    activities.push('Small kitchen service: dishes such as pasta and panini, cooked or reheated to order.');
  } else {
    activities.push('Small kitchen dishes are not active yet. Switch them on in Setup before you start serving pasta or panini.');
  }

  const sections: SimpleHaccpPlanSection[] = [
    {
      key: 'business_profile',
      title: '1. Business profile',
      items: [
        `Business name: ${businessName}`,
        ...(businessAddress ? [`Address: ${businessAddress}`] : []),
        `Business type: ${profile.businessType}`,
        `Competent authority: ${asl}`,
        `Responsible person: ${responsible}`,
        ...activities,
        ...(profile.notes?.trim() ? [`Notes: ${profile.notes.trim()}`] : []),
      ],
    },
    {
      key: 'process_flow',
      title: '2. Activities, equipment and process flow',
      items: [
        'Flow: receive → store in cold units → prepare and display → cook or reheat (when kitchen dishes are active) → serve → clean → remove waste.',
        ...(appliances.length > 0
          ? appliances.map((appliance) => `Equipment: ${applianceLine(appliance)}.`)
          : ['Equipment: no cold units listed yet. Add your fridges and freezers in Setup.']),
      ],
    },
    {
      key: 'hazards',
      title: '3. Hazards and control measures',
      items: [
        'Cold storage: chilled food stays at 4°C or below and frozen food at -18°C or below, unless your own unit label shows a different limit. Check each cold unit on every opening day.',
        'Receiving: check the supplier, product condition and delivery temperature of chilled and frozen goods. Reject damaged or out-of-limit goods.',
        ...(profile.servesPastries
          ? ['Pastry display: keep pastries covered or protected, use clean tongs or gloves, check shelf life and labels.']
          : []),
        ...(profile.servesKitchenDishes
          ? [
              'Cooking: cook pasta, meat, eggs and fillings fully. If you use a probe, record the actual reading.',
              'Reheating: reheat food until it is piping hot all the way through, then serve.',
              'Hot holding (if used): keep hot food at 63°C or above. Do not hold it below this limit.',
            ]
          : []),
        'Allergens: keep allergen information for pastries, pasta, panini and drinks (for example gluten, milk, eggs, nuts) available to staff and customers, including loose or unpacked food.',
        'Cleaning: clean and sanitise contact surfaces, equipment, sinks and the handwash station every day.',
        'Staff hygiene: clean hands, clean work clothes, and do not handle food when ill with vomiting or diarrhoea.',
        'Traceability: keep delivery notes, invoices and lot codes so you can trace one step back and one step forward.',
        'Waste and pests: remove waste often, keep bins closed, watch for signs of pests.',
      ],
    },
    {
      key: 'monitoring',
      title: '4. Monitoring and records (simplified)',
      items: [
        `On each opening day, check these points: ${checks.map((check) => check.label).join('; ')}.`,
        'Simplified approach: EU Commission Notice 2022/C 355/01 lets small food businesses with low-risk, standardised activities use simplified procedures and, for very small businesses, keep records only of deviations or failures. Ask your ASL before you rely on exception-only records.',
        'In ComplyFood: confirm the daily check on the Simple HACCP page after you have really checked. The app records who confirmed and when.',
        'Record every problem or deviation: what happened, the immediate correction, what you did with the food, and how you will prevent a repeat.',
        'No invented readings: never enter a temperature you did not measure. The app does not fill in preset temperatures or create sample readings for you.',
      ],
    },
    {
      key: 'cleaning',
      title: '5. Cleaning plan',
      items: [
        'Every day: bar counters, work surfaces, sinks, taps, handwash station (soap and paper towels), floors and bins.',
        'After each use: espresso steam wands and any equipment that touched milk or food.',
        ...(profile.servesPastries
          ? ['Every day: pastry work surfaces, display case and serving tools.']
          : []),
        ...(profile.servesKitchenDishes
          ? ['Every day and between dishes: kitchen work surfaces, cutting boards, knives, pans and utensils.']
          : []),
        'Every week: inside of fridges and freezers, shelves, door seals and drains.',
        'Every month: ice machine (if used) — empty, descale and sanitise.',
      ],
    },
    {
      key: 'allergens_traceability',
      title: '6. Allergens and traceability',
      items: [
        'The 14 allergens to declare include: cereals with gluten, crustaceans, eggs, fish, peanuts, soya, milk, nuts, celery, mustard, sesame, sulphur dioxide or sulphites, lupin and molluscs.',
        'Keep a simple allergen list for your menu (pastries, pasta, panini, drinks) and update it when a recipe or supplier changes.',
        'Keep delivery documents and label lot codes. If a customer asks, staff must be able to give correct allergen information.',
      ],
    },
    {
      key: 'training',
      title: '7. Staff hygiene and training',
      items: [
        'All staff know this plan, their daily check tasks and how to record a deviation.',
        'Staff follow the food hygiene training rules that apply in Italy and Abruzzo. Keep training records and certificates.',
        'New staff read this plan before they handle food.',
      ],
    },
    {
      key: 'verification',
      title: '8. Owner checks and inspection',
      items: [
        'Review the daily confirmations and any deviations regularly. Follow up open problems.',
        'Check that thermometers, cold units and cleaning products work correctly.',
        'Use "Download inspection pack (PDF)" to give the ASL your plan, daily confirmations and deviations.',
        'Update this plan when your activities change, for example when you start serving pasta or panini.',
      ],
    },
    {
      key: 'records',
      title: '9. Records to keep',
      items: [
        'Daily confirmations from this app (date, time, person, checks completed) or your paper equivalent.',
        'Deviation records with correction, food disposition and prevention.',
        'Delivery notes, invoices and labels for traceability.',
        'Training records and supplier documents. Upload important files to Documents for safe keeping.',
      ],
    },
  ];

  return {
    title: `Simplified HACCP self-control plan — ${profile.businessType}`,
    subtitle: `Prepared for ${businessName} with ${asl} in mind. Based on Regulation (EC) 852/2004 and EU Commission Notice 2022/C 355/01.`,
    generatedAt: generatedAt.toISOString(),
    businessName,
    businessAddress,
    asl,
    sections,
    disclaimer:
      `This plan is a practical template. It is not an official ASL approval. Check it with ${asl} and update it when your activities change.`,
  };
}
