import { useState } from "react"
import {
  Trash2,
  Ban,
  CheckCircle2,
  HardDrive,
  Loader2,
} from "lucide-react"
import { Card } from "@/components/ui/card"
import StorageBar from "./StorageBar"
import { formatBytes } from "@/utils/formatters"
import Pagination from "../common/Pagination.jsx"

export default function DiskTable({
  disks,
  count,
  pageSize = 50,
  totalPages,
  currentPage,
  onPageChange,
  onEnable,
  onDisable,
  onDelete,
}) {
  const [busyDiskId, setBusyDiskId] = useState(null)
  const [busyAction, setBusyAction] = useState(null) // 'toggle' | 'delete'

  const handleToggle = async (disk) => {
    setBusyDiskId(disk.id)
    setBusyAction("toggle")
    try {
      if (disk.is_active) {
        await onDisable?.(disk.id)
      } else {
        await onEnable?.(disk.id)
      }
    } finally {
      setBusyDiskId(null)
      setBusyAction(null)
    }
  }

  const handleDelete = async (disk) => {
    if (!window.confirm(`Remove storage pool "${disk.name}"?`)) return
    setBusyDiskId(disk.id)
    setBusyAction("delete")
    try {
      await onDelete?.(disk.id)
    } finally {
      setBusyDiskId(null)
      setBusyAction(null)
    }
  }
  return (
    <Card className="glass border-white/10 rounded-3xl p-6">
      <div className="flex items-center justify-between mb-5">
        <div>
          <h2 className="text-xl font-semibold">Configured Storage Pools</h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            Active & standby volumes mounted to CloudNAS
          </p>
        </div>
        <span className="px-3 py-1 rounded-full text-xs bg-white/5 border border-white/10 text-muted-foreground">
          {count ?? disks.length} {(count ?? disks.length) === 1 ? "disk" : "disks"}
        </span>
      </div>

      <div className="space-y-4">
        {disks.length === 0 && (
          <div className="py-10 text-center text-muted-foreground border border-dashed border-white/10 rounded-2xl">
            No storage pools configured yet. Add one from Detected Storage.
          </div>
        )}

        {disks.map((disk) => (
          <div
            key={disk.id}
            className="rounded-2xl border border-white/10 bg-white/[0.02] p-5 transition hover:border-white/20"
          >
            <div className="flex items-start justify-between gap-4 mb-4">
              <div className="min-w-0">
                <div className="flex items-center gap-2.5 flex-wrap mb-1.5">
                  <HardDrive size={18} className="text-primary shrink-0" />
                  <h3 className="font-semibold text-base truncate">{disk.name}</h3>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-medium border ${
                      disk.is_active
                        ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/30"
                        : "bg-amber-500/10 text-amber-300 border-amber-500/30"
                    }`}
                  >
                    {disk.is_active ? "Online" : "Disabled"}
                  </span>
                </div>
                <p className="text-xs text-muted-foreground font-mono break-all">
                  {disk.mount_path}
                </p>
              </div>

              <div className="flex gap-2 shrink-0">
                {disk.is_active ? (
                  <button
                    type="button"
                    disabled={busyDiskId === disk.id}
                    title="Disable disk"
                    onClick={() => handleToggle(disk)}
                    className="h-9 px-3 rounded-xl bg-amber-500/15 text-amber-300 hover:bg-amber-500/25 disabled:opacity-50 transition flex items-center gap-1.5 text-xs font-medium"
                  >
                    {busyDiskId === disk.id && busyAction === "toggle" ? (
                      <Loader2 size={14} className="animate-spin" />
                    ) : (
                      <Ban size={14} />
                    )}
                    {busyDiskId === disk.id && busyAction === "toggle" ? "Disabling..." : "Disable"}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={busyDiskId === disk.id}
                    title="Enable disk"
                    onClick={() => handleToggle(disk)}
                    className="h-9 px-3 rounded-xl bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25 disabled:opacity-50 transition flex items-center gap-1.5 text-xs font-medium"
                  >
                    {busyDiskId === disk.id && busyAction === "toggle" ? (
                      <Loader2 size={14} className="animate-spin" />
                    ) : (
                      <CheckCircle2 size={14} />
                    )}
                    {busyDiskId === disk.id && busyAction === "toggle" ? "Enabling..." : "Enable"}
                  </button>
                )}

                <button
                  type="button"
                  disabled={busyDiskId === disk.id}
                  title="Delete disk"
                  onClick={() => handleDelete(disk)}
                  className="h-9 w-9 rounded-xl bg-red-500/15 text-red-400 hover:bg-red-500/25 disabled:opacity-50 transition flex items-center justify-center"
                >
                  {busyDiskId === disk.id && busyAction === "delete" ? (
                    <Loader2 size={15} className="animate-spin" />
                  ) : (
                    <Trash2 size={15} />
                  )}
                </button>
              </div>
            </div>

            <StorageBar used={disk.nas_used_space} total={disk.total_space} />

            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mt-4 text-sm">
              <div>
                <p className="text-xs text-muted-foreground">Total Capacity</p>
                <p className="font-medium mt-0.5">{formatBytes(disk.total_space)}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">System Used</p>
                <p className="font-medium mt-0.5">{formatBytes(disk.system_used_space)}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">NAS Used</p>
                <p className="font-medium mt-0.5">{formatBytes(disk.nas_used_space)}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Available</p>
                <p className="font-medium mt-0.5">
                  {formatBytes(
                    disk.available_space ??
                      Math.max(0, (disk.total_space || 0) - (disk.system_used_space || 0))
                  )}
                </p>
              </div>
            </div>
          </div>
        ))}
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
