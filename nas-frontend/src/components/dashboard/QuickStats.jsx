// src/components/dashboard/QuickStats.jsx

import {
  FileText,
  Folder,
  HardDrive,
  Activity,
  ArrowUpRight,
} from "lucide-react"
import { Link } from "react-router-dom"
import { Card } from "@/components/ui/card"
import { Progress } from "@/components/ui/progress"
import { useFileStore } from "@/store/fileStore"
import { formatBytes } from "@/utils/formatters"

export default function QuickStats() {
  const nodes = useFileStore((state) => state.nodes)
  const pagination = useFileStore((state) => state.pagination)
  const userQuota = useFileStore((state) => state.userQuota)
  const diskHealth = useFileStore((state) => state.diskHealth)

  const files = nodes.filter((n) => n.type === "FILE")
  const folders = nodes.filter((n) => n.type === "FOLDER")
  const totalInDrive = userQuota?.file_count ?? pagination?.count ?? files.length

  const usedBytes = userQuota?.used_bytes || 0
  const maxBytes = userQuota?.max_bytes || 53687091200 // 50 GB default
  const usedPercent = Math.min(
    userQuota?.usage_percentage || (usedBytes / maxBytes) * 100 || 0,
    100
  )

  const activeDrivesCount = Array.isArray(diskHealth) && diskHealth.length > 0
    ? diskHealth.filter((d) => d.status === "HEALTHY" || d.is_online).length
    : 1

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
      {/* 1. TOTAL FILES */}
      <Card className="glass rounded-3xl border-white/10 p-3.5 sm:p-5 bg-gradient-to-br from-blue-500/5 to-transparent hover:border-blue-500/30 transition-all duration-300">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-muted-foreground text-[11px] sm:text-xs font-medium uppercase tracking-wider truncate">
              Total Files
            </p>
            <h2 className="text-2xl sm:text-3xl font-extrabold mt-1.5 sm:mt-2 text-foreground">
              {totalInDrive}
            </h2>
            <p className="text-[11px] text-muted-foreground mt-1 truncate">
              {files.length} in view ({pagination?.count || nodes.length})
            </p>
          </div>
          <div className="h-10 w-10 sm:h-12 sm:w-12 rounded-2xl bg-blue-500/10 border border-blue-500/20 text-blue-400 flex items-center justify-center shrink-0">
            <FileText size={20} />
          </div>
        </div>
      </Card>

      {/* 2. DIRECTORIES */}
      <Card className="glass rounded-3xl border-white/10 p-3.5 sm:p-5 bg-gradient-to-br from-amber-500/5 to-transparent hover:border-amber-500/30 transition-all duration-300">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-muted-foreground text-[11px] sm:text-xs font-medium uppercase tracking-wider truncate">
              Folders
            </p>
            <h2 className="text-2xl sm:text-3xl font-extrabold mt-1.5 sm:mt-2 text-foreground">
              {folders.length}
            </h2>
            <p className="text-[11px] text-muted-foreground mt-1 truncate">
              Collections
            </p>
          </div>
          <div className="h-10 w-10 sm:h-12 sm:w-12 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-amber-400 flex items-center justify-center shrink-0">
            <Folder size={20} />
          </div>
        </div>
      </Card>

      {/* 3. STORAGE QUOTA */}
      <Link to="/storage" className="block group">
        <Card className="glass rounded-3xl border-white/10 p-3.5 sm:p-5 bg-gradient-to-br from-purple-500/5 to-transparent group-hover:border-purple-500/30 transition-all duration-300 h-full">
          <div className="flex items-center justify-between gap-2 mb-2">
            <div className="min-w-0">
              <p className="text-muted-foreground text-[11px] sm:text-xs font-medium uppercase tracking-wider truncate">
                Storage
              </p>
              <h2 className="text-lg sm:text-xl font-bold mt-1 text-foreground truncate">
                {formatBytes(usedBytes)}
              </h2>
            </div>
            <div className="h-10 w-10 sm:h-12 sm:w-12 rounded-2xl bg-purple-500/10 border border-purple-500/20 text-purple-400 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
              <HardDrive size={20} />
            </div>
          </div>
          <div className="space-y-1.5 mt-2">
            <Progress value={usedPercent} className="h-1.5 rounded-full" />
            <div className="flex justify-between items-center text-[10px] text-muted-foreground">
              <span className="truncate">{usedPercent.toFixed(1)}% of {formatBytes(maxBytes)}</span>
              <span className="text-purple-400 group-hover:underline hidden sm:flex items-center shrink-0">
                Details <ArrowUpRight size={10} className="ml-0.5" />
              </span>
            </div>
          </div>
        </Card>
      </Link>

      {/* 4. DISK & SMART HEALTH */}
      <Link to="/storage" className="block group">
        <Card className="glass rounded-3xl border-white/10 p-3.5 sm:p-5 bg-gradient-to-br from-emerald-500/5 to-transparent group-hover:border-emerald-500/30 transition-all duration-300 h-full">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-muted-foreground text-[11px] sm:text-xs font-medium uppercase tracking-wider truncate">
                Drive Status
              </p>
              <div className="flex items-center gap-1.5 mt-1.5 sm:mt-2">
                <span className="relative flex h-2 w-2 shrink-0">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                </span>
                <h2 className="text-base sm:text-xl font-bold text-emerald-400 truncate">
                  Healthy
                </h2>
              </div>
              <p className="text-[11px] text-muted-foreground mt-1 truncate">
                {activeDrivesCount} {activeDrivesCount === 1 ? "drive" : "drives"} online
              </p>
            </div>
            <div className="h-10 w-10 sm:h-12 sm:w-12 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
              <Activity size={20} />
            </div>
          </div>
        </Card>
      </Link>
    </div>
  )
}
