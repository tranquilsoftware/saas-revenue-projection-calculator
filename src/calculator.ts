// Projection engine + settings serialisation.
// Kept out of App.tsx so the maths can be reasoned about (and tested) on its own.

export const DEFAULTS = {
  TARGET_INCOME: 10000,
  AVG_MONTHLY_REVENUE: 50,
  CHURN_RATE: 10,
  CAC: 100,
  EXPANSION_REVENUE: 5,
  SUPPORT_COST: 2,
  INFRA_COST_PER_MONTH: 500,
  SOCIAL_ADS_PER_MONTH: 2000,
  FIXED_COSTS_PER_MONTH: 8000,
  STARTING_CASH: 50000,
  ACQUISITION_GROWTH: 0,
  PROJECTION_MONTHS: 60,
  VALUATION_MULTIPLE: 7,
};

export const THRESHOLDS = {
  LTV_CAC_EXCELLENT: 5,
  LTV_CAC_HEALTHY: 3,
  PAYBACK_EXCELLENT: 6,
  PAYBACK_GOOD: 12,
  PAYBACK_MANAGEABLE: 18,
  NRR_OUTSTANDING: 120,
  NRR_HEALTHY: 100,
  NRR_WARNING: 90,
  GRR_HEALTHY: 90,
  RULE_OF_40: 40,
  BREAKEVEN_GOOD: 24,
  QUICK_RATIO_STRONG: 4,
  QUICK_RATIO_OK: 2,
  RUNWAY_HEALTHY: 18,
  RUNWAY_TIGHT: 6,
  GROSS_MARGIN_HEALTHY: 70,
} as const;

export const CHURN_OPTIONS = [
  { label: 'Successful', rate: 5, description: '5% monthly churn' },
  { label: 'Intermediate', rate: 10, description: '10% monthly churn' },
  { label: 'MVP Product', rate: 25, description: '25% monthly churn' },
];

export interface Plan {
  id: string;
  name: string;
  price: number;
  probability: number;
}

export interface CalculatorState {
  targetIncome: number;
  avgMonthlyRevenue: number;
  plans: Plan[];
  churnRate: number;
  cac: number;
  expansionRevenue: number;
  acquisitionGrowth: number;
  supportCostPerUser: number;
  infrastructureCostPerMonth: number;
  socialAdsPerMonth: number;
  fixedCostsPerMonth: number;
  startingCash: number;
  customersPerMonth: number | null;
}

export interface MonthData {
  month: number;
  revenue: number;
  customers: number;
  activeCustomers: number;
  newCustomers: number;
  mrr: number;
  churnedCustomers: number;
  netRevenue: number;
  expansionRevenue: number;
  operatingCosts: number;
  profit: number;
  cash: number;
  grossProfit: number;
  // MRR movement — signed, so they stack straight into a waterfall
  newMrr: number;
  expansionMrr: number;
  churnedMrr: number;
  netNewMrr: number;
}

export interface BusinessMetrics {
  clv: number;
  arr: number;
  valuation: number;
  valuationLow: number;
  valuationHigh: number;
  paybackPeriod: number;
  grossMargin: number;
  ltvCacRatio: number;
  blendedCac: number;
  nrr: number;
  grr: number;
  ruleOf40: number;
  breakEvenMonth: number;
  averageArpu: number;
  effectiveArpu: number;
  /** Months of cash left. Infinity when the model never goes cash-negative. */
  runwayMonths: number;
  cashTrough: number;
  cashTroughMonth: number;
  quickRatio: number;
  burnMultiple: number;
  breakEvenCustomers: number;
  /** Steady-state customer count (acquisition ÷ churn). Only meaningful at 0% acquisition growth. */
  equilibriumCustomers: number;
  equilibriumMrr: number;
  acquisitionPerMonth: number;
  hasEquilibrium: boolean;
  millionArrMonth: number;
  tenMillionArrMonth: number;
}

export const DEFAULT_STATE: CalculatorState = {
  targetIncome: DEFAULTS.TARGET_INCOME,
  avgMonthlyRevenue: DEFAULTS.AVG_MONTHLY_REVENUE,
  plans: [],
  churnRate: DEFAULTS.CHURN_RATE,
  cac: DEFAULTS.CAC,
  customersPerMonth: null,
  expansionRevenue: DEFAULTS.EXPANSION_REVENUE,
  acquisitionGrowth: DEFAULTS.ACQUISITION_GROWTH,
  supportCostPerUser: DEFAULTS.SUPPORT_COST,
  infrastructureCostPerMonth: DEFAULTS.INFRA_COST_PER_MONTH,
  socialAdsPerMonth: DEFAULTS.SOCIAL_ADS_PER_MONTH,
  fixedCostsPerMonth: DEFAULTS.FIXED_COSTS_PER_MONTH,
  startingCash: DEFAULTS.STARTING_CASH,
};

/** Blended price per active customer. Plans, when present, override the flat ARPU slider. */
export const resolveArpu = (plans: Plan[], avgMonthlyRevenue: number): number => {
  if (plans.length === 0) return avgMonthlyRevenue;
  const totalProb = plans.reduce((sum, p) => sum + p.probability, 0);
  if (totalProb <= 0) return avgMonthlyRevenue;
  return plans.reduce((sum, p) => sum + p.price * (p.probability / totalProb), 0);
};

export const baseAcquisition = (state: CalculatorState): number => {
  if (state.customersPerMonth !== null) return state.customersPerMonth;
  const arpu = resolveArpu(state.plans, state.avgMonthlyRevenue);
  return arpu > 0 ? Math.ceil(state.targetIncome / arpu) : 0;
};

export const calculateProjections = (
  state: CalculatorState,
  months: number = DEFAULTS.PROJECTION_MONTHS
): MonthData[] => {
  const data: MonthData[] = [];
  const arpu = resolveArpu(state.plans, state.avgMonthlyRevenue);
  const acquisitionStart = baseAcquisition(state);
  const growth = 1 + state.acquisitionGrowth / 100;

  let totalCustomers = 0;
  let activeCustomers = 0;
  let cumulativeRevenue = 0;
  let cumulativeNetRevenue = 0;
  let cumulativeProfit = 0;
  let previousMrr = 0;
  let cash = state.startingCash;

  for (let month = 1; month <= months; month++) {
    const newCustomers = Math.round(acquisitionStart * Math.pow(growth, month - 1));

    // Churn hits the base that existed before this month's cohort lands, so a
    // customer can't sign up and churn in the same month.
    const churnedThisMonth = Math.floor(activeCustomers * (state.churnRate / 100));
    activeCustomers = activeCustomers - churnedThisMonth + newCustomers;
    totalCustomers += newCustomers;

    const baseMonthlyRevenue = activeCustomers * arpu;
    const expansionRevenueAmount = previousMrr * (state.expansionRevenue / 100);
    const monthlyRevenue = baseMonthlyRevenue + expansionRevenueAmount;

    // Cost of revenue — the only two lines that belong in gross margin.
    const supportCosts = activeCustomers * state.supportCostPerUser;
    const infraCosts = state.infrastructureCostPerMonth;
    const cogs = supportCosts + infraCosts;

    // Below the gross-margin line.
    const acquisitionCost = newCustomers * state.cac;
    const adSpend = state.socialAdsPerMonth;
    const totalOperatingCosts = cogs + acquisitionCost + adSpend + state.fixedCostsPerMonth;

    const grossProfit = monthlyRevenue - cogs;
    const netMonthlyRevenue = monthlyRevenue - acquisitionCost - adSpend;
    const monthlyProfit = monthlyRevenue - totalOperatingCosts;

    cumulativeRevenue += monthlyRevenue;
    cumulativeNetRevenue += netMonthlyRevenue;
    cumulativeProfit += monthlyProfit;
    cash += monthlyProfit;
    previousMrr = monthlyRevenue;

    data.push({
      month,
      revenue: Math.round(cumulativeRevenue),
      customers: totalCustomers,
      activeCustomers,
      newCustomers,
      mrr: Math.round(monthlyRevenue),
      churnedCustomers: churnedThisMonth,
      netRevenue: Math.round(cumulativeNetRevenue),
      expansionRevenue: Math.round(expansionRevenueAmount),
      operatingCosts: Math.round(totalOperatingCosts),
      profit: Math.round(cumulativeProfit),
      cash: Math.round(cash),
      grossProfit: Math.round(grossProfit),
      newMrr: Math.round(newCustomers * arpu),
      expansionMrr: Math.round(expansionRevenueAmount),
      churnedMrr: -Math.round(churnedThisMonth * arpu),
      netNewMrr: Math.round(newCustomers * arpu + expansionRevenueAmount - churnedThisMonth * arpu),
    });
  }

  return data;
};

export const calculateBusinessMetrics = (
  projections: MonthData[],
  state: CalculatorState
): BusinessMetrics => {
  const finalMonth = projections[projections.length - 1];
  const firstMonth = projections[0];
  const arpu = resolveArpu(state.plans, state.avgMonthlyRevenue);
  const acquisitionPerMonth = baseAcquisition(state);

  const arr = finalMonth ? finalMonth.mrr * 12 : 0;
  const monthlyChurnRate = state.churnRate / 100;

  // Gross margin, measured rather than assumed.
  const grossMargin =
    finalMonth && finalMonth.mrr > 0 ? (finalMonth.grossProfit / finalMonth.mrr) * 100 : 0;
  const grossMarginFraction = grossMargin / 100;

  // LTV on gross profit, not raw revenue.
  const clv = monthlyChurnRate > 0 ? (arpu * grossMarginFraction) / monthlyChurnRate : arpu * 12;

  // Blended CAC folds flat ad spend in with per-customer acquisition cost.
  const finalNew = finalMonth?.newCustomers ?? 0;
  const blendedCac =
    finalNew > 0 ? (finalNew * state.cac + state.socialAdsPerMonth) / finalNew : state.cac;

  // Payback against gross profit per user — the standard definition.
  const grossProfitPerUser = arpu * grossMarginFraction;
  const paybackPeriod = grossProfitPerUser > 0 ? blendedCac / grossProfitPerUser : 0;
  const ltvCacRatio = blendedCac > 0 ? clv / blendedCac : 0;

  const retentionRate = 1 - monthlyChurnRate;
  const nrr = (retentionRate + state.expansionRevenue / 100) * 100;
  const grr = retentionRate * 100;

  // Annualised MRR growth across the projection window.
  const years = projections.length / 12;
  const growthRate =
    firstMonth && finalMonth && firstMonth.mrr > 0 && years > 0
      ? (((finalMonth.mrr - firstMonth.mrr) / firstMonth.mrr) * 100) / years
      : 0;
  const profitMargin =
    finalMonth && finalMonth.mrr > 0
      ? ((finalMonth.mrr - finalMonth.operatingCosts) / finalMonth.mrr) * 100
      : 0;
  const ruleOf40 = growthRate + profitMargin;

  const breakEvenIndex = projections.findIndex((d) => d.mrr >= d.operatingCosts);
  const breakEvenMonth = breakEvenIndex >= 0 ? breakEvenIndex + 1 : -1;

  // Cash: runway is the first month the balance goes under water.
  const bustIndex = projections.findIndex((d) => d.cash < 0);
  const runwayMonths = bustIndex >= 0 ? bustIndex + 1 : Infinity;

  let cashTrough = state.startingCash;
  let cashTroughMonth = 0;
  projections.forEach((d) => {
    if (d.cash < cashTrough) {
      cashTrough = d.cash;
      cashTroughMonth = d.month;
    }
  });

  // Quick ratio over the trailing year: growth MRR vs lost MRR.
  const trailing = projections.slice(-12);
  const gained = trailing.reduce((sum, d) => sum + d.newMrr + d.expansionMrr, 0);
  const lost = trailing.reduce((sum, d) => sum + Math.abs(d.churnedMrr), 0);
  const quickRatio = lost > 0 ? gained / lost : gained > 0 ? Infinity : 0;

  // Burn multiple: cash burned per dollar of new ARR added.
  const burned = Math.max(0, state.startingCash - cashTrough);
  const netNewArr = arr - (firstMonth ? firstMonth.mrr * 12 : 0);
  const burnMultiple = netNewArr > 0 ? burned / netNewArr : 0;

  // Customers needed to cover everything that doesn't scale with users.
  const fixedish = state.fixedCostsPerMonth + state.socialAdsPerMonth + state.infrastructureCostPerMonth;
  const contributionPerUser = arpu - state.supportCostPerUser;
  const breakEvenCustomers = contributionPerUser > 0 ? Math.ceil(fixedish / contributionPerUser) : Infinity;

  const hasEquilibrium = state.acquisitionGrowth === 0 && monthlyChurnRate > 0;
  const equilibriumCustomers = hasEquilibrium ? acquisitionPerMonth / monthlyChurnRate : Infinity;
  const equilibriumMrr = hasEquilibrium
    ? equilibriumCustomers * arpu * (1 + state.expansionRevenue / 100)
    : Infinity;

  const arrMilestone = (target: number) => {
    const idx = projections.findIndex((d) => d.mrr * 12 >= target);
    return idx >= 0 ? idx + 1 : -1;
  };

  const round1 = (n: number) => (Number.isFinite(n) ? Math.round(n * 10) / 10 : n);

  return {
    clv: Math.round(clv),
    arr: Math.round(arr),
    valuation: Math.round(arr * DEFAULTS.VALUATION_MULTIPLE),
    valuationLow: Math.round(arr * 3),
    valuationHigh: Math.round(arr * 15),
    paybackPeriod: round1(paybackPeriod),
    grossMargin: round1(grossMargin),
    ltvCacRatio: round1(ltvCacRatio),
    blendedCac: Math.round(blendedCac),
    nrr: round1(nrr),
    grr: round1(grr),
    ruleOf40: round1(ruleOf40),
    breakEvenMonth,
    averageArpu: round1(arpu),
    effectiveArpu: round1(arpu),
    runwayMonths,
    cashTrough: Math.round(cashTrough),
    cashTroughMonth,
    quickRatio: round1(quickRatio),
    burnMultiple: round1(burnMultiple),
    breakEvenCustomers,
    equilibriumCustomers: Number.isFinite(equilibriumCustomers)
      ? Math.round(equilibriumCustomers)
      : Infinity,
    equilibriumMrr: Number.isFinite(equilibriumMrr) ? Math.round(equilibriumMrr) : Infinity,
    acquisitionPerMonth,
    hasEquilibrium,
    millionArrMonth: arrMilestone(1_000_000),
    tenMillionArrMonth: arrMilestone(10_000_000),
  };
};

// ---------------------------------------------------------------------------
// Settings file I/O
// ---------------------------------------------------------------------------

export const SCHEMA_VERSION = 1;

interface SettingsFile {
  schema: string;
  version: number;
  savedAt: string;
  settings: CalculatorState;
}

const SCHEMA_ID = 'saas-revenue-projection-calculator';

const num = (raw: unknown, fallback: number): number => {
  const n = typeof raw === 'string' ? Number(raw) : raw;
  return typeof n === 'number' && Number.isFinite(n) ? n : fallback;
};

const sanitizePlans = (raw: unknown): Plan[] => {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 20).map((p, i) => {
    const plan = (p ?? {}) as Partial<Plan>;
    return {
      id: typeof plan.id === 'string' && plan.id ? plan.id : `plan-${Date.now()}-${i}`,
      name: typeof plan.name === 'string' ? plan.name.slice(0, 60) : '',
      price: Math.max(0, num(plan.price, 0)),
      probability: Math.min(100, Math.max(0, num(plan.probability, 0))),
    };
  });
};

/** Coerce arbitrary parsed JSON into a usable state. Unknown/missing fields fall back to defaults. */
export const sanitizeState = (raw: unknown): CalculatorState => {
  const r = (raw ?? {}) as Record<string, unknown>;
  const cpm = r.customersPerMonth;

  return {
    targetIncome: Math.max(0, num(r.targetIncome, DEFAULT_STATE.targetIncome)),
    avgMonthlyRevenue: Math.max(0, num(r.avgMonthlyRevenue, DEFAULT_STATE.avgMonthlyRevenue)),
    plans: sanitizePlans(r.plans),
    churnRate: Math.min(100, Math.max(0, num(r.churnRate, DEFAULT_STATE.churnRate))),
    cac: Math.max(0, num(r.cac, DEFAULT_STATE.cac)),
    expansionRevenue: Math.max(0, num(r.expansionRevenue, DEFAULT_STATE.expansionRevenue)),
    acquisitionGrowth: Math.max(0, num(r.acquisitionGrowth, DEFAULT_STATE.acquisitionGrowth)),
    supportCostPerUser: Math.max(0, num(r.supportCostPerUser, DEFAULT_STATE.supportCostPerUser)),
    infrastructureCostPerMonth: Math.max(
      0,
      num(r.infrastructureCostPerMonth, DEFAULT_STATE.infrastructureCostPerMonth)
    ),
    socialAdsPerMonth: Math.max(0, num(r.socialAdsPerMonth, DEFAULT_STATE.socialAdsPerMonth)),
    fixedCostsPerMonth: Math.max(0, num(r.fixedCostsPerMonth, DEFAULT_STATE.fixedCostsPerMonth)),
    startingCash: Math.max(0, num(r.startingCash, DEFAULT_STATE.startingCash)),
    customersPerMonth:
      cpm === null || cpm === undefined ? null : Math.max(1, num(cpm, 50)),
  };
};

export const serializeSettings = (settings: CalculatorState): string =>
  JSON.stringify(
    {
      schema: SCHEMA_ID,
      version: SCHEMA_VERSION,
      savedAt: new Date().toISOString(),
      settings,
    } satisfies SettingsFile,
    null,
    2
  );

export const parseSettings = (text: string): CalculatorState => {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error("That file isn't valid JSON.");
  }

  const obj = (parsed ?? {}) as Record<string, unknown>;
  // Accept both the wrapped file format and a bare settings object.
  const payload = obj.settings && typeof obj.settings === 'object' ? obj.settings : obj;

  if (obj.schema && obj.schema !== SCHEMA_ID) {
    throw new Error('That JSON is from a different tool.');
  }
  if (typeof payload !== 'object' || payload === null || Array.isArray(payload)) {
    throw new Error("Couldn't find any settings in that file.");
  }

  return sanitizeState(payload);
};
