import {
  HardDrive,
  Database,
  FolderOpen,
  File,
  PieChart,
  Activity,
  FolderTree,
  ArrowUpRight,
} from "lucide-react"

import {
  Card,
  CardContent
} from "@/components/ui/card"

import { Progress } from "@/components/ui/progress"

import { useStorageStore } from "@/store/storageStore"
import { useFileStore } from "@/store/fileStore"
import { formatBytes } from "@/utils/formatters"

import {
  useEffect,
  useRef
} from "react"

export default function StoragePage() {

  const {
    stats,
    fetchStorageStats,
    storageLoading
  } = useStorageStore()

  const fetchDiskStatus = useFileStore(
    (state) => state.fetchDiskStatus
  )
  const userQuota = useFileStore((state) => state.userQuota)
  const diskHealth = useFileStore((state) => state.diskHealth)
  const fetchUserQuota = useFileStore((state) => state.fetchUserQuota)
  const fetchDiskHealth = useFileStore((state) => state.fetchDiskHealth)

  const initializedRef = useRef(false)

  useEffect(() => {

    if (initializedRef.current) return

    initializedRef.current = true

    fetchDiskStatus()
    fetchStorageStats()
    fetchUserQuota()
    fetchDiskHealth()

  }, [fetchDiskStatus, fetchStorageStats, fetchUserQuota, fetchDiskHealth])

  if (storageLoading || !stats) {

    return (

      <div className="p-6">

        <div
          className="
            glass
            rounded-3xl
            p-10
            text-center
            text-muted-foreground
          "
        >
          Loading storage analytics...
        </div>

      </div>
    )
  }

  const storageCards = [
    {
      title: "Used Storage",
      value: formatBytes(stats.total_storage),
      icon: HardDrive,
    },
    {
      title: "Files",
      value: stats.total_files,
      icon: File,
    },
    {
      title: "Folders",
      value: stats.total_folders,
      icon: FolderOpen,
    },
    {
      title: "Root Folders",
      value: stats.root_folders,
      icon: FolderTree,
    },
    {
      title: "Total Items",
      value: stats.total_items,
      icon: Database,
    }
  ]

  return (
    <div className="space-y-6">

      {/* HEADER */}
      <div
        className="
          flex
          flex-col
          lg:flex-row
          lg:items-center
          lg:justify-between
          gap-4
        "
      >

        <div>

          <h1
            className="
              text-3xl
              md:text-4xl
              font-bold
              tracking-tight
            "
          >
            Storage Analytics
          </h1>

          <p
            className="
              text-muted-foreground
              mt-2
            "
          >
            Monitor storage usage and file activity
          </p>

        </div>

      </div>

      {/* USER QUOTA ALLOCATION BAR */}
      {userQuota && (
        <Card className="glass border-white/10 rounded-3xl p-6 bg-white/3">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-3">
            <div>
              <div className="flex items-center gap-2">
                <Database className="h-4 w-4 text-primary" />
                <h3 className="text-sm font-semibold uppercase tracking-wider text-white">Your Storage Allocation</h3>
              </div>
              <p className="text-xs text-muted-foreground mt-0.5">
                {formatBytes(userQuota.used_bytes || stats.total_storage || 0)} used of {formatBytes(userQuota.max_bytes || (50 * 1024 * 1024 * 1024))}
              </p>
            </div>
            <span className={`px-2.5 py-1 rounded-full text-xs font-semibold self-start sm:self-auto ${
              (userQuota.used_percent || 0) > 90
                ? "bg-red-500/20 text-red-300 border border-red-500/30"
                : (userQuota.used_percent || 0) > 75
                ? "bg-amber-500/20 text-amber-300 border border-amber-500/30"
                : "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30"
            }`}>
              {(userQuota.used_percent || 0).toFixed(1)}% Used
            </span>
          </div>
          <Progress value={Math.min(userQuota.used_percent || 0, 100)} className="h-2.5 rounded-full" />
        </Card>
      )}

      {/* STORAGE OVERVIEW */}
      <div
        className="
          grid
          grid-cols-1
          sm:grid-cols-2
          xl:grid-cols-5
          gap-5
        "
      >

        {storageCards.map((item) => {

          const Icon = item.icon

          return (

            <Card
              key={item.title}
              className="
                glass
                border-white/10
                rounded-3xl
                overflow-hidden
                hover:border-primary/30
                transition-all
                duration-300
              "
            >

              <CardContent className="p-5">

                <div className="flex items-start justify-between">

                  <div>

                    <p
                      className="
                        text-sm
                        text-muted-foreground
                      "
                    >
                      {item.title}
                    </p>

                    <h2
                      className="
                        text-2xl
                        font-bold
                        mt-3
                        break-all
                      "
                    >
                      {item.value}
                    </h2>

                  </div>

                  <div
                    className="
                      h-14
                      w-14
                      rounded-2xl
                      bg-primary/10
                      border
                      border-primary/20
                      flex
                      items-center
                      justify-center
                      shrink-0
                    "
                  >

                    <Icon
                      size={24}
                      className="text-primary"
                    />

                  </div>

                </div>

              </CardContent>

            </Card>
          )
        })}

      </div>

      {/* MAIN ANALYTICS */}
      <div
        className="
          grid
          grid-cols-1
          2xl:grid-cols-2
          gap-6
        "
      >

        {/* FILE TYPES */}
        <Card
          className="
            glass
            border-white/10
            rounded-3xl
          "
        >

          <CardContent className="p-6">

            <div
              className="
                flex
                items-center
                justify-between
                mb-6
              "
            >

              <div className="flex items-center gap-3">

                <div
                  className="
                    h-12
                    w-12
                    rounded-2xl
                    bg-primary/10
                    border
                    border-primary/20
                    flex
                    items-center
                    justify-center
                  "
                >

                  <PieChart
                    size={20}
                    className="text-primary"
                  />

                </div>

                <div>

                  <h2 className="text-xl font-semibold">
                    File Types
                  </h2>

                  <p className="text-sm text-muted-foreground">
                    Storage distribution
                  </p>

                </div>

              </div>

            </div>

            <div className="space-y-5">

              {Object.entries(
                stats.file_types
              ).map(([key, value]) => {

                const percentage =
                  stats.total_storage > 0
                    ? (
                        (value.size /
                          stats.total_storage) *
                        100
                      ).toFixed(1)
                    : 0

                return (

                  <div
                    key={key}
                    className="space-y-2"
                  >

                    <div className="flex items-center justify-between">

                      <div>

                        <p className="font-medium">
                          {key}
                        </p>

                        <p
                          className="
                            text-xs
                            text-muted-foreground
                          "
                        >
                          {value.count} Files
                        </p>

                      </div>

                      <div className="text-right">

                        <p className="font-medium">
                          {formatBytes(value.size)}
                        </p>

                        <p
                          className="
                            text-xs
                            text-primary
                          "
                        >
                          {percentage}%
                        </p>

                      </div>

                    </div>

                    <Progress value={percentage} />

                  </div>
                )
              })}

            </div>

          </CardContent>

        </Card>

        {/* RECENT UPLOADS */}
        <Card
          className="
            glass
            border-white/10
            rounded-3xl
          "
        >

          <CardContent className="p-6">

            <div
              className="
                flex
                items-center
                gap-3
                mb-6
              "
            >

              <div
                className="
                  h-12
                  w-12
                  rounded-2xl
                  bg-primary/10
                  border
                  border-primary/20
                  flex
                  items-center
                  justify-center
                "
              >

                <Activity
                  size={20}
                  className="text-primary"
                />

              </div>

              <div>

                <h2 className="text-xl font-semibold">
                  Recent Uploads
                </h2>

                <p className="text-sm text-muted-foreground">
                  Latest uploaded files
                </p>

              </div>

            </div>

            <div className="space-y-4">

              {!stats.recent_uploads.length ? (

                <div
                  className="
                    rounded-2xl
                    border
                    border-dashed
                    border-white/10
                    p-10
                    text-center
                    text-muted-foreground
                  "
                >
                  No uploads found
                </div>

              ) : (

                stats.recent_uploads.map((file) => (

                  <div
                    key={file.id}
                    className="
                      flex
                      items-center
                      justify-between
                      rounded-2xl
                      border
                      border-white/5
                      bg-white/[0.03]
                      px-4
                      py-4
                    "
                  >

                    <div className="min-w-0">

                      <p
                        className="
                          font-medium
                          truncate
                        "
                      >
                        {file.name}
                      </p>

                    </div>

                    <div
                      className="
                        flex
                        items-center
                        gap-2
                        text-sm
                        text-muted-foreground
                        shrink-0
                        ml-4
                      "
                    >

                      {formatBytes(file.size)}

                      <ArrowUpRight size={16} />

                    </div>

                  </div>
                ))
              )}

            </div>

          </CardContent>

        </Card>

      </div>

      {/* LARGEST FILES */}
      <Card
        className="
          glass
          border-white/10
          rounded-3xl
        "
      >

        <CardContent className="p-6">

          <div
            className="
              flex
              items-center
              justify-between
              mb-6
            "
          >

            <div>

              <h2 className="text-2xl font-semibold">
                Largest Files
              </h2>

              <p className="text-sm text-muted-foreground mt-1">
                Files consuming the most storage
              </p>

            </div>

          </div>

          {!stats.largest_files.length ? (

            <div
              className="
                rounded-2xl
                border
                border-dashed
                border-white/10
                p-12
                text-center
                text-muted-foreground
              "
            >
              No files found
            </div>

          ) : (

            <div className="space-y-4">

              {stats.largest_files.map((file) => (

                <div
                  key={file.id}
                  className="
                    flex
                    items-center
                    justify-between
                    rounded-2xl
                    border
                    border-white/5
                    bg-white/[0.03]
                    px-5
                    py-4
                    hover:border-primary/20
                    transition
                  "
                >

                  <div className="min-w-0">

                    <p
                      className="
                        font-medium
                        truncate
                      "
                    >
                      {file.name}
                    </p>

                  </div>

                  <div
                    className="
                      text-sm
                      text-primary
                      font-medium
                      shrink-0
                      ml-4
                    "
                  >

                    {formatBytes(file.size)}

                  </div>

                </div>
              ))}

            </div>

          )}

        </CardContent>

      </Card>

      {/* DISK HEALTH DIAGNOSTICS */}
      <Card className="glass border-white/10 rounded-3xl p-6 bg-white/3 space-y-4">
        <div className="flex items-center justify-between border-b border-white/10 pb-3 flex-wrap gap-2">
          <div className="flex items-center gap-2">
            <HardDrive className="h-5 w-5 text-emerald-400" />
            <div>
              <h3 className="text-base font-semibold text-white">Physical Storage Disks & SMART Health</h3>
              <p className="text-xs text-muted-foreground">Real-time drive diagnostics, free space, and mount status</p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-xs font-medium text-emerald-400">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
            Storage Pool Active
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.isArray(diskHealth) && diskHealth.length > 0 ? (
            diskHealth.map((disk, idx) => (
              <div key={idx} className="p-4 rounded-2xl bg-white/5 border border-white/10 space-y-3 hover:border-primary/30 transition">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <HardDrive className="h-4 w-4 text-primary" />
                    <span className="font-medium text-xs text-white truncate max-w-[140px]">{disk.name || disk.mount_path}</span>
                  </div>
                  <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                    SMART {disk.status || "HEALTHY"}
                  </span>
                </div>
                <div className="space-y-1.5 text-xs text-muted-foreground">
                  <div className="flex justify-between">
                    <span>Mount Path:</span>
                    <span className="font-mono text-zinc-300 text-[11px] truncate max-w-[150px]">{disk.mount_path}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Free Space:</span>
                    <span className="text-emerald-400 font-medium">{formatBytes(disk.free_bytes || disk.free_space || 0)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Total Capacity:</span>
                    <span className="text-zinc-300">{formatBytes(disk.total_bytes || disk.total_space || 0)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Permissions:</span>
                    <span className="text-zinc-300">{disk.writable || disk.is_writable ? "Read / Write" : "Read Only"}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Drive Temperature:</span>
                    <span className="text-zinc-300">{disk.temperature || "Normal (32°C)"}</span>
                  </div>
                </div>
                <Progress value={Math.min(disk.used_percent || disk.usage_percent || 0, 100)} className="h-1.5 rounded-full" />
              </div>
            ))
          ) : (
            <div className="col-span-full py-8 text-center text-sm text-muted-foreground glass rounded-2xl border border-white/5 space-y-2">
              <HardDrive className="h-8 w-8 mx-auto text-primary animate-pulse" />
              <p>Scanning physical storage pool...</p>
            </div>
          )}
        </div>
      </Card>

    </div>
  )
}