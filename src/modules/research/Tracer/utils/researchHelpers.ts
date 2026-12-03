import { TracerFinanceItem, TracerStatus, TracerTodo } from '@logic/types';

export const RESEARCH_STATUS_OPTIONS: TracerStatus[] = [
  TracerStatus.IN_PROGRESS,
  TracerStatus.COMPLETED,
  TracerStatus.ON_HOLD,
  TracerStatus.CANCELLED,
];

export const RESEARCH_CATEGORY_OPTIONS: string[] = [
  'Thesis',
  'Dissertation',
  'Grant Research',
  'Independent Study',
  'Lab Experiment',
  'Field Study',
  'Literature Synthesis',
  'Collaborative Project',
  'Research',
];

export const FINANCE_CURRENCY_OPTIONS: string[] = [
  'IDR',
  'USD',
  'EUR',
  'GBP',
  'SGD',
  'MYR',
  'JPY',
  'AUD',
];

export const FINANCE_CATEGORY_OPTIONS: string[] = [
  'Grant',
  'Reagent & Lab',
  'Fieldwork',
  'Travel',
  'Proofreading',
  'APC / Publication',
  'Equipment',
  'Software',
  'Other',
];

export const EXTERNAL_PUB_TYPE_OPTIONS: string[] = [
  'Journal',
  'Conference Proceeding',
  'Book',
  'Book Chapter',
  'Preprint',
  'Working Draft',
  'Thesis / Repository',
  'Patent / IP',
];

export const getResearchStatusClass = (status: TracerStatus | string): string => {
  switch (status) {
    case TracerStatus.COMPLETED:
      return 'bg-emerald-50 text-emerald-700 border-emerald-300';
    case TracerStatus.ON_HOLD:
      return 'bg-orange-50 text-orange-800 border-orange-300';
    case TracerStatus.CANCELLED:
      return 'bg-rose-50 text-rose-700 border-rose-300';
    case TracerStatus.IN_PROGRESS:
    default:
      return 'bg-yellow-50 text-yellow-800 border-yellow-300';
  }
};

export const normalizeResearchUrl = (raw: string): string => {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
};

export const isSafeHttpUrl = (raw: string): boolean => {
  const trimmed = (raw || '').trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
};

export const getHostDisplayLabel = (url: string): string => {
  try {
    const parsed = new URL(url);
    return parsed.hostname.replace(/^www\./i, '') || 'External Link';
  } catch {
    return 'External Link';
  }
};

export const formatFileSizeLabel = (bytes: number): string => {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
};

export const stripHtmlTags = (html: string): string => {
  if (!html) return '';
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\s+/g, ' ')
    .trim();
};

export const getLocalDateIso = (date: Date = new Date()): string => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

export const parseDateOnly = (raw: string): Date | null => {
  if (!raw) return null;
  const trimmed = raw.trim();
  const ymd = trimmed.slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(ymd)) {
    const [y, m, d] = ymd.split('-').map(Number);
    return new Date(y, m - 1, d);
  }
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return null;
  return new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
};

export const formatShortDisplayDate = (raw: string): string => {
  const dt = parseDateOnly(raw);
  if (!dt) return raw || '-';
  return dt.toLocaleDateString('en-US', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
};

export const formatDateTimeDisplay = (raw: string): string => {
  if (!raw) return '-';
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return formatShortDisplayDate(raw);
  const datePart = parsed.toLocaleDateString('en-US', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  if (!raw.includes('T') && !raw.includes(':')) return datePart;
  const timePart = parsed.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  return `${datePart} · ${timePart}`;
};

export interface HeatmapDayCell {
  iso: string;
  date: Date;
  weekdayShort: string;
  dayNumber: number;
  monthYearLabel: string;
  isToday: boolean;
  isWeekend: boolean;
}

export const buildHeatmapDays = (
  startIso: string,
  count: number = 14
): HeatmapDayCell[] => {
  const base = parseDateOnly(startIso) || new Date();
  const todayIso = getLocalDateIso(new Date());
  const days: HeatmapDayCell[] = [];

  for (let i = 0; i < count; i += 1) {
    const dt = new Date(base.getFullYear(), base.getMonth(), base.getDate() + i);
    const iso = getLocalDateIso(dt);
    const dayOfWeek = dt.getDay();
    days.push({
      iso,
      date: dt,
      weekdayShort: dt.toLocaleDateString('en-US', { weekday: 'short' }),
      dayNumber: dt.getDate(),
      monthYearLabel: dt.toLocaleDateString('en-US', {
        month: 'short',
        year: 'numeric',
      }),
      isToday: iso === todayIso,
      isWeekend: dayOfWeek === 0 || dayOfWeek === 6,
    });
  }
  return days;
};

export type TodoVisualState = 'done' | 'overdue' | 'critical' | 'active';

export const getTodoVisualState = (todo: TracerTodo): TodoVisualState => {
  if (todo.isDone) return 'done';
  const todayIso = getLocalDateIso(new Date());
  const deadlineIso = (todo.deadline || todo.startDate || '').slice(0, 10);
  if (!deadlineIso) return 'active';
  if (deadlineIso < todayIso) return 'overdue';

  const today = parseDateOnly(todayIso);
  const deadline = parseDateOnly(deadlineIso);
  if (today && deadline) {
    const diffDays = Math.round(
      (deadline.getTime() - today.getTime()) / (1000 * 60 * 60 * 24)
    );
    if (diffDays <= 3) return 'critical';
  }
  return 'active';
};

export const getTodoStateLabel = (todo: TracerTodo): string => {
  const state = getTodoVisualState(todo);
  switch (state) {
    case 'done':
      return 'Done';
    case 'overdue':
      return 'Overdue';
    case 'critical': {
      const today = parseDateOnly(getLocalDateIso(new Date()));
      const deadline = parseDateOnly((todo.deadline || '').slice(0, 10));
      if (today && deadline) {
        const diffDays = Math.round(
          (deadline.getTime() - today.getTime()) / (1000 * 60 * 60 * 24)
        );
        if (diffDays === 0) return 'Due Today';
        return `${diffDays}d Left`;
      }
      return 'Due Soon';
    }
    case 'active':
    default:
      return 'Scheduled';
  }
};

export const formatCurrencyAmount = (amount: number, currency: string = 'IDR'): string => {
  const code = (currency || 'IDR').trim().toUpperCase() || 'IDR';
  const safeVal = Number.isFinite(amount) ? amount : 0;
  const isZero = Math.abs(safeVal) < 1e-9;
  const sign = !isZero && safeVal < 0 ? '-' : '';
  const absVal = isZero ? 0 : Math.abs(safeVal);
  const decimals = code === 'IDR' || code === 'JPY' ? 0 : 2;
  const formattedAbs = new Intl.NumberFormat('de-DE', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(absVal);
  return `${sign}${code} ${formattedAbs}`;
};

export const formatGroupedDecimalInput = (raw: string): string => {
  if (!raw) return '';
  // Dot (.) is strictly reserved as the 3-digit thousand separator;
  // Comma (,) is strictly reserved as the decimal separator.
  const cleaned = raw.replace(/[^0-9.,]/g, '').replace(/\./g, '');
  if (!cleaned) return '';

  const firstCommaIdx = cleaned.indexOf(',');
  let intPart = firstCommaIdx >= 0 ? cleaned.slice(0, firstCommaIdx) : cleaned;
  const fracPart =
    firstCommaIdx >= 0 ? cleaned.slice(firstCommaIdx + 1).replace(/,/g, '') : '';
  const endsWithComma = firstCommaIdx >= 0 && firstCommaIdx === cleaned.length - 1;

  intPart = intPart.replace(/^0+(?=\d)/, '');
  if (!intPart && (firstCommaIdx >= 0 || fracPart)) {
    intPart = '0';
  }

  const groupedInt = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  if (endsWithComma) return `${groupedInt},`;
  if (firstCommaIdx >= 0) return `${groupedInt},${fracPart}`;
  return groupedInt;
};

export const formatNumericForInput = (val?: number | null): string => {
  if (val === null || val === undefined || !Number.isFinite(val) || val <= 0) {
    return '';
  }
  const plain = String(val).replace('.', ',');
  return formatGroupedDecimalInput(plain);
};

export const parseGroupedDecimalInput = (formatted: string): number | null => {
  const clean = (formatted || '').replace(/\./g, '').replace(',', '.').trim();
  if (!clean || clean === '.') return null;
  const num = Number(clean);
  if (!Number.isFinite(num)) return null;
  return num;
};

export interface FinanceLedgerRow extends TracerFinanceItem {
  computedBalance: number;
  normalizedCurrency: string;
}

export interface CurrencySummaryCard {
  currency: string;
  totalCredit: number;
  totalDebit: number;
  netBalance: number;
  transactionCount: number;
}

export const computeMultiCurrencyLedger = (
  items: TracerFinanceItem[]
): {
  ledgerRows: FinanceLedgerRow[];
  currencySummaries: CurrencySummaryCard[];
} => {
  const sorted = [...items].sort((a, b) => {
    const timeA = new Date(a.date || a.createdAt).getTime() || 0;
    const timeB = new Date(b.date || b.createdAt).getTime() || 0;
    if (timeA !== timeB) return timeA - timeB;
    return (a.createdAt || '').localeCompare(b.createdAt || '');
  });

  const runningByCurrency = new Map<string, number>();
  const statsByCurrency = new Map<
    string,
    { totalCredit: number; totalDebit: number; count: number }
  >();

  const ledgerRows: FinanceLedgerRow[] = sorted.map((item) => {
    const curr = (item.currency || 'IDR').trim().toUpperCase() || 'IDR';
    const credit = Number(item.credit || 0);
    const debit = Number(item.debit || 0);
    const prevRunning = runningByCurrency.get(curr) || 0;
    const nextRunning = prevRunning + credit - debit;
    runningByCurrency.set(curr, nextRunning);

    const prevStats = statsByCurrency.get(curr) || {
      totalCredit: 0,
      totalDebit: 0,
      count: 0,
    };
    statsByCurrency.set(curr, {
      totalCredit: prevStats.totalCredit + credit,
      totalDebit: prevStats.totalDebit + debit,
      count: prevStats.count + 1,
    });

    return {
      ...item,
      normalizedCurrency: curr,
      computedBalance: nextRunning,
    };
  });

  const currencySummaries: CurrencySummaryCard[] = Array.from(
    statsByCurrency.entries()
  ).map(([currency, stats]) => ({
    currency,
    totalCredit: stats.totalCredit,
    totalDebit: stats.totalDebit,
    netBalance: stats.totalCredit - stats.totalDebit,
    transactionCount: stats.count,
  }));

  return { ledgerRows, currencySummaries };
};
