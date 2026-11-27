import { ChevronLeft, ChevronRight } from "lucide-react"

export default function Pagination({
  currentPage = 1,
  totalPages = 1,
  onPageChange,
  totalItems = null,
  pageSize = 24,
  onPageSizeChange = null,
}) {
  const safeTotalPages = Math.max(1, totalPages || 1)
  if (totalItems !== null && totalItems <= 0 && safeTotalPages <= 1) {
    return null
  }
  if (totalItems === null && (!totalPages || totalPages < 1)) {
    return null
  }

  const pages = []
  const start = Math.max(1, currentPage - 2)
  const end = Math.min(safeTotalPages, currentPage + 2)

  for (let i = start; i <= end; i++) {
    pages.push(i)
  }

  const startItem = totalItems !== null ? (currentPage - 1) * pageSize + 1 : null
  const endItem = totalItems !== null ? Math.min(currentPage * pageSize, totalItems) : null

  return (
    <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-4 pb-2 border-t border-white/10">
      <div className="flex items-center gap-3 flex-wrap justify-center sm:justify-start text-xs text-muted-foreground">
        {totalItems !== null ? (
          <span>
            Showing <span className="font-semibold text-foreground">{startItem}</span>–
            <span className="font-semibold text-foreground">{endItem}</span> of{" "}
            <span className="font-semibold text-foreground">{totalItems}</span> items
          </span>
        ) : (
          <span>
            Page <span className="font-semibold text-foreground">{currentPage}</span> of{" "}
            <span className="font-semibold text-foreground">{safeTotalPages}</span>
          </span>
        )}

        {onPageSizeChange && (
          <label className="flex items-center gap-1.5">
            <span>Per page:</span>
            <select
              value={pageSize}
              onChange={(e) => onPageSizeChange(Number(e.target.value))}
              className="h-7 rounded-lg bg-white/5 border border-white/10 px-2 text-xs text-foreground outline-none focus:border-primary/40"
            >
              {[12, 24, 50, 100].map((sizeOpt) => (
                <option key={sizeOpt} value={sizeOpt} className="bg-background text-foreground">
                  {sizeOpt}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      <div className="flex items-center gap-1.5 flex-wrap justify-center">
        <button
          type="button"
          disabled={currentPage <= 1}
          onClick={() => onPageChange(currentPage - 1)}
          className="h-9 px-3 rounded-xl glass border border-white/10 text-xs font-medium flex items-center gap-1 hover:bg-white/10 transition disabled:opacity-40 disabled:pointer-events-none"
        >
          <ChevronLeft className="h-3.5 w-3.5" />
          Prev
        </button>

        {start > 1 && (
          <>
            <button
              type="button"
              onClick={() => onPageChange(1)}
              className="h-9 min-w-9 px-2.5 rounded-xl border border-white/10 text-xs font-medium hover:bg-white/10 transition"
            >
              1
            </button>
            {start > 2 && <span className="px-1 text-xs text-muted-foreground">…</span>}
          </>
        )}

        {pages.map((page) => (
          <button
            type="button"
            key={page}
            onClick={() => onPageChange(page)}
            className={`h-9 min-w-9 px-2.5 rounded-xl border text-xs font-semibold transition ${
              currentPage === page
                ? "bg-primary text-primary-foreground border-primary shadow-md shadow-primary/25"
                : "border-white/10 hover:bg-white/10 text-muted-foreground hover:text-foreground"
            }`}
          >
            {page}
          </button>
        ))}

        {end < safeTotalPages && (
          <>
            {end < safeTotalPages - 1 && <span className="px-1 text-xs text-muted-foreground">…</span>}
            <button
              type="button"
              onClick={() => onPageChange(safeTotalPages)}
              className="h-9 min-w-9 px-2.5 rounded-xl border border-white/10 text-xs font-medium hover:bg-white/10 transition"
            >
              {safeTotalPages}
            </button>
          </>
        )}

        <button
          type="button"
          disabled={currentPage >= safeTotalPages}
          onClick={() => onPageChange(currentPage + 1)}
          className="h-9 px-3 rounded-xl glass border border-white/10 text-xs font-medium flex items-center gap-1 hover:bg-white/10 transition disabled:opacity-40 disabled:pointer-events-none"
        >
          Next
          <ChevronRight className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  )
}
