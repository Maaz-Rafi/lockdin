type Kind = 'page' | 'cards' | 'list' | 'text' | 'chat';

const Bar = ({ className }: { className: string }) => <div className={`shimmer ${className}`} aria-hidden="true" />;
const times = (count: number, make: (index: number) => React.ReactNode) => Array.from({ length: count }, (_, index) => make(index));

/** Grey shapes with a warm light passing over them, roughly in the shape of what is about to appear. */
export function Shimmer({ label = 'Loading…', kind = 'list', rows = 3, className = '' }: { label?: string; kind?: Kind; rows?: number; className?: string }) {
  return (
    <div role="status" className={`shimmer-in w-full ${className}`}>
      <span className="sr-only">{label}</span>
      {kind === 'page' && (
        <div className="space-y-6">
          <div className="space-y-3"><Bar className="h-9 w-3/5 max-w-sm" /><Bar className="h-4 w-4/5 max-w-xl" /></div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{times(3, (i) => <Bar key={i} className={`h-32 ${i ? 'hidden sm:block' : ''}`} />)}</div>
          <div className="space-y-3">{times(4, (i) => <Bar key={i} className="h-16" />)}</div>
        </div>
      )}
      {kind === 'cards' && <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{times(rows, (i) => <Bar key={i} className="h-36" />)}</div>}
      {kind === 'list' && <div className="space-y-3">{times(rows, (i) => <Bar key={i} className="h-16" />)}</div>}
      {kind === 'text' && <div className="space-y-2.5">{times(rows, (i) => <Bar key={i} className={`h-4 ${['w-full', 'w-11/12', 'w-2/3'][i % 3]}`} />)}</div>}
      {kind === 'chat' && (
        <div className="mx-auto max-w-3xl space-y-5">
          <Bar className="h-28 w-11/12" /><Bar className="ml-auto h-12 w-1/2" /><Bar className="h-40 w-11/12" />
        </div>
      )}
    </div>
  );
}
