export type SimpleHaccpApplianceCategory = 'fridge' | 'freezer' | 'other';

export interface SimpleHaccpAppliance {
  name: string;
  category: SimpleHaccpApplianceCategory;
  limit: number | null;
}

export interface SimpleHaccpProfile {
  id: string;
  orgId: string;
  businessType: string;
  asl: string;
  responsiblePerson: string | null;
  servesPastries: boolean;
  servesKitchenDishes: boolean;
  appliances: SimpleHaccpAppliance[];
  notes: string | null;
  setupCompletedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SimpleHaccpCheck {
  key: string;
  label: string;
  hint: string;
}

export interface SimpleHaccpPlanSection {
  key: string;
  title: string;
  items: string[];
}

export interface SimpleHaccpPlan {
  title: string;
  subtitle: string;
  generatedAt: string;
  businessName: string;
  businessAddress: string | null;
  asl: string;
  sections: SimpleHaccpPlanSection[];
  disclaimer: string;
}

export interface SimpleHaccpConfirmation {
  id: string;
  date: string;
  submittedAt: string | null;
  checks: string[];
  note: string | null;
}

export interface SimpleHaccpDeviation {
  id: string;
  createdAt: string;
  fields: Record<string, any>;
}

export interface SimpleHaccpToday {
  date: string;
  checks: SimpleHaccpCheck[];
  confirmed: SimpleHaccpConfirmation | null;
  recentConfirmations: Array<{ id: string; date: string; submittedAt: string | null }>;
  recentDeviations: SimpleHaccpDeviation[];
}

export interface SimpleHaccpPack {
  generatedAt: string;
  organization: { name: string; address: string | null };
  profile: {
    businessType: string;
    asl: string;
    responsiblePerson: string | null;
    servesPastries: boolean;
    servesKitchenDishes: boolean;
    appliances: SimpleHaccpAppliance[];
    notes: string | null;
  };
  plan: SimpleHaccpPlan;
  confirmations: SimpleHaccpConfirmation[];
  deviations: SimpleHaccpDeviation[];
}

export const SIMPLE_HACCP_DEFAULT_ASL = 'ASL Lanciano Vasto Chieti';

export const SIMPLE_HACCP_BUSINESS_TYPES = [
  'Bar / Caffetteria',
  'Bar con pasticceria',
  'Bar / Caffetteria con piccola cucina',
  'Altro',
];

export const SIMPLE_HACCP_DEFAULT_APPLIANCES: SimpleHaccpAppliance[] = [
  { name: 'Vetrina refrigerata bar', category: 'fridge', limit: 4 },
  { name: 'Frigorifero', category: 'fridge', limit: 4 },
  { name: 'Congelatore', category: 'freezer', limit: -18 },
];
