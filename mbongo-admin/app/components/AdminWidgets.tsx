const colors = {
  purple: '#C9A84C',
  green: '#17c66f',
  orange: '#ff9f43',
  blue: '#1FB7FF',
  pink: '#F0B90B',
  mint: '#2CE6C9',
  red: '#ef4444',
};

type DonutTone = 'purple' | 'green' | 'orange' | 'blue' | 'pink' | 'mint';

export function Donut({ value, tone = 'green' }: { value: number; tone?: DonutTone }) {
  const safeValue = Math.max(0, Math.min(100, Math.round(value)));
  const color = colors[tone];

  return (
    <div
      className="grid h-28 w-28 shrink-0 place-items-center rounded-full"
      style={{ background: `conic-gradient(${color} ${safeValue * 3.6}deg, ${color}33 0deg)` }}
    >
      <div className="grid h-[92px] w-[92px] place-items-center rounded-full bg-card">
        <span className="text-xl font-black" style={{ color }}>
          {safeValue}%
        </span>
      </div>
    </div>
  );
}

export function Pill({
  children,
  tone = 'blue',
}: {
  children: React.ReactNode;
  tone?: 'blue' | 'green' | 'orange' | 'red';
}) {
  const styles = {
    blue: 'border-neutral-300 bg-neutral-100 text-neutral-800 dark:border-neutral-600 dark:bg-neutral-800/60 dark:text-neutral-200',
    green: 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300',
    orange: 'border-orange-200 bg-orange-50 text-orange-700 dark:border-orange-800 dark:bg-orange-950/50 dark:text-orange-300',
    red: 'border-red-200 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-950/50 dark:text-red-300',
  };

  return (
    <span className={`inline-flex rounded-md border px-2.5 py-1 text-[11px] font-extrabold uppercase ${styles[tone]}`}>
      {children}
    </span>
  );
}

export function KpiCard({
  title,
  value,
  primary,
  secondary,
  progress,
  tone = 'green',
}: {
  title: string;
  value: string;
  primary: string;
  secondary: string;
  progress: number;
  tone?: DonutTone;
}) {
  return (
    <article className="flex min-h-40 items-center justify-between gap-5 rounded-xl border border-border bg-card p-5 shadow-sm">
      <div className="min-w-0">
        <p className="text-sm font-extrabold text-primary">{title}</p>
        <p className="mt-3 text-2xl font-semibold tracking-normal text-foreground">{value}</p>
        <div className="mt-5 flex flex-wrap gap-2">
          <Pill tone="blue">{primary}</Pill>
          <Pill tone="orange">{secondary}</Pill>
        </div>
      </div>
      <Donut value={progress} tone={tone} />
    </article>
  );
}

export function ChartCard({ title, button, children }: { title: string; button?: string; children: React.ReactNode }) {
  return (
    <article className="rounded-xl border border-border bg-card p-5 shadow-sm">
      <div className="mb-7 flex items-center justify-between gap-4">
        <h2 className="text-xl font-extrabold text-foreground">{title}</h2>
        {button && (
          <button className="rounded-lg bg-primary px-5 py-2.5 text-sm font-extrabold text-primary-foreground hover:bg-primary/90 transition-colors">
            {button}
          </button>
        )}
      </div>
      {children}
    </article>
  );
}

export function LineGrid({ tall = false }: { tall?: boolean }) {
  const rows = tall ? ['1.0', '7.0', '13.0', '19.0', '25.0', '31.0'] : ['2.0', '1.6', '1.2', '0.8', '0.4', '0.0'];

  return (
    <div className="relative flex h-80 gap-5">
      <div className="flex w-12 flex-col justify-between py-2 text-right text-sm font-semibold text-muted-foreground">
        {rows.map((row) => <span key={row}>{row}</span>)}
      </div>
      <div className="flex-1">
        <div className="flex h-full flex-col justify-between border-b-2 border-border py-3">
          {rows.map((row) => <div key={row} className="h-px bg-border" />)}
        </div>
        <div className="mt-2 flex justify-between text-sm font-bold text-muted-foreground">
          {['Apr 26', '07 Apr', '13 Apr', '19 Apr', '25 Apr'].map((label) => (
            <span key={label}>{label}</span>
          ))}
        </div>
      </div>
    </div>
  );
}

export function Legend({ labels = ['Pending', 'Completed', 'Canceled', 'Hold'] }: { labels?: string[] }) {
  const swatches = ['#5f5685', '#71689a', '#8479b5', '#a292df'];

  return (
    <div className="mt-5 flex flex-wrap justify-center gap-5 text-sm font-semibold text-muted-foreground">
      {labels.map((label, index) => (
        <span key={label} className="inline-flex items-center gap-1">
          <span className="h-4 w-4 rounded" style={{ background: swatches[index] ?? swatches[0] }} />
          {label}
        </span>
      ))}
    </div>
  );
}

export function PieChart({
  values,
  labels = ['Active', 'Banned', 'Unverified', 'All'],
}: {
  values: number[];
  labels?: string[];
}) {
  const total = Math.max(values.reduce((sum, value) => sum + value, 0), 1);
  const palette = [colors.green, colors.red, colors.orange, '#9c8bdc'];
  const gradient = values
    .map((value, index) => {
      const start = values.slice(0, index).reduce((sum, item) => sum + (item / total) * 100, 0);
      const end = start + (value / total) * 100;
      return `${palette[index]} ${start}% ${end}%`;
    })
    .join(', ');

  return (
    <div>
      <div
        className="mx-auto grid h-72 w-72 place-items-center rounded-full shadow-inner"
        style={{ background: `conic-gradient(${gradient})` }}
      >
        <div className="h-[2px] w-full rotate-90 bg-white/80" />
      </div>
      <div className="mt-5 flex flex-wrap justify-center gap-4 text-sm font-semibold text-muted-foreground">
        {labels.map((label, index) => (
          <span key={label} className="inline-flex items-center gap-1">
            <span className="h-4 w-4 rounded-full" style={{ background: palette[index] }} />
            {label}
          </span>
        ))}
      </div>
    </div>
  );
}
