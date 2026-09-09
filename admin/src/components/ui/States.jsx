import { Loader2 } from 'lucide-react';

export function LoadingSpinner({ size = 'md', className = '' }) {
  const sizes = { sm: 16, md: 24, lg: 32 };
  return (
    <div className={`flex items-center justify-center ${className}`}>
      <Loader2 size={sizes[size]} className="animate-spin text-brand-400" />
    </div>
  );
}

export function PageLoading() {
  return (
    <div className="flex items-center justify-center min-h-[400px]">
      <div className="text-center">
        <Loader2 size={32} className="animate-spin text-brand-400 mx-auto mb-3" />
        <p className="text-sm text-slate-500">Loading...</p>
      </div>
    </div>
  );
}

export function EmptyState({ icon: Icon, title, description, action }) {
  return (
    <div className="flex flex-col items-center justify-center py-16 text-center">
      {Icon && (
        <div className="w-14 h-14 rounded-2xl bg-slate-100 border border-slate-200 flex items-center justify-center mb-4">
          <Icon size={24} className="text-slate-500" />
        </div>
      )}
      <h3 className="text-base font-medium text-slate-600 mb-1">{title}</h3>
      {description && <p className="text-sm text-slate-500 max-w-sm">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorState({ message, onRetry }) {
  return (
    <div className="flex flex-col items-center justify-center py-16 text-center">
      <div className="w-14 h-14 rounded-2xl bg-danger-500/10 border border-danger-500/20 flex items-center justify-center mb-4">
        <span className="text-xl">⚠️</span>
      </div>
      <h3 className="text-base font-medium text-slate-600 mb-1">Something went wrong</h3>
      <p className="text-sm text-slate-500 max-w-sm mb-4">{message}</p>
      {onRetry && (
        <button onClick={onRetry} className="btn-secondary btn-sm">
          Try again
        </button>
      )}
    </div>
  );
}

export function Skeleton({ className = '' }) {
  return (
    <div
      className={`bg-slate-200 rounded animate-shimmer ${className}`}
      style={{
        backgroundImage: 'linear-gradient(to right, transparent 0%, rgba(255,255,255,0.4) 50%, transparent 100%)',
        backgroundSize: '1000px 100%',
      }}
    />
  );
}

export function SkeletonText({ className = '', width = 'w-32', lines = 1 }) {
  return (
    <div className={`space-y-2 ${className}`}>
      {Array.from({ length: lines }).map((_, i) => (
        <Skeleton key={i} className={`h-4 ${i === lines - 1 && lines > 1 ? 'w-2/3' : width}`} />
      ))}
    </div>
  );
}

export function SkeletonAvatar({ size = 'h-10 w-10', className = '' }) {
  return <Skeleton className={`${size} rounded-full ${className}`} />;
}

export function SkeletonKpiCard() {
  return (
    <div className="kpi-card">
      <SkeletonText width="w-24" className="mb-4" />
      <Skeleton className="h-8 w-32 mb-4" />
      <SkeletonText width="w-48" />
    </div>
  );
}

export function SkeletonTableRow({ columns = 4 }) {
  return (
    <tr>
      {Array.from({ length: columns }).map((_, i) => (
        <td key={i} className="px-4 py-3.5">
          <SkeletonText width={i === 0 ? 'w-32' : 'w-24'} />
        </td>
      ))}
    </tr>
  );
}

export function SkeletonTable({ columns = 4, rows = 5 }) {
  return (
    <div className="glass-card overflow-hidden">
      <div className="overflow-x-auto">
        <table className="data-table">
          <thead>
            <tr>
              {Array.from({ length: columns }).map((_, i) => (
                <th key={i}>
                  <Skeleton className="h-3 w-16" />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: rows }).map((_, i) => (
              <SkeletonTableRow key={i} columns={columns} />
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function SkeletonDetailPage() {
  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex justify-between items-start">
        <div>
          <Skeleton className="h-8 w-64 mb-2" />
          <Skeleton className="h-4 w-32" />
        </div>
        <Skeleton className="h-10 w-24 rounded-xl" />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="glass-card p-6 md:col-span-2 space-y-6">
          <Skeleton className="h-6 w-48 mb-4" />
          <div className="grid grid-cols-2 gap-4">
            <SkeletonText width="w-full" lines={2} />
            <SkeletonText width="w-full" lines={2} />
            <SkeletonText width="w-full" lines={2} />
            <SkeletonText width="w-full" lines={2} />
          </div>
        </div>

        <div className="glass-card p-6">
          <Skeleton className="h-6 w-32 mb-6" />
          <div className="space-y-6 relative">
            <div className="absolute left-[11px] top-6 bottom-0 w-[2px] bg-slate-200" />
            {[1, 2, 3].map((i) => (
              <div key={i} className="relative pl-8">
                <Skeleton className="absolute left-0 top-1 w-6 h-6 rounded-full" />
                <SkeletonText lines={2} width="w-full" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

