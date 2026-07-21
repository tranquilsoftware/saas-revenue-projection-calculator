import { useState, useMemo, useRef } from 'react';
import {
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  Area,
  AreaChart,
  ReferenceLine,
  // Cell,
} from 'recharts';
import { ChevronDown, Download, Upload, RotateCcw } from 'lucide-react';
import {
  // DEFAULTS,
  THRESHOLDS,
  CHURN_OPTIONS,
  DEFAULT_STATE,
  calculateProjections,
  calculateBusinessMetrics,
  serializeSettings,
  parseSettings,
  type Plan,
  type CalculatorState,
  type MonthData,
  type BusinessMetrics,
} from './calculator';

// Design tokens — mirrors index.css. Recharts needs literal colors, so they live here too.
const TOKENS = {
  ink: '#10161F',
  panel: '#1A2332',
  paper: '#EEE8DA',
  brass: '#C99A3D',
  teal: '#4F9D93',
  slate: '#7C8798',
  danger: '#C1554A',
};

// Formatting helpers
const fmtMoney = (n: number, decimals = 0) => {
  const safe = Number.isFinite(n) ? n : 0;
  return safe.toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
};

const fmtAxis = (value: number) => {
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (abs >= 1000000) return `${sign}$${(abs / 1000000).toFixed(1)}M`;
  if (abs >= 1000) return `${sign}$${(abs / 1000).toFixed(0)}K`;
  return `${sign}$${abs}`;
};

const fmtCompact = (n: number) => {
  if (!Number.isFinite(n)) return '∞';
  if (Math.abs(n) >= 1000000) return `$${(n / 1000000).toFixed(2)}M`;
  if (Math.abs(n) >= 1000) return `$${(n / 1000).toFixed(0)}k`;
  return fmtMoney(n);
};

const monthLabel = (m: number) => (m > 0 ? `month ${m}` : 'not in 60mo');

// Header
const Header: React.FC = () => (
  <header className="sticky top-0 z-50 border-b border-border bg-ink/80 backdrop-blur-sm">
    <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-4">
      <div className="flex items-center gap-2">
        <div className="flex h-8 w-8 items-center justify-center">
          <img
            src="https://i.imgur.com/CdnTZ20.png"
            alt="Tranquil Software Logo"
            className="h-6 w-6"
          />
        </div>
        <a
          href="https://www.tranquilsoftware.com.au"
          target="_blank"
          rel="noopener noreferrer"
          className="text-teal transition-colors hover:text-brass"
        >
          Tranquil Software
        </a>
      </div>
    </div>
  </header>
);

// Footer
const Footer: React.FC = () => (
  <footer className="border-t border-border bg-panel py-8">
    <div className="mx-auto max-w-7xl px-6">
      <p className="text-sm text-slate">
        © {new Date().getFullYear()}{' '}
        <a
          href="https://www.tranquilsoftware.com.au"
          target="_blank"
          rel="noopener noreferrer"
          className="text-teal transition-colors hover:text-brass"
        >
          Tranquil Software
        </a>
        . All rights reserved.
      </p>
    </div>
  </footer>
);

// Primitives
const Panel: React.FC<{
  children: React.ReactNode;
  className?: string;
  accent?: boolean;
}> = ({ children, className = '', accent = false }) => (
  <div
    className={`rounded-xl bg-panel p-6 ${
      accent ? 'border border-brass/30' : 'border border-white/5'
    } ${className}`}
  >
    {children}
  </div>
);

const SectionTitle: React.FC<{ children: React.ReactNode; className?: string }> = ({
  children,
  className = '',
}) => <h3 className={`font-display text-lg font-semibold text-paper ${className}`}>{children}</h3>;

const Chip: React.FC<{ children: React.ReactNode; color?: string }> = ({
  children,
  color = TOKENS.slate,
}) => (
  <span
    className="whitespace-nowrap rounded-full px-2.5 py-1.5 font-mono text-xs"
    style={{ background: `${color}1A`, color, border: `1px solid ${color}44` }}
  >
    {children}
  </span>
);

const SliderField: React.FC<{
  label: string;
  value: number;
  onChange: (value: number) => void;
  min: number;
  max: number;
  step?: number;
  prefix?: string;
  suffix?: string;
  hint?: string;
  disabled?: boolean;
}> = ({
  label,
  value,
  onChange,
  min,
  max,
  step = 1,
  prefix = '',
  suffix = '',
  hint,
  disabled = false,
}) => (
  <div className="mb-5">
    <div className="mb-2 flex items-baseline justify-between gap-3">
      <label className="eyebrow text-slate">{label}</label>
      <span className="font-mono-num text-base font-semibold text-brass">
        {prefix}
        {value.toLocaleString()}
        {suffix}
      </span>
    </div>
    <input
      type="range"
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      min={min}
      max={max}
      step={step}
      disabled={disabled}
      className={`w-full rounded-lg ${disabled ? 'cursor-not-allowed opacity-40' : 'cursor-pointer'}`}
    />
    <div className="mt-1 flex justify-between font-mono text-[11px] text-slate">
      <span>
        {prefix}
        {min.toLocaleString()}
        {suffix}
      </span>
      <span>
        {prefix}
        {max.toLocaleString()}
        {suffix}
      </span>
    </div>
    {hint && <p className="mt-2 text-xs text-slate">{hint}</p>}
  </div>
);

const CustomersPerMonthControl: React.FC<{
  customersPerMonth: number | null;
  targetIncome: number;
  arpu: number;
  onChange: (value: number | null) => void;
}> = ({ customersPerMonth, targetIncome, arpu, onChange }) => {
  const enabled = customersPerMonth !== null;
  const auto = arpu > 0 ? Math.ceil(targetIncome / arpu) : 0;

  return (
    <div className="mb-5">
      <div className="mb-2 flex items-center justify-between gap-3">
        <label className="eyebrow text-slate">New customers / month</label>
        <button
          onClick={() => onChange(enabled ? null : auto || 50)}
          className={`rounded-lg border px-2.5 py-1 font-mono text-[11px] transition-colors ${
            enabled
              ? 'border-border text-slate hover:border-brass/50 hover:text-brass'
              : 'border-brass/40 bg-brass/10 text-brass'
          }`}
        >
          {enabled ? 'Back to auto' : 'Override'}
        </button>
      </div>

      {!enabled ? (
        <div className="rounded-lg border border-border bg-ink/60 p-3 text-sm text-slate">
          Auto: <span className="font-mono-num text-paper">{auto.toLocaleString()}</span>{' '}
          customers/month to reach{' '}
          <span className="font-mono-num text-paper">{fmtMoney(targetIncome)}</span>/mo
        </div>
      ) : (
        <>
          <div className="mb-2 flex justify-end">
            <span className="font-mono-num text-base font-semibold text-brass">
              {customersPerMonth?.toLocaleString() ?? 1}/mo
            </span>
          </div>
          <input
            type="range"
            value={customersPerMonth ?? 1}
            onChange={(e) => onChange(Number(e.target.value))}
            min={1}
            max={500}
            step={1}
            className="w-full cursor-pointer rounded-lg"
          />
          <div className="mt-1 flex justify-between font-mono text-[11px] text-slate">
            <span>1</span>
            <span>500</span>
          </div>
        </>
      )}
    </div>
  );
};

const ChurnSelector: React.FC<{
  value: number;
  onChange: (value: number) => void;
}> = ({ value, onChange }) => (
  <div className="mb-5">
    <label className="eyebrow mb-2 block text-slate">Business maturity</label>
    <div className="grid grid-cols-3 gap-2">
      {CHURN_OPTIONS.map((option) => {
        const active = value === option.rate;
        return (
          <button
            key={option.rate}
            onClick={() => onChange(option.rate)}
            className={`rounded-lg border p-3 text-left transition-all ${
              active ? 'border-brass bg-brass/10' : 'border-border bg-ink/40 hover:border-brass/40'
            }`}
          >
            <div className={`text-sm font-semibold ${active ? 'text-brass' : 'text-paper'}`}>
              {option.label}
            </div>
            <div className="mt-0.5 font-mono text-[11px] text-slate">{option.description}</div>
          </button>
        );
      })}
    </div>
  </div>
);

const PlanEditor: React.FC<{
  plans: Plan[];
  onUpdate: (plans: Plan[]) => void;
}> = ({ plans, onUpdate }) => {
  const addPlan = () =>
    onUpdate([...plans, { id: Date.now().toString(), name: '', price: 0, probability: 0 }]);

  const updatePlan = (id: string, field: keyof Plan, value: string | number) =>
    onUpdate(plans.map((p) => (p.id === id ? { ...p, [field]: value } : p)));

  const removePlan = (id: string) => onUpdate(plans.filter((p) => p.id !== id));

  const totalProb = plans.reduce((sum, p) => sum + p.probability, 0);
  const inputClass =
    'w-full rounded-lg border border-border bg-ink px-3 py-2 font-mono-num text-sm text-paper outline-none transition-colors focus:border-brass';

  return (
    <div className="mb-5">
      <div className="mb-3 flex items-center justify-between gap-3">
        <label className="eyebrow text-slate">Revenue plans (optional)</label>
        {totalProb > 0 && (
          <span
            className="font-mono text-xs"
            style={{ color: Math.abs(totalProb - 100) < 0.01 ? TOKENS.teal : TOKENS.brass }}
          >
            Total: {totalProb.toFixed(0)}%
          </span>
        )}
      </div>

      {plans.length > 0 && (
        <div className="mb-2 grid grid-cols-12 gap-2 px-1 font-mono text-[11px] uppercase tracking-wider text-slate">
          <div className="col-span-4">Name</div>
          <div className="col-span-3">Price</div>
          <div className="col-span-3">Share</div>
          <div className="col-span-2" />
        </div>
      )}

      <div className="space-y-2">
        {plans.map((plan) => (
          <div
            key={plan.id}
            className="grid grid-cols-12 gap-2 rounded-lg border border-border bg-ink/40 p-2"
          >
            <input
              type="text"
              value={plan.name}
              onChange={(e) => updatePlan(plan.id, 'name', e.target.value)}
              placeholder="Starter"
              className={`col-span-4 ${inputClass}`}
            />
            <div className="relative col-span-3">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 font-mono text-sm text-slate">
                $
              </span>
              <input
                type="number"
                value={plan.price || ''}
                onChange={(e) => updatePlan(plan.id, 'price', Number(e.target.value))}
                placeholder="49"
                min="0"
                className={`${inputClass} pl-7`}
              />
            </div>
            <div className="relative col-span-3">
              <input
                type="number"
                value={plan.probability || ''}
                onChange={(e) => updatePlan(plan.id, 'probability', Number(e.target.value))}
                placeholder="33"
                min="0"
                max="100"
                className={`${inputClass} pr-7`}
              />
              <span className="absolute right-3 top-1/2 -translate-y-1/2 font-mono text-sm text-slate">
                %
              </span>
            </div>
            <button
              onClick={() => removePlan(plan.id)}
              className="col-span-2 rounded-lg border border-border px-2 py-2 font-mono text-xs text-slate transition-colors hover:border-red-500/50 hover:text-red-400"
            >
              Remove
            </button>
          </div>
        ))}
      </div>

      <button
        onClick={addPlan}
        className="mt-3 w-full rounded-lg border border-border bg-ink/40 px-4 py-2 font-mono text-xs text-slate transition-colors hover:border-brass/50 hover:text-brass"
      >
        + Add plan
      </button>
    </div>
  );
};

const Disclosure: React.FC<{
  title: string;
  hint?: string;
  defaultOpen?: boolean;
  children: React.ReactNode;
}> = ({ title, hint, defaultOpen = false, children }) => {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <div className="mt-2 border-t border-border pt-5">
      <button
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="flex w-full items-center justify-between rounded-lg px-1 py-1 text-left transition-colors hover:text-brass"
      >
        <span className="flex items-baseline gap-3">
          <span className="eyebrow text-slate">{title}</span>
          {hint && <span className="font-mono text-[11px] text-slate/70">{hint}</span>}
        </span>
        <ChevronDown
          size={18}
          className={`shrink-0 text-slate transition-transform duration-200 ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open && (
        <div className="mt-5 grid grid-cols-1 gap-x-8 md:grid-cols-2 lg:grid-cols-3">{children}</div>
      )}
    </div>
  );
};

const StatCard: React.FC<{
  label: string;
  value: string | number;
  sub?: string;
  highlight?: boolean;
  valueColor?: string;
}> = ({ label, value, sub, highlight = false, valueColor }) => (
  <div
    className={`rounded-xl bg-panel p-4 ${
      highlight ? 'border border-brass/40' : 'border border-white/5'
    }`}
  >
    <div className="eyebrow mb-1.5 text-[11px] text-slate">{label}</div>
    <div
      className="font-mono-num text-xl font-semibold"
      style={{ color: valueColor ?? (highlight ? TOKENS.brass : TOKENS.paper) }}
    >
      {value}
    </div>
    {sub && <div className="mt-1 text-xs text-slate">{sub}</div>}
  </div>
);

const chartTooltipStyle = {
  background: TOKENS.ink,
  border: `1px solid ${TOKENS.slate}55`,
  borderRadius: '0.5rem',
  fontFamily: "'IBM Plex Mono', monospace",
  fontSize: 12,
  color: TOKENS.paper,
};

// Settings toolbar — save to / load from JSON, and reset.
const SettingsToolbar: React.FC<{
  onSave: () => void;
  onLoadFile: (file: File) => void;
  onReset: () => void;
  status: { kind: 'ok' | 'err'; text: string } | null;
}> = ({ onSave, onLoadFile, onReset, status }) => {
  const inputRef = useRef<HTMLInputElement>(null);

  const btn =
    'flex items-center gap-1.5 rounded-lg border border-border bg-ink/40 px-3 py-1.5 font-mono text-[11px] text-slate transition-colors hover:border-brass/50 hover:text-brass';

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button onClick={onSave} className={btn}>
        <Download size={13} /> Save JSON
      </button>
      <button onClick={() => inputRef.current?.click()} className={btn}>
        <Upload size={13} /> Load JSON
      </button>
      <button onClick={onReset} className={btn}>
        <RotateCcw size={13} /> Reset
      </button>
      <input
        ref={inputRef}
        type="file"
        accept="application/json,.json"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onLoadFile(file);
          e.target.value = '';
        }}
      />
      {status && (
        <span
          className="font-mono text-[11px]"
          style={{ color: status.kind === 'ok' ? TOKENS.teal : TOKENS.danger }}
        >
          {status.text}
        </span>
      )}
    </div>
  );
};

const good = (ok: boolean) => (ok ? TOKENS.teal : TOKENS.brass);

const BigPictureCard: React.FC<{
  metrics: BusinessMetrics;
  finalMonth?: MonthData;
}> = ({ metrics, finalMonth }) => {
  if (!finalMonth) {
    return (
      <Panel accent>
        <SectionTitle>Loading data…</SectionTitle>
      </Panel>
    );
  }

  const items: { label: string; value: string; sub: string; color?: string }[] = [
    { label: 'Customer lifetime value', value: fmtMoney(metrics.clv), sub: 'Gross-profit LTV' },
    { label: 'Annual recurring revenue', value: fmtCompact(metrics.arr), sub: 'MRR × 12' },
    {
      label: 'Valuation range',
      value: `${fmtCompact(metrics.valuationLow)}–${fmtCompact(metrics.valuationHigh)}`,
      sub: `≈ ${fmtCompact(metrics.valuation)} at 7× ARR`,
    },
    {
      label: 'LTV:CAC ratio',
      value: `${metrics.ltvCacRatio}:1`,
      sub: metrics.ltvCacRatio >= THRESHOLDS.LTV_CAC_HEALTHY ? 'Healthy' : 'Improve efficiency',
      color: good(metrics.ltvCacRatio >= THRESHOLDS.LTV_CAC_HEALTHY),
    },
    {
      label: 'CAC payback',
      value: `${metrics.paybackPeriod} mo`,
      sub: `blended CAC ${fmtMoney(metrics.blendedCac)}`,
      color: good(metrics.paybackPeriod <= THRESHOLDS.PAYBACK_GOOD),
    },
    {
      label: 'Gross margin',
      value: `${metrics.grossMargin}%`,
      sub: 'Measured from your costs',
      color: good(metrics.grossMargin >= THRESHOLDS.GROSS_MARGIN_HEALTHY),
    },
    {
      label: 'Runway',
      value: Number.isFinite(metrics.runwayMonths) ? `${metrics.runwayMonths} mo` : 'Cash-positive',
      sub: Number.isFinite(metrics.runwayMonths) ? 'Until cash hits zero' : 'Never goes negative',
      color: good(!Number.isFinite(metrics.runwayMonths) || metrics.runwayMonths >= THRESHOLDS.RUNWAY_HEALTHY),
    },
    {
      label: 'Cash trough',
      value: fmtCompact(metrics.cashTrough),
      sub: metrics.cashTroughMonth > 0 ? `Lowest at month ${metrics.cashTroughMonth}` : 'Never dips',
      color: good(metrics.cashTrough >= 0),
    },
    {
      label: 'Quick ratio',
      value: Number.isFinite(metrics.quickRatio) ? `${metrics.quickRatio}` : '∞',
      sub: metrics.quickRatio >= THRESHOLDS.QUICK_RATIO_STRONG ? 'Strong growth quality' : 'Growth vs churn',
      color: good(metrics.quickRatio >= THRESHOLDS.QUICK_RATIO_OK),
    },
    {
      label: 'Burn multiple',
      value: metrics.burnMultiple > 0 ? `${metrics.burnMultiple}×` : '—',
      sub: metrics.burnMultiple === 0 ? 'No burn' : 'Burn ÷ net new ARR',
      color: good(metrics.burnMultiple <= 1.5),
    },
    {
      label: 'Break-even customers',
      value: Number.isFinite(metrics.breakEvenCustomers)
        ? metrics.breakEvenCustomers.toLocaleString()
        : '∞',
      sub: 'To cover fixed + ad + infra',
    },
    {
      label: 'Net revenue retention',
      value: `${metrics.nrr}%`,
      sub: metrics.nrr >= THRESHOLDS.NRR_HEALTHY ? 'Growing accounts' : 'Monitor expansion',
      color: good(metrics.nrr >= THRESHOLDS.NRR_HEALTHY),
    },
  ];

  return (
    <Panel accent className="p-8">
      <div className="mb-6 flex flex-wrap items-baseline justify-between gap-3">
        <SectionTitle className="text-xl">Business metrics dashboard</SectionTitle>
        <span className="font-mono text-[11px] text-slate">
          $1M ARR {monthLabel(metrics.millionArrMonth)} · $10M ARR{' '}
          {monthLabel(metrics.tenMillionArrMonth)}
        </span>
      </div>
      <div className="grid grid-cols-2 gap-6 md:grid-cols-3 lg:grid-cols-4">
        {items.map((item) => (
          <div key={item.label}>
            <div className="eyebrow mb-1.5 text-[11px] text-slate">{item.label}</div>
            <div
              className="font-mono-num text-2xl font-semibold"
              style={{ color: item.color ?? TOKENS.brass }}
            >
              {item.value}
            </div>
            <div className="mt-1 text-xs text-slate">{item.sub}</div>
          </div>
        ))}
      </div>
    </Panel>
  );
};

const InsightsCard: React.FC<{
  metrics: BusinessMetrics;
  finalMonth: MonthData | undefined;
  projections: MonthData[];
}> = ({ metrics, finalMonth, projections }) => {
  const insights: { type: 'success' | 'warning' | 'danger' | 'info'; text: string }[] = [];

  if (metrics.ltvCacRatio >= THRESHOLDS.LTV_CAC_EXCELLENT) {
    insights.push({
      type: 'success',
      text: `Outstanding LTV:CAC ratio of ${metrics.ltvCacRatio}:1 indicates highly efficient customer acquisition. Consider increasing marketing spend to accelerate growth.`,
    });
  } else if (metrics.ltvCacRatio >= THRESHOLDS.LTV_CAC_HEALTHY) {
    insights.push({
      type: 'success',
      text: `Healthy LTV:CAC ratio of ${metrics.ltvCacRatio}:1 shows sustainable unit economics on a gross-profit basis.`,
    });
  } else if (metrics.ltvCacRatio >= 1) {
    insights.push({
      type: 'warning',
      text: `LTV:CAC ratio of ${metrics.ltvCacRatio}:1 is below the ideal 3:1 threshold. Reduce churn, CAC, or ad spend — your blended CAC is ${fmtMoney(metrics.blendedCac)}.`,
    });
  } else {
    insights.push({
      type: 'danger',
      text: `Critical: LTV:CAC ratio of ${metrics.ltvCacRatio}:1 means you're losing money on each customer. Blended CAC of ${fmtMoney(metrics.blendedCac)} exceeds lifetime gross profit.`,
    });
  }

  if (Number.isFinite(metrics.runwayMonths)) {
    insights.push({
      type: metrics.runwayMonths >= THRESHOLDS.RUNWAY_HEALTHY ? 'info' : 'danger',
      text: `Cash runs out at month ${metrics.runwayMonths}. Cash bottoms out at ${fmtMoney(
        metrics.cashTrough
      )} in month ${metrics.cashTroughMonth}. Raise more, cut burn, or push break-even earlier than month ${
        metrics.breakEvenMonth > 0 ? metrics.breakEvenMonth : 60
      }.`,
    });
  } else {
    insights.push({
      type: 'success',
      text: `Never runs out of cash — the balance bottoms at ${fmtMoney(metrics.cashTrough)}${
        metrics.cashTroughMonth > 0 ? ` in month ${metrics.cashTroughMonth}` : ''
      } and climbs from there.`,
    });
  }

  if (metrics.breakEvenMonth > 0 && metrics.breakEvenMonth <= THRESHOLDS.BREAKEVEN_GOOD) {
    insights.push({
      type: 'success',
      text: `MRR covers total operating costs at month ${metrics.breakEvenMonth} — a clear path to profitability inside two years.`,
    });
  } else if (metrics.breakEvenMonth > THRESHOLDS.BREAKEVEN_GOOD) {
    insights.push({
      type: 'info',
      text: `Operating break-even at month ${metrics.breakEvenMonth}. You need ${metrics.breakEvenCustomers.toLocaleString()} active customers to cover fixed, ad, and infra costs.`,
    });
  } else {
    insights.push({
      type: 'warning',
      text: `MRR never covers operating costs within 60 months. You'd need ${
        Number.isFinite(metrics.breakEvenCustomers) ? metrics.breakEvenCustomers.toLocaleString() : '∞'
      } active customers just to cover fixed, ad, and infra costs.`,
    });
  }

  if (metrics.grossMargin < THRESHOLDS.GROSS_MARGIN_HEALTHY) {
    insights.push({
      type: 'warning',
      text: `Gross margin of ${metrics.grossMargin}% is below the 70% SaaS benchmark. Support and infrastructure costs are eating the model — most valuation multiples assume 70%+.`,
    });
  }

  if (metrics.ruleOf40 >= THRESHOLDS.RULE_OF_40) {
    insights.push({
      type: 'success',
      text: `Rule of 40 score of ${metrics.ruleOf40}% signals a strong balance of growth and margin — attractive to investors.`,
    });
  } else {
    insights.push({
      type: 'info',
      text: `Rule of 40 score of ${metrics.ruleOf40}% is under the 40% bar. Push growth rate or profit margin to close the gap.`,
    });
  }

  if (Number.isFinite(metrics.quickRatio) && metrics.quickRatio < THRESHOLDS.QUICK_RATIO_OK) {
    insights.push({
      type: 'warning',
      text: `Quick ratio of ${metrics.quickRatio} means churn is nearly cancelling new + expansion MRR. Above 4 is considered strong.`,
    });
  }

  if (metrics.hasEquilibrium) {
    insights.push({
      type: 'info',
      text: `With flat acquisition of ${metrics.acquisitionPerMonth.toLocaleString()} customers/month against ${(
        100 - metrics.grr
      ).toFixed(0)}% monthly churn, the base settles at ~${metrics.equilibriumCustomers.toLocaleString()} active customers and MRR plateaus near ${fmtMoney(
        metrics.equilibriumMrr
      )}. Add an acquisition growth rate to break past it.`,
    });
  }

  if (finalMonth && finalMonth.customers > 0) {
    const totalChurned = projections.reduce((sum, m) => sum + m.churnedCustomers, 0);
    const churnImpact = ((totalChurned / finalMonth.customers) * 100).toFixed(1);
    insights.push({
      type: 'info',
      text: `Total churn over 60 months: ${totalChurned.toLocaleString()} customers (${churnImpact}% of all acquired). Cutting churn 1% could add ~$${(
        (finalMonth.mrr * 0.01 * 60) /
        1000
      ).toFixed(0)}k in revenue.`,
    });
  }

  const accent = {
    success: TOKENS.teal,
    warning: TOKENS.brass,
    danger: TOKENS.danger,
    info: TOKENS.slate,
  };

  return (
    <Panel className="p-8">
      <SectionTitle className="mb-6 text-xl">Insights</SectionTitle>
      <div className="space-y-3">
        {insights.map((insight, index) => (
          <div
            key={index}
            className="rounded-lg p-4"
            style={{
              borderLeft: `3px solid ${accent[insight.type]}`,
              background: `${accent[insight.type]}12`,
            }}
          >
            <p className="text-sm leading-relaxed text-paper/90">{insight.text}</p>
          </div>
        ))}
      </div>

      {finalMonth && (
        <div className="mt-6 rounded-lg border border-border bg-ink/40 p-6">
          <SectionTitle className="mb-4 text-base">Growth summary</SectionTitle>
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            <div>
              <div className="font-mono-num text-lg text-paper">
                {finalMonth.customers.toLocaleString()}
              </div>
              <div className="text-xs text-slate">Total customers</div>
            </div>
            <div>
              <div className="font-mono-num text-lg text-paper">{fmtMoney(finalMonth.profit)}</div>
              <div className="text-xs text-slate">Cumulative profit</div>
            </div>
            <div>
              <div className="font-mono-num text-lg text-paper">{fmtMoney(finalMonth.cash)}</div>
              <div className="text-xs text-slate">Cash at month 60</div>
            </div>
            <div>
              <div className="font-mono-num text-lg text-paper">
                {fmtMoney(finalMonth.operatingCosts)}
              </div>
              <div className="text-xs text-slate">Operating costs /mo</div>
            </div>
          </div>
        </div>
      )}
    </Panel>
  );
};

// Main
const SaaSCalculator: React.FC = () => {
  const [state, setState] = useState<CalculatorState>(DEFAULT_STATE);
  const [status, setStatus] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const patch = (next: Partial<CalculatorState>) => setState((s) => ({ ...s, ...next }));

  const flash = (kind: 'ok' | 'err', text: string) => {
    setStatus({ kind, text });
    window.setTimeout(() => setStatus(null), 4000);
  };

  const handleSave = () => {
    const blob = new Blob([serializeSettings(state)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `saas-projection-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    flash('ok', 'Saved');
  };

  const handleLoadFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        setState(parseSettings(String(reader.result)));
        flash('ok', `Loaded ${file.name}`);
      } catch (err) {
        flash('err', err instanceof Error ? err.message : 'Could not load file');
      }
    };
    reader.onerror = () => flash('err', 'Could not read file');
    reader.readAsText(file);
  };

  const handleReset = () => {
    setState(DEFAULT_STATE);
    flash('ok', 'Reset to defaults');
  };

  const projections = useMemo(() => calculateProjections(state), [state]);
  const metrics = useMemo(() => calculateBusinessMetrics(projections, state), [projections, state]);

  const finalMonth = projections[projections.length - 1];
  const monthsToTarget = projections.findIndex((d) => d.mrr >= state.targetIncome) + 1;
  const arpu = metrics.effectiveArpu;

  // Waterfall shows a readable slice, not all 60 months crammed together.
  const waterfall = useMemo(
    () => projections.filter((d) => d.month % 6 === 0 || d.month === 1),
    [projections]
  );

  return (
    <div className="min-h-screen bg-ink text-paper">
      <Header />

      <main className="mx-auto max-w-[1240px] px-5 py-10 md:px-8">
        {/* Hero */}
        <div className="mb-8">
          <div className="eyebrow mb-2.5 text-teal">SaaS revenue math</div>
          <h1 className="m-0 font-display text-[clamp(26px,4vw,40px)] font-semibold">
            <span className="text-brass">{fmtMoney(finalMonth?.mrr ?? 0)}</span> MRR by month 60
          </h1>
          <p className="mt-2.5 max-w-2xl text-[15px] text-slate">
            At {fmtMoney(arpu)}/mo per user and {state.churnRate}% monthly churn, acquiring{' '}
            {metrics.acquisitionPerMonth.toLocaleString()} customers/month
            {state.acquisitionGrowth > 0 ? ` growing ${state.acquisitionGrowth}%/mo` : ''}.
          </p>
        </div>

        {/* Configuration */}
        <Panel accent className="mb-5 p-6 md:p-8">
          <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
            <SectionTitle className="text-xl">Configuration</SectionTitle>
            <SettingsToolbar
              onSave={handleSave}
              onLoadFile={handleLoadFile}
              onReset={handleReset}
              status={status}
            />
          </div>

          {/* Simple controls */}
          <div className="grid grid-cols-1 gap-x-8 md:grid-cols-2 lg:grid-cols-3">
            <SliderField
              label="Target monthly income"
              value={state.targetIncome}
              onChange={(v) => {
                if (state.customersPerMonth !== null) return;
                patch({ targetIncome: v });
              }}
              min={1000}
              max={100000}
              step={1000}
              prefix="$"
              disabled={state.customersPerMonth !== null}
              hint={
                state.customersPerMonth !== null
                  ? 'Locked while customers/month is overridden'
                  : undefined
              }
            />
            <SliderField
              label="Average user payment / month"
              value={state.avgMonthlyRevenue}
              onChange={(v) => patch({ avgMonthlyRevenue: v })}
              min={10}
              max={500}
              step={5}
              prefix="$"
              hint={state.plans.length > 0 ? 'Overridden by revenue plans below' : undefined}
            />
            <SliderField
              label="Customer acquisition cost"
              value={state.cac}
              onChange={(v) => patch({ cac: v })}
              min={0}
              max={500}
              step={10}
              prefix="$"
            />
            <div className="md:col-span-2 lg:col-span-3">
              <ChurnSelector value={state.churnRate} onChange={(v) => patch({ churnRate: v })} />
            </div>
          </div>

          {/* Advanced — growth & retention */}
          <Disclosure title="Growth & retention" hint="acquisition, expansion, plans">
            <CustomersPerMonthControl
              customersPerMonth={state.customersPerMonth}
              targetIncome={state.targetIncome}
              arpu={arpu}
              onChange={(value) => patch({ customersPerMonth: value })}
            />
            <SliderField
              label="Acquisition growth / month"
              value={state.acquisitionGrowth}
              onChange={(v) => patch({ acquisitionGrowth: v })}
              min={0}
              max={20}
              step={1}
              suffix="%"
              hint="Compounds new signups each month. 0% = flat (plateaus at churn ceiling)."
            />
            <SliderField
              label="Expansion revenue"
              value={state.expansionRevenue}
              onChange={(v) => patch({ expansionRevenue: v })}
              min={0}
              max={30}
              step={1}
              suffix="%"
              hint="Upsell / seat growth as a share of last month's MRR"
            />
            <div className="md:col-span-2 lg:col-span-3">
              <PlanEditor plans={state.plans} onUpdate={(plans) => patch({ plans })} />
            </div>
          </Disclosure>

          {/* Advanced — costs & cash */}
          <Disclosure title="Costs & cash" hint="fixed, ads, infra, runway">
            <SliderField
              label="Fixed costs / month"
              value={state.fixedCostsPerMonth}
              onChange={(v) => patch({ fixedCostsPerMonth: v })}
              min={0}
              max={100000}
              step={1000}
              prefix="$"
              hint="Salaries, rent, tooling — doesn't scale with users"
            />
            <SliderField
              label="Social media ads / month"
              value={state.socialAdsPerMonth}
              onChange={(v) => patch({ socialAdsPerMonth: v })}
              min={0}
              max={50000}
              step={500}
              prefix="$"
              hint="Folded into blended CAC"
            />
            <SliderField
              label="Infrastructure / month"
              value={state.infrastructureCostPerMonth}
              onChange={(v) => patch({ infrastructureCostPerMonth: v })}
              min={0}
              max={50000}
              step={250}
              prefix="$"
              hint="Hosting, servers, third-party services — counts against gross margin"
            />
            <SliderField
              label="Support cost / user"
              value={state.supportCostPerUser}
              onChange={(v) => patch({ supportCostPerUser: v })}
              min={0}
              max={50}
              step={1}
              prefix="$"
              hint="Per active user — counts against gross margin"
            />
            <SliderField
              label="Starting cash"
              value={state.startingCash}
              onChange={(v) => patch({ startingCash: v })}
              min={0}
              max={1000000}
              step={10000}
              prefix="$"
              hint="Bank balance at month 0 — drives runway"
            />
          </Disclosure>
        </Panel>

        {/* Headline stats */}
        <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4">
          <StatCard
            label="Month 60 MRR"
            value={fmtMoney(finalMonth?.mrr ?? 0)}
            sub="Monthly recurring revenue"
            highlight
          />
          <StatCard
            label="Runway"
            value={Number.isFinite(metrics.runwayMonths) ? `${metrics.runwayMonths} mo` : '∞'}
            sub={
              Number.isFinite(metrics.runwayMonths)
                ? `Cash trough ${fmtCompact(metrics.cashTrough)}`
                : 'Never cash-negative'
            }
            valueColor={good(
              !Number.isFinite(metrics.runwayMonths) || metrics.runwayMonths >= THRESHOLDS.RUNWAY_HEALTHY
            )}
          />
          <StatCard
            label="Active customers"
            value={(finalMonth?.activeCustomers ?? 0).toLocaleString()}
            sub="At month 60"
          />
          <StatCard
            label="Time to target"
            value={monthsToTarget > 0 ? `${monthsToTarget} mo` : 'N/A'}
            sub="Months to reach target MRR"
          />
        </div>

        {/* Revenue + MRR charts */}
        <div className="mb-5 grid grid-cols-1 gap-5 lg:grid-cols-2">
          <Panel className="p-6">
            <div className="mb-4 flex items-baseline justify-between gap-3">
              <SectionTitle>Revenue projection</SectionTitle>
              <span className="font-mono text-[11px] text-slate">cumulative</span>
            </div>
            <div className="h-[340px]">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={projections} margin={{ top: 8, right: 8, left: 0, bottom: 8 }}>
                  <defs>
                    <linearGradient id="colorRevenue" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={TOKENS.brass} stopOpacity={0.55} />
                      <stop offset="95%" stopColor={TOKENS.brass} stopOpacity={0.05} />
                    </linearGradient>
                    <linearGradient id="colorNetRevenue" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={TOKENS.teal} stopOpacity={0.55} />
                      <stop offset="95%" stopColor={TOKENS.teal} stopOpacity={0.05} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid vertical={false} stroke={`${TOKENS.slate}22`} />
                  <XAxis
                    dataKey="month"
                    tick={{ fill: TOKENS.slate, fontSize: 11 }}
                    axisLine={{ stroke: `${TOKENS.slate}33` }}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fill: TOKENS.slate, fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    width={62}
                    tickFormatter={fmtAxis}
                  />
                  <Tooltip
                    formatter={(value: any, name: any) => [
                      fmtMoney(Number(value)),
                      name === 'revenue' ? 'Gross revenue' : 'Net revenue',
                    ]}
                    labelFormatter={(month) => `Month ${month}`}
                    contentStyle={chartTooltipStyle}
                    cursor={{ stroke: `${TOKENS.slate}55` }}
                  />
                  <Legend wrapperStyle={{ fontSize: 12, color: TOKENS.slate }} />
                  <Area
                    type="monotone"
                    dataKey="revenue"
                    stroke={TOKENS.brass}
                    strokeWidth={2}
                    fill="url(#colorRevenue)"
                    name="Gross revenue"
                    activeDot={{ r: 5, fill: TOKENS.brass }}
                  />
                  <Area
                    type="monotone"
                    dataKey="netRevenue"
                    stroke={TOKENS.teal}
                    strokeWidth={2}
                    fill="url(#colorNetRevenue)"
                    name="Net revenue"
                    activeDot={{ r: 5, fill: TOKENS.teal }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </Panel>

          <Panel className="p-6">
            <div className="mb-4 flex items-baseline justify-between gap-3">
              <SectionTitle>Monthly recurring revenue</SectionTitle>
              <span className="font-mono text-[11px] text-slate">
                {metrics.hasEquilibrium
                  ? `plateaus ~${fmtCompact(metrics.equilibriumMrr)}`
                  : state.acquisitionGrowth > 0
                    ? 'compounding'
                    : 'no churn ceiling'}
              </span>
            </div>
            <div className="h-[340px]">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={projections} margin={{ top: 8, right: 8, left: 0, bottom: 8 }}>
                  <CartesianGrid vertical={false} stroke={`${TOKENS.slate}22`} />
                  <XAxis
                    dataKey="month"
                    tick={{ fill: TOKENS.slate, fontSize: 11 }}
                    axisLine={{ stroke: `${TOKENS.slate}33` }}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fill: TOKENS.slate, fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    width={62}
                    tickFormatter={fmtAxis}
                  />
                  <Tooltip
                    formatter={(value: any) => [fmtMoney(Number(value)), 'MRR']}
                    labelFormatter={(month) => `Month ${month}`}
                    contentStyle={chartTooltipStyle}
                    cursor={{ stroke: `${TOKENS.slate}55` }}
                  />
                  {metrics.hasEquilibrium && (
                    <ReferenceLine
                      y={metrics.equilibriumMrr}
                      stroke={TOKENS.slate}
                      strokeDasharray="4 4"
                      label={{
                        value: 'churn ceiling',
                        position: 'insideTopRight',
                        fill: TOKENS.slate,
                        fontSize: 11,
                      }}
                    />
                  )}
                  <ReferenceLine
                    y={state.targetIncome}
                    stroke={TOKENS.teal}
                    strokeDasharray="4 4"
                    label={{
                      value: `target · ${fmtCompact(state.targetIncome)}`,
                      position: 'insideBottomRight',
                      fill: TOKENS.teal,
                      fontSize: 11,
                    }}
                  />
                  <Line
                    type="monotone"
                    dataKey="mrr"
                    stroke={TOKENS.brass}
                    strokeWidth={2}
                    dot={false}
                    activeDot={{ r: 5, fill: TOKENS.brass }}
                    name="MRR"
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
            {metrics.hasEquilibrium && (
              <p className="mt-3 text-xs leading-relaxed text-slate">
                Adding {metrics.acquisitionPerMonth.toLocaleString()} customers/month while losing{' '}
                {state.churnRate}% of the base each month balances at ~
                {metrics.equilibriumCustomers.toLocaleString()} active customers. The flat tail is
                that equilibrium — add acquisition growth to climb past it.
              </p>
            )}
          </Panel>
        </div>

        {/* Cash + waterfall */}
        <div className="mb-5 grid grid-cols-1 gap-5 lg:grid-cols-2">
          <Panel className="p-6">
            <div className="mb-4 flex items-baseline justify-between gap-3">
              <SectionTitle>Cash balance</SectionTitle>
              <span className="font-mono text-[11px] text-slate">
                {Number.isFinite(metrics.runwayMonths)
                  ? `runs out month ${metrics.runwayMonths}`
                  : 'stays positive'}
              </span>
            </div>
            <div className="h-[300px]">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={projections} margin={{ top: 8, right: 8, left: 0, bottom: 8 }}>
                  <defs>
                    <linearGradient id="colorCash" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={TOKENS.teal} stopOpacity={0.5} />
                      <stop offset="95%" stopColor={TOKENS.teal} stopOpacity={0.03} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid vertical={false} stroke={`${TOKENS.slate}22`} />
                  <XAxis
                    dataKey="month"
                    tick={{ fill: TOKENS.slate, fontSize: 11 }}
                    axisLine={{ stroke: `${TOKENS.slate}33` }}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fill: TOKENS.slate, fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    width={62}
                    tickFormatter={fmtAxis}
                  />
                  <Tooltip
                    formatter={(value: any) => [fmtMoney(Number(value)), 'Cash']}
                    labelFormatter={(month) => `Month ${month}`}
                    contentStyle={chartTooltipStyle}
                    cursor={{ stroke: `${TOKENS.slate}55` }}
                  />
                  <ReferenceLine y={0} stroke={TOKENS.danger} strokeWidth={1} />
                  {metrics.cashTroughMonth > 0 && (
                    <ReferenceLine
                      x={metrics.cashTroughMonth}
                      stroke={TOKENS.brass}
                      strokeDasharray="4 4"
                      label={{
                        value: 'trough',
                        position: 'top',
                        fill: TOKENS.brass,
                        fontSize: 11,
                      }}
                    />
                  )}
                  <Area
                    type="monotone"
                    dataKey="cash"
                    stroke={TOKENS.teal}
                    strokeWidth={2}
                    fill="url(#colorCash)"
                    name="Cash"
                    activeDot={{ r: 5, fill: TOKENS.teal }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </Panel>

          <Panel className="p-6">
            <div className="mb-4 flex items-baseline justify-between gap-3">
              <SectionTitle>MRR movement</SectionTitle>
              <span className="font-mono text-[11px] text-slate">new · expansion · churned</span>
            </div>
            <div className="h-[300px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={waterfall} margin={{ top: 8, right: 8, left: 0, bottom: 8 }} stackOffset="sign">
                  <CartesianGrid vertical={false} stroke={`${TOKENS.slate}22`} />
                  <XAxis
                    dataKey="month"
                    tick={{ fill: TOKENS.slate, fontSize: 11 }}
                    axisLine={{ stroke: `${TOKENS.slate}33` }}
                    tickLine={false}
                    tickFormatter={(m) => `M${m}`}
                  />
                  <YAxis
                    tick={{ fill: TOKENS.slate, fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    width={62}
                    tickFormatter={fmtAxis}
                  />
                  <Tooltip
                    formatter={(value: any, name: any) => [fmtMoney(Number(value)), name]}
                    labelFormatter={(month) => `Month ${month}`}
                    contentStyle={chartTooltipStyle}
                    cursor={{ fill: `${TOKENS.slate}11` }}
                  />
                  <Legend wrapperStyle={{ fontSize: 12, color: TOKENS.slate }} />
                  <ReferenceLine y={0} stroke={`${TOKENS.slate}55`} />
                  <Bar dataKey="newMrr" stackId="mrr" fill={TOKENS.teal} name="New" radius={[2, 2, 0, 0]} />
                  <Bar
                    dataKey="expansionMrr"
                    stackId="mrr"
                    fill={TOKENS.brass}
                    name="Expansion"
                    radius={[2, 2, 0, 0]}
                  />
                  <Bar
                    dataKey="churnedMrr"
                    stackId="mrr"
                    fill={TOKENS.danger}
                    name="Churned"
                    radius={[0, 0, 2, 2]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <p className="mt-3 text-xs leading-relaxed text-slate">
              Net new MRR = new + expansion − churned. As churn scales with the base, the red bar
              grows until it cancels the gains.
            </p>
          </Panel>
        </div>

        {/* Metric groups */}
        <div className="mb-5 grid grid-cols-1 gap-5 md:grid-cols-2">
          <Panel className="p-6">
            <SectionTitle className="mb-4">Business metrics</SectionTitle>
            <div className="grid grid-cols-2 gap-3">
              <StatCard label="Customer LTV" value={fmtMoney(metrics.clv)} sub="Gross-profit lifetime value" />
              <StatCard label="ARR" value={fmtCompact(metrics.arr)} sub="Annual recurring revenue" />
              <StatCard label="Valuation" value={fmtCompact(metrics.valuation)} sub="7× ARR" />
              <StatCard
                label="Payback period"
                value={`${metrics.paybackPeriod} mo`}
                sub="Blended CAC ÷ gross profit"
              />
            </div>
          </Panel>

          <Panel className="p-6">
            <SectionTitle className="mb-4">Growth metrics</SectionTitle>
            <div className="grid grid-cols-2 gap-3">
              <StatCard
                label="LTV:CAC"
                value={`${metrics.ltvCacRatio}:1`}
                sub={metrics.ltvCacRatio >= THRESHOLDS.LTV_CAC_HEALTHY ? 'Healthy' : 'Needs attention'}
                valueColor={good(metrics.ltvCacRatio >= THRESHOLDS.LTV_CAC_HEALTHY)}
              />
              <StatCard
                label="NRR"
                value={`${metrics.nrr}%`}
                sub="Net revenue retention"
                valueColor={good(metrics.nrr >= THRESHOLDS.NRR_HEALTHY)}
              />
              <StatCard
                label="Quick ratio"
                value={Number.isFinite(metrics.quickRatio) ? `${metrics.quickRatio}` : '∞'}
                sub="Growth ÷ churned MRR"
                valueColor={good(metrics.quickRatio >= THRESHOLDS.QUICK_RATIO_OK)}
              />
              <StatCard
                label="Rule of 40"
                value={`${metrics.ruleOf40}%`}
                sub={metrics.ruleOf40 >= THRESHOLDS.RULE_OF_40 ? 'Excellent' : 'Monitor'}
                valueColor={good(metrics.ruleOf40 >= THRESHOLDS.RULE_OF_40)}
              />
            </div>
          </Panel>
        </div>

        {/* LTV explainer */}
        <Panel className="mb-5 p-8">
          <SectionTitle className="mb-4 text-xl">Understanding customer lifetime value</SectionTitle>
          <p className="mb-4 text-sm leading-relaxed text-paper/90">
            <strong className="text-paper">Customer lifetime value (LTV)</strong> is the total gross
            profit you can expect from a single customer over their entire relationship with your
            business.
          </p>
          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-lg border border-border bg-ink/40 p-4">
              <div className="eyebrow mb-2 text-[11px] text-slate">Your current LTV</div>
              <div className="font-mono-num text-3xl font-semibold text-brass">
                {fmtMoney(metrics.clv)}
              </div>
              <p className="mt-2 text-xs text-slate">
                {fmtMoney(arpu)}/mo × {metrics.grossMargin}% margin ÷ {state.churnRate}% churn
              </p>
            </div>
            <div className="rounded-lg border border-border bg-ink/40 p-4">
              <div className="eyebrow mb-2 text-[11px] text-slate">Formula</div>
              <code className="block rounded bg-ink p-2 font-mono text-sm text-teal">
                LTV = (ARPU × margin) ÷ churn
              </code>
              <p className="mt-2 text-xs text-slate">Gross-profit basis, not raw revenue</p>
            </div>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Chip color={good(metrics.ltvCacRatio >= THRESHOLDS.LTV_CAC_HEALTHY)}>
              LTV:CAC {metrics.ltvCacRatio}:1
            </Chip>
            <Chip color={TOKENS.slate}>Target ≥ 3:1</Chip>
            <span className="text-xs text-slate">
              {metrics.ltvCacRatio >= THRESHOLDS.LTV_CAC_HEALTHY
                ? 'Efficient customer acquisition.'
                : 'Reduce CAC or increase LTV through upsells and retention.'}
            </span>
          </div>
        </Panel>

        <div className="mb-5">
          <BigPictureCard metrics={metrics} finalMonth={finalMonth} />
        </div>

        <InsightsCard metrics={metrics} finalMonth={finalMonth} projections={projections} />
      </main>

      <Footer />
    </div>
  );
};

export default SaaSCalculator;
