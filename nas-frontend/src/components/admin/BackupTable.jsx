import { useState } from "react"
import { Archive, HardDrive, User, Download, Trash2, Loader2 } from "lucide-react"
import { Card } from "@/components/ui/card"
import Pagination from "../common/Pagination.jsx"
import { formatDate } from "@/utils/formatters"

export default function BackupTable({
  backups,
  count,
  pageSize = 50,
  totalPages,
  currentPage,
  onPageChange,
  onDownload,
  onDelete,
}) {
  const [downloadingId, setDownloadingId] = useState(null)
  const [deletingId, setDeletingId] = useState(null)

  const handleDownload = async (backup) => {
    setDownloadingId(backup.id)
    try {
      await onDownload?.(backup)
    } finally {
      setDownloadingId(null)
    }
  }

  const handleDelete = async (backupId) => {
    if (!window.confirm("Delete this backup archive permanently?")) return
    setDeletingId(backupId)
    try {
      await onDelete?.(backupId)
    } finally {
      setDeletingId(null)
    }
  }
  return (
    <Card className="glass border-white/10 p-6 rounded-3xl">
      <div className="flex items-center justify-between mb-5">
        <div>
          <h2 className="text-xl font-semibold">Backup Archives</h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            Generated point-in-time ZIP snapshots
          </p>
        </div>
        <span className="px-3 py-1 rounded-full text-xs bg-white/5 border border-white/10 text-muted-foreground">
          {count ?? backups.length} backups
        </span>
      </div>

      <div className="space-y-3">
        {backups.length === 0 && (
          <div className="py-10 text-center text-muted-foreground border border-dashed border-white/10 rounded-2xl">
            No backups recorded yet. Use the backup panel to generate one.
          </div>
        )}

        {backups.map((backup) => {
          const isUser = backup.backup_type === "USER"
          return (
            <div
              key={backup.id || backup.backup_file}
              className="rounded-2xl border border-white/10 bg-white/[0.02] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="flex items-start gap-3 min-w-0">
                <div className="h-10 w-10 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center shrink-0">
                  {isUser ? (
                    <User size={16} className="text-primary" />
                  ) : (
                    <HardDrive size={16} className="text-primary" />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-white/10">
                      {backup.backup_type}
                    </span>
                    {backup.user_id && (
                      <span className="text-xs text-muted-foreground">User ID: {backup.user_id}</span>
                    )}
                  </div>
                  <p className="text-xs font-mono text-muted-foreground mt-1 break-all">
                    {backup.backup_file}
                  </p>
                </div>
              </div>

              <div className="text-right text-xs text-muted-foreground shrink-0 flex flex-wrap sm:flex-col items-center sm:items-end gap-2">
                <div className="flex items-center gap-1.5">
                  <Archive size={13} className="opacity-60" />
                  <span>{backup.created_at ? formatDate(backup.created_at) : "Recorded"}</span>
                </div>

                {backup.id && (
                  <div className="flex items-center gap-1.5">
                    {onDownload && (
                      <button
                        type="button"
                        disabled={downloadingId === backup.id || deletingId === backup.id}
                        onClick={() => handleDownload(backup)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-foreground disabled:opacity-50 transition"
                        title="Download ZIP"
                      >
                        {downloadingId === backup.id ? (
                          <Loader2 size={12} className="animate-spin" />
                        ) : (
                          <Download size={12} />
                        )}
                        {downloadingId === backup.id ? "Downloading..." : "Download"}
                      </button>
                    )}
                    {onDelete && (
                      <button
                        type="button"
                        disabled={downloadingId === backup.id || deletingId === backup.id}
                        onClick={() => handleDelete(backup.id)}
                        className="inline-flex items-center justify-center h-7 w-7 rounded-lg bg-red-500/15 text-red-400 hover:bg-red-500/25 disabled:opacity-50 transition"
                        title="Delete Backup"
                      >
                        {deletingId === backup.id ? (
                          <Loader2 size={12} className="animate-spin" />
                        ) : (
                          <Trash2 size={12} />
                        )}
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          )
        })}
      </div>

      <Pagination
        currentPage={currentPage}
        totalPages={totalPages || Math.max(1, Math.ceil((count || 0) / pageSize))}
        totalItems={count}
        pageSize={pageSize}
        onPageChange={onPageChange}
      />
    </Card>
  )
}
