import { ChevronLeft, ChevronRight } from 'lucide-react';

export default function Pagination({ currentPage, totalPages, onPageChange }) {
  if (totalPages <= 1) return null;

  const pages = [];
  const maxVisible = 5;
  let start = Math.max(1, currentPage - Math.floor(maxVisible / 2));
  let end = Math.min(totalPages, start + maxVisible - 1);

  if (end - start + 1 < maxVisible) {
    start = Math.max(1, end - maxVisible + 1);
  }

  for (let i = start; i <= end; i++) {
    pages.push(i);
  }

  return (
    <div className="flex items-center justify-between pt-4 border-t border-slate-200">
      <p className="text-sm text-slate-500">
        Page {currentPage} of {totalPages}
      </p>
      <div className="flex items-center gap-1">
        <button
          onClick={() => onPageChange(currentPage - 1)}
          disabled={currentPage === 1}
          className="btn-ghost btn-sm"
        >
          <ChevronLeft size={14} />
        </button>
        {start > 1 && (
          <>
            <button onClick={() => onPageChange(1)} className="btn-ghost btn-sm">1</button>
            {start > 2 && <span className="text-slate-500 px-1">…</span>}
          </>
        )}
        {pages.map((p) => (
          <button
            key={p}
            onClick={() => onPageChange(p)}
            className={`btn-sm min-w-[32px] ${
              p === currentPage
                ? 'bg-brand-600 text-white'
                : 'btn-ghost'
            }`}
          >
            {p}
          </button>
        ))}
        {end < totalPages && (
          <>
            {end < totalPages - 1 && <span className="text-slate-500 px-1">…</span>}
            <button onClick={() => onPageChange(totalPages)} className="btn-ghost btn-sm">{totalPages}</button>
          </>
        )}
        <button
          onClick={() => onPageChange(currentPage + 1)}
          disabled={currentPage === totalPages}
          className="btn-ghost btn-sm"
        >
          <ChevronRight size={14} />
        </button>
      </div>
    </div>
  );
}

