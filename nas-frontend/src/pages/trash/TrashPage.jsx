import { useState, useMemo, useEffect } from "react"
import {
  Trash2,
  RotateCcw,
  AlertTriangle,
  Folder,
  File,
  Search,
  HardDrive,
  Check,
  Loader2,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Card } from "@/components/ui/card"
import Pagination from "@/components/common/Pagination"
import { useFileStore } from "@/store/fileStore"
import { formatBytes } from "@/utils/formatters"

export default function TrashPage() {
  const [search, setSearch] = useState("")
  const [selectedIds, setSelectedIds] = useState([])
  const [actionLoading, setActionLoading] = useState(false)
  const [busyMode, setBusyMode] = useState(null) // 'empty' | 'batch-delete' | 'batch-restore' | null
  const [batchProgress, setBatchProgress] = useState(null) // { current, total } | null
  const [busyItemId, setBusyItemId] = useState(null)

  const trashNodes = useFileStore((state) => state.trashNodes)
  const trashLoading = useFileStore((state) => state.trashLoading)
  const trashPagination = useFileStore((state) => state.trashPagination)
  const fetchTrashNodes = useFileStore((state) => state.fetchTrashNodes)
  const restoreTrashNode = useFileStore((state) => state.restoreTrashNode)
  const deleteTrashNode = useFileStore((state) => state.deleteTrashNode)
  const emptyTrash = useFileStore((state) => state.emptyTrash)
  const batchRestoreTrash = useFileStore((state) => state.batchRestoreTrash)
  const batchDeleteTrash = useFileStore((state) => state.batchDeleteTrash)

  useEffect(() => {
    fetchTrashNodes(1)
  }, [fetchTrashNodes])

  const trashPageSize = trashPagination?.pageSize || 50
  const trashTotalPages =
    trashPagination?.totalPages ||
    Math.max(1, Math.ceil((trashPagination?.count || 0) / trashPageSize))

  const safeTrash = useMemo(() => (Array.isArray(trashNodes) ? trashNodes : []), [trashNodes])

  const filteredTrash = useMemo(() => {
    if (!search.trim()) return safeTrash
    return safeTrash.filter((n) =>
      (n.name || "").toLowerCase().includes(search.trim().toLowerCase())
    )
  }, [safeTrash, search])

  const totalTrashBytes = useMemo(() => {
    return safeTrash.reduce((sum, n) => sum + (n.size || 0), 0)
  }, [safeTrash])

  const handleEmpty = async () => {
    if (!confirm("Permanently delete ALL items in Trash? This cannot be undone.")) return
    setActionLoading(true)
    setBusyMode("empty")
    try {
      await emptyTrash()
      setSelectedIds([])
    } finally {
      setActionLoading(false)
      setBusyMode(null)
    }
  }

  const handleRestore = async (nodeId) => {
    setBusyItemId(nodeId)
    try {
      await restoreTrashNode(nodeId)
      setSelectedIds((prev) => prev.filter((id) => id !== nodeId))
    } finally {
      setBusyItemId(null)
    }
  }

  const handleDeletePermanent = async (nodeId) => {
    if (!confirm("Permanently delete this item? This action is irreversible.")) return
    setBusyItemId(nodeId)
    try {
      await deleteTrashNode(nodeId)
      setSelectedIds((prev) => prev.filter((id) => id !== nodeId))
    } finally {
      setBusyItemId(null)
    }
  }

  const handleToggleSelect = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    )
  }

  const handleToggleSelectAll = () => {
    if (selectedIds.length === filteredTrash.length) {
      setSelectedIds([])
    } else {
      setSelectedIds(filteredTrash.map((n) => n.id))
    }
  }

  const handleBatchRestore = async () => {
    if (!selectedIds.length) return
    setActionLoading(true)
    setBusyMode("batch-restore")
    setBatchProgress({ current: 0, total: selectedIds.length })
    try {
      await batchRestoreTrash(selectedIds, (p) => setBatchProgress(p))
      setSelectedIds([])
    } finally {
      setActionLoading(false)
      setBusyMode(null)
      setBatchProgress(null)
    }
  }

  const handleBatchDelete = async () => {
    if (!selectedIds.length) return
    if (!confirm(`Permanently delete ${selectedIds.length} items from trash?`)) return
    setActionLoading(true)
    setBusyMode("batch-delete")
    setBatchProgress({ current: 0, total: selectedIds.length })
    try {
      await batchDeleteTrash(selectedIds, (p) => setBatchProgress(p))
      setSelectedIds([])
    } finally {
      setActionLoading(false)
      setBusyMode(null)
      setBatchProgress(null)
    }
  }

  return (
    <div className="space-y-6 pb-24">
      {/* HEADER */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-3xl md:text-4xl font-bold tracking-tight flex items-center gap-3">
            <Trash2 className="h-8 w-8 text-red-400" />
            Recycle Bin
          </h1>
          <p className="text-muted-foreground mt-1 text-sm">
            Items in trash can be restored or permanently removed
          </p>
        </div>

        {safeTrash.length > 0 && (
          <div className="flex items-center gap-2">
            <Button
              variant="destructive"
              disabled={actionLoading || Boolean(busyItemId)}
              onClick={handleEmpty}
              className="flex items-center gap-2"
            >
              {busyMode === "empty" ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <AlertTriangle className="h-4 w-4" />
              )}
              {busyMode === "empty" ? "Emptying Trash..." : "Empty Trash"}
            </Button>
          </div>
        )}
      </div>

      {/* LIVE OPERATION LOADING BANNER */}
      {actionLoading && (
        <div className="glass rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-sm font-medium text-foreground">
              <Loader2 className="h-4 w-4 text-amber-400 animate-spin shrink-0" />
              <span>
                {busyMode === "empty"
                  ? "Permanently emptying Recycle Bin and purging disk storage..."
                  : busyMode === "batch-delete" && batchProgress
                  ? `Permanently deleting selected items (${batchProgress.current} / ${batchProgress.total})...`
                  : busyMode === "batch-restore" && batchProgress
                  ? `Restoring selected items (${batchProgress.current} / ${batchProgress.total})...`
                  : "Processing Recycle Bin action..."}
              </span>
            </div>
            {batchProgress && batchProgress.total > 0 && (
              <span className="text-xs font-mono text-amber-300 shrink-0">
                {Math.round((batchProgress.current / batchProgress.total) * 100)}%
              </span>
            )}
          </div>
          {batchProgress && batchProgress.total > 0 && (
            <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
              <div
                className="h-full bg-amber-400 transition-all duration-200"
                style={{ width: `${Math.round((batchProgress.current / batchProgress.total) * 100)}%` }}
              />
            </div>
          )}
        </div>
      )}

      {/* SPACE RECLAIM BANNER */}
      {safeTrash.length > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 p-4 rounded-3xl glass border border-white/10 bg-white/3">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-2xl bg-red-500/10 border border-red-500/20 flex items-center justify-center text-red-400 shrink-0">
              <HardDrive className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-medium text-white">
                Reclaimable Storage: <span className="text-emerald-400 font-semibold">{formatBytes(totalTrashBytes)}</span>
              </p>
              <p className="text-xs text-muted-foreground">
                {safeTrash.length} {safeTrash.length === 1 ? "item" : "items"} currently in trash
              </p>
            </div>
          </div>

          {/* SEARCH IN TRASH */}
          <div className="relative w-full sm:w-64">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search in trash..."
              className="h-9 pl-9 glass bg-white/5 border-white/10 text-xs"
            />
          </div>
        </div>
      )}

      {/* BATCH ACTION BAR FOR TRASH */}
      {selectedIds.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-2xl glass border border-primary/30 bg-primary/10 shadow-lg">
          <span className="text-xs font-medium text-foreground pl-2">
            {selectedIds.length} items selected
          </span>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={actionLoading || Boolean(busyItemId)}
              onClick={handleBatchRestore}
              className="h-8 text-xs glass border-white/10 text-emerald-400 hover:text-emerald-300"
            >
              {busyMode === "batch-restore" ? (
                <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" />
              ) : (
                <RotateCcw className="h-3.5 w-3.5 mr-1" />
              )}
              {busyMode === "batch-restore" && batchProgress
                ? `Restoring ${batchProgress.current}/${batchProgress.total}...`
                : "Restore Selected"}
            </Button>
            <Button
              size="sm"
              variant="destructive"
              disabled={actionLoading || Boolean(busyItemId)}
              onClick={handleBatchDelete}
              className="h-8 text-xs"
            >
              {busyMode === "batch-delete" ? (
                <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" />
              ) : (
                <Trash2 className="h-3.5 w-3.5 mr-1" />
              )}
              {busyMode === "batch-delete" && batchProgress
                ? `Deleting ${batchProgress.current}/${batchProgress.total}...`
                : "Delete Selected"}
            </Button>
          </div>
        </div>
      )}

      {/* CONTENT */}
      {trashLoading ? (
        <div className="glass rounded-3xl p-12 flex flex-col items-center justify-center gap-3 text-muted-foreground">
          <Loader2 className="h-7 w-7 text-primary animate-spin" />
          <span className="text-sm">Loading Recycle Bin...</span>
        </div>
      ) : safeTrash.length === 0 ? (
        <div className="glass rounded-3xl p-16 text-center space-y-3 max-w-md mx-auto my-12 border border-white/10 bg-white/3">
          <div className="h-16 w-16 mx-auto rounded-3xl bg-white/5 border border-white/10 flex items-center justify-center text-muted-foreground">
            <Trash2 className="h-8 w-8" />
          </div>
          <h3 className="text-lg font-semibold text-foreground">Recycle Bin is empty</h3>
          <p className="text-xs text-muted-foreground leading-relaxed">
            Deleted files and folders will appear here before being permanently erased.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {/* SELECT ALL BUTTON */}
          <div className="flex items-center justify-between text-xs text-muted-foreground px-1">
            <button
              onClick={handleToggleSelectAll}
              className="hover:text-foreground transition flex items-center gap-2"
            >
              <div
                className={`h-4 w-4 rounded border flex items-center justify-center ${
                  selectedIds.length === filteredTrash.length && filteredTrash.length > 0
                    ? "bg-primary border-primary text-primary-foreground"
                    : "border-white/20 bg-white/5"
                }`}
              >
                {selectedIds.length === filteredTrash.length && filteredTrash.length > 0 && (
                  <Check className="h-3 w-3 stroke-[3]" />
                )}
              </div>
              Select all
            </button>
            <span>Showing {filteredTrash.length} items</span>
          </div>

          <div className={`grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 transition-opacity ${actionLoading ? "opacity-60 pointer-events-none" : ""}`}>
            {filteredTrash.map((node) => {
              const isFolder = node.type === "FOLDER"
              const isSelected = selectedIds.includes(node.id)
              const isItemBusy = busyItemId === node.id

              return (
                <Card
                  key={node.id}
                  className={`glass border p-3.5 rounded-2xl flex items-center justify-between gap-3 transition ${
                    isSelected
                      ? "border-primary bg-primary/10 shadow-md"
                      : "border-white/10 bg-white/5 hover:border-white/20"
                  }`}
                >
                  {/* SELECT CHECKBOX */}
                  <button
                    onClick={() => handleToggleSelect(node.id)}
                    className={`h-5 w-5 rounded-md border flex items-center justify-center shrink-0 transition ${
                      isSelected
                        ? "bg-primary border-primary text-primary-foreground"
                        : "border-white/20 bg-white/5 hover:border-white"
                    }`}
                  >
                    {isSelected && <Check className="h-3.5 w-3.5 stroke-[3]" />}
                  </button>

                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <div className="h-10 w-10 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center shrink-0">
                      {isFolder ? (
                        <Folder className="h-5 w-5 text-amber-400" />
                      ) : (
                        <File className="h-5 w-5 text-primary" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <h4 className="text-xs font-medium truncate text-foreground" title={node.name}>
                        {node.name}
                      </h4>
                      <div className="flex items-center gap-2 text-[10px] text-muted-foreground mt-0.5">
                        <span className="uppercase">{node.type}</span>
                        {!isFolder && <span>• {formatBytes(node.size)}</span>}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={isItemBusy || actionLoading}
                      onClick={() => handleRestore(node.id)}
                      className="h-8 px-2.5 glass border-white/10 text-xs text-emerald-400 hover:text-emerald-300 hover:bg-emerald-500/10"
                      title="Restore"
                    >
                      {isItemBusy ? (
                        <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" />
                      ) : (
                        <RotateCcw className="h-3.5 w-3.5 mr-1" />
                      )}
                      {isItemBusy ? "Working..." : "Restore"}
                    </Button>

                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={isItemBusy || actionLoading}
                      onClick={() => handleDeletePermanent(node.id)}
                      className="h-8 px-2 text-red-400 hover:text-red-300 hover:bg-red-500/10 text-xs"
                      title="Delete permanently"
                    >
                      {isItemBusy ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="h-3.5 w-3.5" />
                      )}
                    </Button>
                  </div>
                </Card>
              )
            })}
          </div>

          {trashPagination?.count > 0 && (
            <Pagination
              currentPage={trashPagination.currentPage || 1}
              totalPages={trashTotalPages}
              totalItems={trashPagination.count}
              pageSize={trashPageSize}
              onPageChange={(page) => fetchTrashNodes(page, trashPageSize)}
              onPageSizeChange={(newSize) => fetchTrashNodes(1, newSize)}
            />
          )}
        </div>
      )}
    </div>
  )
}
