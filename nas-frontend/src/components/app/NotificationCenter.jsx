import { useState, useEffect } from "react"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Bell,
  Upload,
  Download,
  Trash2,
  RotateCcw,
  Share2,
  Activity,
  CheckCheck,
  Sparkles,
} from "lucide-react"
import { useFileStore } from "@/store/fileStore"

function formatRelativeTime(isoString) {
  if (!isoString) return "Just now"
  try {
    const date = new Date(isoString)
    const now = new Date()
    const diffSec = Math.floor((now.getTime() - date.getTime()) / 1000)

    if (isNaN(diffSec) || diffSec < 45) return "Just now"
    if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`
    if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`
    if (diffSec < 604800) return `${Math.floor(diffSec / 86400)}d ago`
    return date.toLocaleDateString([], { month: "short", day: "numeric" })
  } catch {
    return "Recently"
  }
}

export default function NotificationCenter() {
  const [filter, setFilter] = useState("all") // 'all' | 'upload' | 'trash' | 'share'
  const activityLogs = useFileStore((state) => state.activityLogs)
  const activityLoading = useFileStore((state) => state.activityLoading)
  const fetchActivityLogs = useFileStore((state) => state.fetchActivityLogs)
  const clearActivityLogs = useFileStore((state) => state.clearActivityLogs)

  useEffect(() => {
    fetchActivityLogs()
  }, [fetchActivityLogs])

  const logs = Array.isArray(activityLogs) ? activityLogs : []

  const filteredLogs = logs.filter((log) => {
    if (filter === "all") return true
    const act = (log.action || "").toUpperCase()
    if (filter === "upload") return act === "UPLOAD"
    if (filter === "trash") return act === "DELETE" || act === "TRASH" || act === "RESTORE"
    if (filter === "share") return act === "SHARE"
    return true
  })

  const getActionIcon = (action) => {
    switch ((action || "").toUpperCase()) {
      case "UPLOAD":
        return <Upload className="h-3.5 w-3.5 text-blue-400" />
      case "DOWNLOAD":
        return <Download className="h-3.5 w-3.5 text-emerald-400" />
      case "DELETE":
      case "TRASH":
        return <Trash2 className="h-3.5 w-3.5 text-red-400" />
      case "RESTORE":
        return <RotateCcw className="h-3.5 w-3.5 text-amber-400" />
      case "SHARE":
        return <Share2 className="h-3.5 w-3.5 text-purple-400" />
      default:
        return <Activity className="h-3.5 w-3.5 text-primary" />
    }
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          className="relative flex h-10 w-10 lg:h-11 lg:w-11 rounded-2xl glass border border-white/10 items-center justify-center hover:bg-white/10 hover:border-white/20 transition-all duration-200"
          title="Activity & Notifications"
        >
          <Bell className="h-5 w-5 text-foreground/80" />
          {logs.length > 0 && (
            <span className="absolute top-2 right-2 flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-primary opacity-75" />
              <span className="relative inline-flex rounded-full h-2 w-2 bg-primary" />
            </span>
          )}
        </button>
      </DropdownMenuTrigger>

      <DropdownMenuContent
        align="end"
        className="w-[calc(100vw-2rem)] sm:w-88 max-w-[360px] glass border border-white/15 rounded-3xl p-4 shadow-2xl bg-popover/95 backdrop-blur-2xl text-popover-foreground"
      >
        {/* HEADER */}
        <div className="flex items-center justify-between pb-3 border-b border-white/10">
          <div className="flex items-center gap-2">
            <div className="h-7 w-7 rounded-xl bg-primary/20 border border-primary/30 flex items-center justify-center text-primary">
              <Activity className="h-4 w-4" />
            </div>
            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wider text-foreground">
                Live Activity
              </h4>
              <p className="text-[10px] text-muted-foreground">Recent actions on your NAS</p>
            </div>
          </div>

          {logs.length > 0 && (
            <button
              onClick={clearActivityLogs}
              className="text-[11px] text-muted-foreground hover:text-foreground transition flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-white/5"
              title="Clear notifications"
            >
              <CheckCheck className="h-3 w-3" />
              Clear
            </button>
          )}
        </div>

        {/* FILTER CHIPS */}
        <div className="flex items-center gap-1 py-2.5 overflow-x-auto no-scrollbar">
          {[
            { id: "all", label: "All" },
            { id: "upload", label: "Uploads" },
            { id: "trash", label: "Trash & Edits" },
            { id: "share", label: "Shares" },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setFilter(tab.id)}
              className={`px-2.5 py-1 rounded-full text-[11px] font-medium transition ${
                filter === tab.id
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "bg-white/5 text-muted-foreground hover:text-foreground hover:bg-white/10"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* LIST */}
        <div className="max-h-80 overflow-y-auto space-y-2 pr-1 pt-1">
          {activityLoading ? (
            <div className="py-8 text-center text-xs text-muted-foreground flex flex-col items-center gap-2">
              <Sparkles className="h-4 w-4 text-primary animate-spin" />
              <span>Updating activity logs...</span>
            </div>
          ) : filteredLogs.length === 0 ? (
            <div className="py-10 text-center text-xs text-muted-foreground space-y-2">
              <div className="h-10 w-10 mx-auto rounded-full bg-white/5 border border-white/10 flex items-center justify-center text-muted-foreground">
                <Bell className="h-5 w-5" />
              </div>
              <p className="font-medium text-zinc-300">All caught up!</p>
              <p className="text-[11px] text-muted-foreground max-w-[200px] mx-auto">
                No recent activity recorded for this filter.
              </p>
            </div>
          ) : (
            filteredLogs.slice(0, 20).map((log, idx) => (
              <div
                key={log.id || idx}
                className="group flex items-start gap-3 p-2.5 rounded-2xl bg-white/3 hover:bg-white/7 border border-white/5 hover:border-white/10 transition-all duration-200 text-xs"
              >
                <div className="h-8 w-8 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center shrink-0 mt-0.5 group-hover:scale-105 transition-transform">
                  {getActionIcon(log.action)}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-medium truncate text-zinc-200 text-xs">
                    {log.target_name || log.description || `${log.action} action`}
                  </p>
                  <div className="flex items-center gap-2 text-[10px] text-muted-foreground mt-0.5">
                    <span className="uppercase font-semibold tracking-wider text-[9px] text-primary/80">
                      {log.action}
                    </span>
                    <span>•</span>
                    <span>{formatRelativeTime(log.created_at || log.timestamp)}</span>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
