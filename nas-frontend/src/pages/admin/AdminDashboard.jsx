import { useEffect, useState, useRef } from "react"
import { useSearchParams } from "react-router-dom"
import {
  RefreshCw,
  UserPlus,
  LayoutDashboard,
  HardDrive,
  Users,
  Archive,
  Settings2,
  Server,
  Sparkles,
  FolderPlus,
  ArrowRight,
  CheckCircle2,
  AlertTriangle,
  Trash2,
  FolderSync,
  Database,
} from "lucide-react"
import { Card } from "@/components/ui/card"
import { useAdminStore } from "@/store/adminStore"
import { useAuthStore } from "@/store/authStore"
import AdminStats from "@/components/admin/AdminStats"
import UsersTable from "@/components/admin/UsersTable"
import DiskTable from "@/components/admin/DiskTable"
import BackupTable from "@/components/admin/BackupTable"
import StorageBar from "@/components/admin/StorageBar"
import AdminSettingsPanel from "@/components/admin/AdminSettingsPanel"
import AdminUserMappingsPanel from "@/components/admin/AdminUserMappingsPanel"
import AdminUserDatabasePanel from "@/components/admin/AdminUserDatabasePanel"
import { formatBytes } from "@/utils/formatters"
import { toast } from "sonner"

const TABS = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "storage", label: "Storage & Disks", icon: HardDrive },
  { id: "mappings", label: "User Maps & Sync", icon: FolderSync },
  { id: "user-db", label: "User Data & DB", icon: Database },
  { id: "users", label: "Users & Quotas", icon: Users },
  { id: "backups", label: "Backups", icon: Archive },
  { id: "settings", label: "Settings & AI Engine", icon: Settings2 },
]

export default function AdminDashboard() {
  const [searchParams, setSearchParams] = useSearchParams()
  const rawTab = searchParams.get("tab") || "overview"
  const activeTab = TABS.some((t) => t.id === rawTab) ? rawTab : "overview"
  const inspectedUserId = searchParams.get("userId")

  const setTab = (tabId, extra = {}) => {
    const next = tabId === "overview" ? {} : { tab: tabId, ...extra }
    setSearchParams(next)
  }

  const currentUser = useAuthStore((state) => state.user)

  const {
    users,
    disks,
    backups,
    dashboardStats,
    scannedDisks,
    userQuotas,
    systemSettings,
    hostPlatform,
    recommendedModels,
    ollamaStatus,

    loading,
    scanLoading,
    actionLoading,
    settingsSaving,
    ollamaLoading,
    pullingModel,
    testingOllama,
    maintenanceLoading,

    fetchAdminData,
    fetchQuotas,
    fetchSettings,
    checkOllamaStatus,
    scanDisks,
    disksCount,
    disksPageSize,
    disksTotalPages,

    deleteUser,
    updateUser,
    updateUserQuota,
    usersCount,
    usersPageSize,
    usersTotalPages,

    enableDisk,
    disableDisk,
    deleteDisk,
    createDisk,
    createUser,
    createBackup,
    downloadBackup,
    deleteBackup,
    runMaintenance,

    updateSettings,
    pullOllamaModel,
    testOllamaConnection,

    fetchUsersByPage,
    fetchDisksByPage,
    fetchBackupsByPage,
    backupsCount,
    backupsPageSize,
    backupsTotalPages,
  } = useAdminStore()

  const [usersPage, setUsersPage] = useState(1)
  const [disksPage, setDisksPage] = useState(1)
  const [backupsPage, setBackupsPage] = useState(1)

  const [userForm, setUserForm] = useState({
    username: "",
    email: "",
    password: "",
    is_staff: false,
    is_superuser: false,
  })

  const [manualDisk, setManualDisk] = useState({ mount_path: "", name: "" })
  const [addingManualDisk, setAddingManualDisk] = useState(false)
  const [addingMountPath, setAddingMountPath] = useState(null)
  const [backupForm, setBackupForm] = useState({
    backup_type: "USER",
    user_id: "",
    disk_id: "",
  })

  const initializedRef = useRef(false)

  useEffect(() => {
    if (initializedRef.current) return
    initializedRef.current = true
    Promise.all([
      fetchAdminData(),
      fetchQuotas(),
      scanDisks(),
      fetchSettings(),
      checkOllamaStatus(),
    ])
  }, [fetchAdminData, fetchQuotas, scanDisks, fetchSettings, checkOllamaStatus])

  const handleRefreshAll = async () => {
    await Promise.all([
      fetchUsersByPage(usersPage),
      fetchDisksByPage(disksPage),
      fetchBackupsByPage(backupsPage),
      fetchAdminData(),
      fetchQuotas(),
      scanDisks(),
      fetchSettings(),
      checkOllamaStatus(),
    ])
  }

  const handleCreateUser = async (e) => {
    e.preventDefault()
    if (!userForm.username.trim() || !userForm.email.trim() || !userForm.password.trim()) {
      toast.error("All fields are required")
      return
    }
    if (userForm.password.length < 8) {
      toast.error("Password must be at least 8 characters")
      return
    }
    const result = await createUser(userForm)
    if (result.success) {
      setUserForm({
        username: "",
        email: "",
        password: "",
        is_staff: false,
        is_superuser: false,
      })
    }
  }

  const handleManualDiskSubmit = async (e) => {
    e.preventDefault()
    if (!manualDisk.mount_path.trim()) {
      toast.error("Mount path is required")
      return
    }
    setAddingManualDisk(true)
    try {
      const res = await createDisk({
        mount_path: manualDisk.mount_path.trim(),
        ...(manualDisk.name.trim() ? { name: manualDisk.name.trim() } : {}),
      })
      if (res.success) {
        setManualDisk({ mount_path: "", name: "" })
      }
    } finally {
      setAddingManualDisk(false)
    }
  }

  const handleAddScannedDisk = async (disk) => {
    setAddingMountPath(disk.mount_path)
    try {
      await createDisk({ mount_path: disk.mount_path, name: disk.name })
    } finally {
      setAddingMountPath(null)
    }
  }

  const handleCreateBackupSubmit = async (e) => {
    e.preventDefault()
    if (backupForm.backup_type === "USER") {
      const targetUserId = backupForm.user_id || users[0]?.id
      if (!targetUserId) {
        toast.error("Select a user to backup")
        return
      }
      await createBackup({ backup_type: "USER", user_id: Number(targetUserId) })
    } else {
      const targetDiskId = backupForm.disk_id || disks[0]?.id
      if (!targetDiskId) {
        toast.error("Select a disk to backup")
        return
      }
      await createBackup({ backup_type: "DISK", disk_id: targetDiskId })
    }
  }

  if (loading && users.length === 0 && disks.length === 0) {
    return (
      <div className="h-[80vh] flex items-center justify-center">
        <div className="animate-spin rounded-full h-14 w-14 border-b-2 border-primary" />
      </div>
    )
  }

  return (
    <div className="space-y-6 pb-20">
      {/* HEADER */}
      <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary/10 px-3.5 py-1 text-xs font-medium text-primary mb-2.5">
            NAS CONTROL CENTER
          </div>
          <h1 className="text-3xl md:text-4xl font-black tracking-tight">
            Admin Dashboard
          </h1>
          <p className="text-muted-foreground mt-1 text-sm max-w-2xl">
            Manage storage pools, accounts & quotas, point-in-time backups, and local Ollama AI engines.
          </p>
        </div>

        <button
          type="button"
          disabled={loading || scanLoading}
          onClick={handleRefreshAll}
          className="h-11 px-5 rounded-2xl glass border border-white/10 hover:border-primary/30 transition flex items-center justify-center gap-2 text-sm font-medium self-start xl:self-auto"
        >
          <RefreshCw size={16} className={loading || scanLoading ? "animate-spin" : ""} />
          {loading || scanLoading ? "Refreshing..." : "Refresh All"}
        </button>
      </div>

      {/* CLEAN NAVIGATION TABS */}
      <div className="flex items-center gap-1.5 p-1.5 rounded-2xl bg-white/[0.04] border border-white/10 overflow-x-auto">
        {TABS.map((tab) => {
          const Icon = tab.icon
          const active = activeTab === tab.id
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setTab(tab.id)}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-medium transition whitespace-nowrap ${
                active
                  ? "bg-primary text-primary-foreground shadow-md"
                  : "text-muted-foreground hover:text-foreground hover:bg-white/5"
              }`}
            >
              <Icon size={16} />
              {tab.label}
              {tab.id === "storage" && (
                <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-black/20">
                  {disksCount}
                </span>
              )}
              {tab.id === "users" && (
                <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-black/20">
                  {usersCount}
                </span>
              )}
              {tab.id === "backups" && (
                <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-black/20">
                  {backupsCount}
                </span>
              )}
            </button>
          )
        })}
      </div>

      {/* TAB 1: OVERVIEW */}
      {activeTab === "overview" && (
        <div className="space-y-6">
          <AdminStats stats={dashboardStats} />

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* AI Engine Summary Card */}
            <Card className="glass border-white/10 rounded-3xl p-6 flex flex-col justify-between gap-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="h-11 w-11 rounded-2xl bg-purple-500/15 border border-purple-500/25 flex items-center justify-center">
                    <Sparkles className="h-5 w-5 text-purple-300" />
                  </div>
                  <div>
                    <h2 className="text-lg font-bold">Local AI Engine</h2>
                    <p className="text-xs text-muted-foreground">
                      Mode:{" "}
                      <span className="font-medium text-foreground">
                        {systemSettings?.ai_engine === "local_nlp"
                          ? "Salience NLP (Zero-Dependency)"
                          : `Ollama (${systemSettings?.ollama_model || "llama3.2:1b"})`}
                      </span>
                    </p>
                  </div>
                </div>

                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium border ${
                    ollamaStatus?.connected
                      ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/30"
                      : "bg-amber-500/10 text-amber-300 border-amber-500/30"
                  }`}
                >
                  {ollamaStatus?.connected ? (
                    <CheckCircle2 size={12} />
                  ) : (
                    <AlertTriangle size={12} />
                  )}
                  {ollamaStatus?.connected ? "Ollama Online" : "NLP Fallback"}
                </span>
              </div>

              <div className="text-xs text-muted-foreground space-y-1 bg-white/[0.02] border border-white/10 rounded-2xl p-3.5">
                <div>Endpoint: <span className="font-mono text-foreground">{systemSettings?.ollama_base_url || "http://127.0.0.1:11434"}</span></div>
                <div>Vision OCR Model: <span className="font-mono text-foreground">{systemSettings?.ollama_vision_model || "Tesseract / None"}</span></div>
                <div>Pulled Ollama Models: <span className="text-foreground">{ollamaStatus?.model_names?.length || 0}</span></div>
              </div>

              <button
                type="button"
                onClick={() => setTab("settings")}
                className="w-full h-10 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-medium flex items-center justify-center gap-2 transition"
              >
                Configure Ollama & Small Models
                <ArrowRight size={14} />
              </button>
            </Card>

            {/* Host Platform & Storage Pool Overview */}
            <Card className="glass border-white/10 rounded-3xl p-6 flex flex-col justify-between gap-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="h-11 w-11 rounded-2xl bg-primary/10 border border-primary/20 flex items-center justify-center">
                    <Server className="h-5 w-5 text-primary" />
                  </div>
                  <div>
                    <h2 className="text-lg font-bold">Host & Storage Summary</h2>
                    <p className="text-xs text-muted-foreground">
                      {hostPlatform
                        ? `${hostPlatform.os} (${hostPlatform.machine}) • ${hostPlatform.hostname}`
                        : "Cross-platform host environment"}
                    </p>
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-full text-[11px] bg-white/5 border border-white/10">
                  {disks.length} Pools
                </span>
              </div>

              <div className="space-y-3">
                {disks.length === 0 ? (
                  <p className="text-xs text-muted-foreground py-4 text-center border border-dashed border-white/10 rounded-2xl">
                    No active storage pools found.
                  </p>
                ) : (
                  disks.slice(0, 2).map((d) => (
                    <div key={d.id} className="space-y-1.5">
                      <div className="flex justify-between text-xs">
                        <span className="font-medium truncate">{d.name}</span>
                        <span className="text-muted-foreground">
                          {formatBytes(d.nas_used_space)} NAS / {formatBytes(d.total_space)}
                        </span>
                      </div>
                      <StorageBar used={d.nas_used_space} total={d.total_space} />
                    </div>
                  ))
                )}
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setTab("storage")}
                  className="h-10 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-medium flex items-center justify-center gap-1.5 transition"
                >
                  Manage Disks
                  <ArrowRight size={13} />
                </button>
                <button
                  type="button"
                  onClick={() => setTab("users")}
                  className="h-10 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-medium flex items-center justify-center gap-1.5 transition"
                >
                  Manage Users
                  <ArrowRight size={13} />
                </button>
              </div>
            </Card>
          </div>
        </div>
      )}

      {/* TAB 2: STORAGE & DISKS */}
      {activeTab === "storage" && (
        <div className="grid grid-cols-1 2xl:grid-cols-[1.5fr_400px] gap-6 items-start">
          <div className="min-w-0">
            <DiskTable
              disks={disks}
              count={disksCount}
              pageSize={disksPageSize}
              totalPages={disksTotalPages}
              currentPage={disksPage}
              onPageChange={(page) => {
                setDisksPage(page)
                fetchDisksByPage(page)
              }}
              onEnable={enableDisk}
              onDisable={disableDisk}
              onDelete={deleteDisk}
            />
          </div>

          <div className="space-y-6">
            {/* Host Volume Scanner */}
            <Card className="glass border-white/10 rounded-3xl p-6">
              <div className="flex items-center justify-between mb-5">
                <div>
                  <h2 className="text-lg font-bold">Detected Host Volumes</h2>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Cross-platform disk & mount scanner
                  </p>
                </div>
                <button
                  type="button"
                  onClick={scanDisks}
                  disabled={scanLoading}
                  className="h-9 px-3.5 rounded-xl bg-white/5 border border-white/10 hover:bg-white/10 text-xs font-medium"
                >
                  {scanLoading ? "Scanning..." : "Scan"}
                </button>
              </div>

              <div className="space-y-3">
                {!scanLoading && scannedDisks.length === 0 && (
                  <div className="text-center py-8 text-xs text-muted-foreground">
                    No writable volumes detected
                  </div>
                )}

                {scannedDisks.map((disk) => {
                  const alreadyAdded = disks.some((d) => d.mount_path === disk.mount_path)
                  return (
                    <div
                      key={disk.mount_path}
                      className="rounded-2xl border border-white/10 bg-white/[0.02] p-4 space-y-2.5"
                    >
                      <div>
                        <h3 className="font-semibold text-sm">{disk.name}</h3>
                        <p className="text-[11px] font-mono text-muted-foreground mt-0.5 break-all">
                          {disk.mount_path}
                        </p>
                      </div>
                      <div className="text-xs text-muted-foreground">
                        Free: {formatBytes(disk.free_space)} / {formatBytes(disk.total_space)}
                      </div>
                      <button
                        type="button"
                        disabled={alreadyAdded || addingMountPath === disk.mount_path}
                        onClick={() => handleAddScannedDisk(disk)}
                        className={`w-full h-10 rounded-xl text-xs font-medium transition ${
                          alreadyAdded || addingMountPath === disk.mount_path
                            ? "bg-white/5 text-muted-foreground cursor-not-allowed"
                            : "bg-primary text-primary-foreground hover:opacity-90"
                        }`}
                      >
                        {alreadyAdded
                          ? "Already Added"
                          : addingMountPath === disk.mount_path
                          ? "Mounting Pool..."
                          : "Add Storage Pool"}
                      </button>
                    </div>
                  )
                })}
              </div>
            </Card>

            {/* Manual Custom Mount Path (Linux/Windows/Docker volumes) */}
            <Card className="glass border-white/10 rounded-3xl p-6">
              <div className="flex items-center gap-3 mb-4">
                <div className="h-10 w-10 rounded-2xl bg-primary/10 border border-primary/20 flex items-center justify-center">
                  <FolderPlus className="h-5 w-5 text-primary" />
                </div>
                <div>
                  <h2 className="text-base font-bold">Mount Custom Directory</h2>
                  <p className="text-xs text-muted-foreground">
                    Linux (/mnt/nas) or Windows (D:\NAS)
                  </p>
                </div>
              </div>

              <form onSubmit={handleManualDiskSubmit} className="space-y-3">
                <input
                  type="text"
                  placeholder="Absolute writable path e.g. /mnt/data"
                  value={manualDisk.mount_path}
                  onChange={(e) => setManualDisk({ ...manualDisk, mount_path: e.target.value })}
                  className="w-full h-10 rounded-xl bg-white/5 border border-white/10 px-3 text-xs font-mono outline-none focus:border-primary/40"
                />
                <input
                  type="text"
                  placeholder="Optional friendly name"
                  value={manualDisk.name}
                  onChange={(e) => setManualDisk({ ...manualDisk, name: e.target.value })}
                  className="w-full h-10 rounded-xl bg-white/5 border border-white/10 px-3 text-xs outline-none focus:border-primary/40"
                />
                <button
                  type="submit"
                  disabled={addingManualDisk}
                  className="w-full h-10 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 text-xs font-semibold transition disabled:opacity-50"
                >
                  {addingManualDisk ? "Mounting..." : "Mount Custom Path"}
                </button>
              </form>
            </Card>
          </div>
        </div>
      )}

      {/* TAB 3: USER DATA & DATABASE INSPECTOR */}
      {activeTab === "user-db" && (
        <AdminUserDatabasePanel
          initialUserId={inspectedUserId}
          onOpenMappings={(uid) => setTab("mappings", { userId: String(uid) })}
        />
      )}

      {/* TAB 4: USERS & QUOTAS */}
      {activeTab === "users" && (
        <div className="grid grid-cols-1 2xl:grid-cols-[1.5fr_380px] gap-6 items-start">
          <div className="min-w-0">
            <UsersTable
              users={users}
              count={usersCount}
              pageSize={usersPageSize}
              totalPages={usersTotalPages}
              currentPage={usersPage}
              onPageChange={(page) => {
                setUsersPage(page)
                fetchUsersByPage(page)
              }}
              onDelete={deleteUser}
              onToggleAdmin={(user) => updateUser(user.id, { is_staff: !user.is_staff })}
              onToggleActive={(user) => updateUser(user.id, { is_active: !user.is_active })}
              userQuotas={userQuotas}
              onUpdateQuota={updateUserQuota}
              onInspectDatabase={(user) => setTab("user-db", { userId: String(user.id) })}
              currentUserId={currentUser?.id}
            />
          </div>

          <Card className="glass border-white/10 rounded-3xl p-6">
            <div className="flex items-center gap-3 mb-5">
              <div className="h-11 w-11 rounded-2xl bg-primary/10 border border-primary/20 flex items-center justify-center">
                <UserPlus className="h-5 w-5 text-primary" />
              </div>
              <div>
                <h2 className="text-lg font-bold">Create Account</h2>
                <p className="text-xs text-muted-foreground">Provision a new NAS user</p>
              </div>
            </div>

            <form onSubmit={handleCreateUser} className="space-y-3.5">
              <input
                type="text"
                placeholder="Username"
                disabled={actionLoading}
                value={userForm.username}
                onChange={(e) => setUserForm({ ...userForm, username: e.target.value })}
                className="w-full h-11 rounded-xl bg-white/5 border border-white/10 px-3.5 text-sm outline-none focus:border-primary/40"
              />
              <input
                type="email"
                placeholder="Email address"
                disabled={actionLoading}
                value={userForm.email}
                onChange={(e) => setUserForm({ ...userForm, email: e.target.value })}
                className="w-full h-11 rounded-xl bg-white/5 border border-white/10 px-3.5 text-sm outline-none focus:border-primary/40"
              />
              <input
                type="password"
                placeholder="Password (min 8 chars)"
                disabled={actionLoading}
                value={userForm.password}
                onChange={(e) => setUserForm({ ...userForm, password: e.target.value })}
                className="w-full h-11 rounded-xl bg-white/5 border border-white/10 px-3.5 text-sm outline-none focus:border-primary/40"
              />

              <label className="flex items-center gap-2.5 text-xs text-muted-foreground cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={userForm.is_staff}
                  disabled={actionLoading}
                  onChange={(e) => setUserForm({ ...userForm, is_staff: e.target.checked })}
                />
                Grant administrator privileges
              </label>

              <button
                type="submit"
                disabled={actionLoading}
                className="w-full h-11 rounded-xl bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90 transition"
              >
                {actionLoading ? "Creating..." : "Create User"}
              </button>
            </form>
          </Card>
        </div>
      )}

      {/* TAB 4: BACKUPS */}
      {activeTab === "backups" && (
        <div className="grid grid-cols-1 2xl:grid-cols-[1.5fr_380px] gap-6 items-start">
          <div className="min-w-0">
            <BackupTable
              backups={backups}
              count={backupsCount}
              pageSize={backupsPageSize}
              totalPages={backupsTotalPages}
              currentPage={backupsPage}
              onDownload={downloadBackup}
              onDelete={deleteBackup}
              onPageChange={(page) => {
                setBackupsPage(page)
                fetchBackupsByPage(page)
              }}
            />
          </div>

          <div className="space-y-6">
          <Card className="glass border-white/10 rounded-3xl p-6">
            <div className="flex items-center gap-3 mb-5">
              <div className="h-11 w-11 rounded-2xl bg-primary/10 border border-primary/20 flex items-center justify-center">
                <Archive className="h-5 w-5 text-primary" />
              </div>
              <div>
                <h2 className="text-lg font-bold">Create Snapshot</h2>
                <p className="text-xs text-muted-foreground">Archive user vault or full disk</p>
              </div>
            </div>

            <form onSubmit={handleCreateBackupSubmit} className="space-y-4">
              <div>
                <label className="text-xs text-muted-foreground block mb-1.5">Backup Scope</label>
                <div className="grid grid-cols-2 gap-2">
                  {["USER", "DISK"].map((type) => (
                    <button
                      key={type}
                      type="button"
                      onClick={() => setBackupForm({ ...backupForm, backup_type: type })}
                      className={`h-10 rounded-xl text-xs font-semibold border transition ${
                        backupForm.backup_type === type
                          ? "bg-primary text-primary-foreground border-primary"
                          : "bg-white/5 border-white/10 text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {type === "USER" ? "User Data" : "Entire Disk"}
                    </button>
                  ))}
                </div>
              </div>

              {backupForm.backup_type === "USER" ? (
                <div>
                  <label className="text-xs text-muted-foreground block mb-1.5">Target User</label>
                  <select
                    value={backupForm.user_id || users[0]?.id || ""}
                    onChange={(e) => setBackupForm({ ...backupForm, user_id: e.target.value })}
                    className="w-full h-11 rounded-xl bg-background border border-white/15 px-3 text-sm outline-none"
                  >
                    {users.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.username} ({u.email})
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div>
                  <label className="text-xs text-muted-foreground block mb-1.5">Target Disk</label>
                  <select
                    value={backupForm.disk_id || disks[0]?.id || ""}
                    onChange={(e) => setBackupForm({ ...backupForm, disk_id: e.target.value })}
                    className="w-full h-11 rounded-xl bg-background border border-white/15 px-3 text-sm outline-none"
                  >
                    {disks.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <button
                type="submit"
                disabled={actionLoading}
                className="w-full h-11 rounded-xl bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90 transition"
              >
                {actionLoading ? "Creating Backup..." : "Run Backup Archive"}
              </button>
            </form>
          </Card>

          <Card className="glass border-white/10 rounded-3xl p-6 space-y-4">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-2xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center">
                <Trash2 className="h-5 w-5 text-amber-400" />
              </div>
              <div>
                <h2 className="text-base font-bold">System Maintenance</h2>
                <p className="text-xs text-muted-foreground">Purge expired recycle bins and stale chunks</p>
              </div>
            </div>

            <div className="space-y-2">
              <button
                type="button"
                disabled={maintenanceLoading}
                onClick={() => runMaintenance("cleanup_uploads")}
                className="w-full h-10 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-medium transition disabled:opacity-50"
              >
                {maintenanceLoading ? "Running..." : "Clean Stale Temp Uploads"}
              </button>
              <button
                type="button"
                disabled={maintenanceLoading}
                onClick={() => runMaintenance("cleanup_trash")}
                className="w-full h-10 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/25 text-amber-300 text-xs font-medium transition disabled:opacity-50"
              >
                {maintenanceLoading ? "Running..." : "Purge Expired Trash Now"}
              </button>
            </div>
          </Card>
          </div>
        </div>
      )}

      {/* TAB 6: USER STORAGE MAPPINGS & DIRECT HDD SYNC */}
      {activeTab === "mappings" && (
        <AdminUserMappingsPanel
          initialUserId={inspectedUserId}
          onOpenDatabase={(uid) => setTab("user-db", { userId: String(uid) })}
        />
      )}

      {/* TAB 5: SETTINGS & AI ENGINE SETUP */}
      {activeTab === "settings" && (
        <AdminSettingsPanel
          systemSettings={systemSettings}
          hostPlatform={hostPlatform}
          recommendedModels={recommendedModels}
          ollamaStatus={ollamaStatus}
          settingsSaving={settingsSaving}
          ollamaLoading={ollamaLoading}
          pullingModel={pullingModel}
          testingOllama={testingOllama}
          onSaveSettings={updateSettings}
          onCheckOllama={checkOllamaStatus}
          onPullModel={pullOllamaModel}
          onTestOllama={testOllamaConnection}
        />
      )}
    </div>
  )
}
