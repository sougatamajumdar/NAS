import { useState, useEffect, useMemo } from "react"
import {
  Database,
  FolderOpen,
  FolderPlus,
  File as FileIcon,
  Search,
  RefreshCw,
  Download,
  Eye,
  Trash2,
  RotateCcw,
  ArrowRightLeft,
  ChevronRight,
  Copy,
  Check,
  HardDrive,
  Star,
  AlertTriangle,
  Loader2,
  Sparkles,
  FolderTree,
  List,
  X,
  User as UserIcon,
  Wrench,
  Pencil,
  FolderSync,
} from "lucide-react"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { useAdminStore } from "@/store/adminStore"
import { formatBytes } from "@/utils/formatters"
import { copyToClipboard } from "@/utils/clipboard"
import Pagination from "../common/Pagination.jsx"
import { toast } from "sonner"

const FILTER_OPTIONS = [
  { id: "all", label: "Active" },
  { id: "files", label: "Files" },
  { id: "folders", label: "Folders" },
  { id: "starred", label: "Starred" },
  { id: "trash", label: "Trash" },
  { id: "orphans", label: "Missing on HDD" },
]

export default function AdminUserDatabasePanel({ initialUserId = null, onOpenMappings = null }) {
  const {
    users,
    userQuotas,
    userDatabaseData,
    userDatabaseLoading,
    fetchUserDatabase,
    downloadAdminUserFile,
    manipulateMapping,
  } = useAdminStore()

  const [userSearch, setUserSearch] = useState("")
  const [selectedUserId, setSelectedUserId] = useState(
    initialUserId ? Number(initialUserId) : null
  )
  const [viewMode, setViewMode] = useState("tree") // 'tree' | 'all'
  const [parentId, setParentId] = useState(null)
  const [filterBy, setFilterBy] = useState("all")
  const [searchQuery, setSearchQuery] = useState("")
  const [page, setPage] = useState(1)

  const [copiedPath, setCopiedPath] = useState(null)
  const [busyNodeId, setBusyNodeId] = useState(null)
  const [repairingTree, setRepairingTree] = useState(false)
  const [transferTargets, setTransferTargets] = useState({})
  const [moveFolderTargets, setMoveFolderTargets] = useState({})
  const [movePhysicalOnTransfer, setMovePhysicalOnTransfer] = useState(true)
  const [newFolderName, setNewFolderName] = useState("")
  const [creatingFolder, setCreatingFolder] = useState(false)
  const [inspectedNode, setInspectedNode] = useState(null)

  useEffect(() => {
    if (initialUserId) {
      setSelectedUserId(Number(initialUserId))
      setParentId(null)
      setPage(1)
    }
  }, [initialUserId])

  useEffect(() => {
    if (!selectedUserId && users.length > 0) {
      setSelectedUserId(users[0].id)
    }
  }, [users, selectedUserId])

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase()
    if (!q) return users
    return users.filter(
      (u) =>
        u.username?.toLowerCase().includes(q) ||
        u.email?.toLowerCase().includes(q)
    )
  }, [users, userSearch])

  const activeUser = useMemo(() => {
    if (!users.length) return null
    return users.find((u) => u.id === selectedUserId) || users[0]
  }, [users, selectedUserId])

  useEffect(() => {
    if (!activeUser?.id) return
    fetchUserDatabase(activeUser.id, {
      view_mode: viewMode,
      parent_id: viewMode === "tree" ? parentId : null,
      filter: filterBy,
      q: searchQuery,
      page,
      page_size: 100,
    })
  }, [activeUser?.id, viewMode, parentId, filterBy, searchQuery, page, fetchUserDatabase])

  const reloadCurrent = () => {
    if (!activeUser?.id) return
    fetchUserDatabase(activeUser.id, {
      view_mode: viewMode,
      parent_id: viewMode === "tree" ? parentId : null,
      filter: filterBy,
      q: searchQuery,
      page,
      page_size: 100,
    })
  }

  const handleCopy = async (text) => {
    const ok = await copyToClipboard(text)
    if (ok) {
      setCopiedPath(text)
      toast.success("Copied to clipboard")
      setTimeout(() => setCopiedPath(null), 1800)
    }
  }

  const handleAction = async (nodeId, actionPayload) => {
    setBusyNodeId(nodeId)
    try {
      const res = await manipulateMapping({ node_id: nodeId, ...actionPayload })
      if (res.success) {
        reloadCurrent()
        if (inspectedNode?.id === nodeId) {
          setInspectedNode(null)
        }
      }
    } finally {
      setBusyNodeId(null)
    }
  }

  const handleRepairTree = async () => {
    if (!activeUser?.id) return
    setRepairingTree(true)
    try {
      const res = await manipulateMapping({
        action: "repair_user_tree",
        user_id: activeUser.id,
      })
      if (res.success) {
        const count = res.data?.result?.repaired_count ?? 0
        toast.success(
          count > 0
            ? `Repaired ${count} unlinked items to Drive Root`
            : "All Drive folder links are already healthy"
        )
        setParentId(null)
        reloadCurrent()
      }
    } finally {
      setRepairingTree(false)
    }
  }

  const handleCreateDriveFolder = async (e) => {
    e.preventDefault()
    if (!activeUser?.id || !newFolderName.trim()) return
    setCreatingFolder(true)
    try {
      const res = await manipulateMapping({
        action: "create_user_folder",
        user_id: activeUser.id,
        name: newFolderName.trim(),
        target_parent_id: viewMode === "tree" ? parentId : null,
      })
      if (res.success) {
        setNewFolderName("")
        reloadCurrent()
      }
    } finally {
      setCreatingFolder(false)
    }
  }

  const handleRenameNode = async (node) => {
    const proposed = window.prompt(`Rename '${node.name}' to:`, node.name)
    if (!proposed || !proposed.trim() || proposed.trim() === node.name) return
    await handleAction(node.id, { action: "rename_node", new_name: proposed.trim() })
  }

  const dbUser = userDatabaseData?.user || activeUser
  const stats = userDatabaseData?.stats || {}
  const quota = userDatabaseData?.quota || (activeUser ? userQuotas[activeUser.id] : null)
  const mappings = userDatabaseData?.mappings || []
  const breadcrumbs = userDatabaseData?.breadcrumbs || []
  const availableFolders = userDatabaseData?.folders || []
  const nodes = userDatabaseData?.nodes || []
  const pagination = userDatabaseData?.pagination || {
    page: 1,
    total_pages: 1,
    total_items: nodes.length,
    page_size: 100,
  }

  return (
    <div className="grid grid-cols-1 xl:grid-cols-[320px_1fr] gap-6 items-start">
      {/* LEFT: SELECT USER */}
      <Card className="glass border-white/10 rounded-3xl p-5 space-y-4">
        <div>
          <h2 className="text-lg font-bold flex items-center gap-2">
            <Database className="h-5 w-5 text-primary" />
            Select User Account
          </h2>
          <p className="text-xs text-muted-foreground">
            Choose any user to inspect their complete NAS database
          </p>
        </div>

        <div className="relative">
          <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
          <Input
            value={userSearch}
            onChange={(e) => setUserSearch(e.target.value)}
            placeholder="Search username or email..."
            className="h-9 pl-8 glass bg-white/5 border-white/10 text-xs"
          />
        </div>

        <div className="space-y-2 max-h-[640px] overflow-y-auto pr-1">
          {filteredUsers.length === 0 ? (
            <div className="py-8 text-center text-xs text-muted-foreground">
              No matching users found
            </div>
          ) : (
            filteredUsers.map((u) => {
              const q = userQuotas[u.id]
              const isSelected = activeUser?.id === u.id
              return (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => {
                    setSelectedUserId(u.id)
                    setParentId(null)
                    setPage(1)
                    setInspectedNode(null)
                  }}
                  className={`w-full text-left p-3.5 rounded-2xl border transition space-y-1.5 ${
                    isSelected
                      ? "bg-primary/15 border-primary/50 shadow-md"
                      : "bg-white/[0.02] border-white/10 hover:bg-white/[0.05]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="h-7 w-7 rounded-full bg-white/10 flex items-center justify-center shrink-0">
                        <UserIcon className="h-3.5 w-3.5 text-primary" />
                      </div>
                      <div className="min-w-0">
                        <p className="font-semibold text-sm truncate">{u.username}</p>
                        <p className="text-[11px] text-muted-foreground truncate">{u.email}</p>
                      </div>
                    </div>
                    {u.is_staff && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30 shrink-0">
                        Admin
                      </span>
                    )}
                  </div>

                  {q && (
                    <div className="text-[10px] text-muted-foreground flex items-center justify-between pt-1">
                      <span>{formatBytes(q.used_bytes)} used</span>
                      <span>
                        {q.usage_percentage ?? 0}% of {formatBytes(q.max_bytes)}
                      </span>
                    </div>
                  )}
                </button>
              )
            })
          )}
        </div>
      </Card>

      {/* RIGHT: SELECTED USER DATABASE EXPLORER */}
      <div className="space-y-5 min-w-0">
        {!activeUser ? (
          <Card className="glass border-white/10 rounded-3xl p-12 text-center text-muted-foreground">
            Select a user on the left to browse their folders, files, trash, AI tags, and HDD paths.
          </Card>
        ) : (
          <>
            {/* USER SUMMARY & MAPPED HDD PATHS */}
            <Card className="glass border-white/10 rounded-3xl p-5 sm:p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-xl font-bold">{dbUser?.username}&apos;s Database</h2>
                    <span
                      className={`text-[10px] px-2 py-0.5 rounded-full ${
                        dbUser?.is_active
                          ? "bg-emerald-500/15 text-emerald-400"
                          : "bg-red-500/15 text-red-400"
                      }`}
                    >
                      {dbUser?.is_active ? "Active Account" : "Disabled"}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {dbUser?.email}
                    {quota
                      ? ` • Quota ${formatBytes(quota.used_bytes)} / ${formatBytes(quota.max_bytes)} (${quota.usage_percentage ?? 0}%)`
                      : ""}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {onOpenMappings && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => onOpenMappings(activeUser.id)}
                      className="glass border-white/10 text-xs"
                    >
                      <FolderSync className="h-3.5 w-3.5 mr-1.5" />
                      User Maps &amp; Sync
                    </Button>
                  )}

                  <Button
                    size="sm"
                    variant={(stats.unlinked_parent_count ?? 0) > 0 ? "default" : "outline"}
                    disabled={repairingTree}
                    onClick={handleRepairTree}
                    className="text-xs glass border-white/10"
                    title="Repair any unlinked or orphaned parent pointers so all files show in Folder Tree & User Drive"
                  >
                    <Wrench className={`h-3.5 w-3.5 mr-1.5 ${repairingTree ? "animate-spin" : ""}`} />
                    {(stats.unlinked_parent_count ?? 0) > 0
                      ? `Repair Tree Links (${stats.unlinked_parent_count})`
                      : "Verify Tree Links"}
                  </Button>

                  <Button
                    size="sm"
                    variant="outline"
                    disabled={userDatabaseLoading}
                    onClick={reloadCurrent}
                    className="glass border-white/10 text-xs"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 mr-1.5 ${userDatabaseLoading ? "animate-spin" : ""}`}
                    />
                    Refresh
                  </Button>
                </div>
              </div>

              {/* STATS GRID */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs">
                <div className="p-3 rounded-2xl bg-white/[0.03] border border-white/10">
                  <p className="text-[11px] text-muted-foreground">Active Files</p>
                  <p className="font-bold text-sm mt-0.5">
                    {stats.active_files ?? 0}{" "}
                    <span className="font-normal text-muted-foreground">
                      ({formatBytes(stats.active_bytes ?? 0)})
                    </span>
                  </p>
                </div>
                <div className="p-3 rounded-2xl bg-white/[0.03] border border-white/10">
                  <p className="text-[11px] text-muted-foreground">Active Folders</p>
                  <p className="font-bold text-sm mt-0.5">{stats.active_folders ?? 0}</p>
                </div>
                <div className="p-3 rounded-2xl bg-white/[0.03] border border-white/10">
                  <p className="text-[11px] text-muted-foreground">Recycle Bin</p>
                  <p className="font-bold text-sm mt-0.5 text-amber-300">
                    {(stats.trashed_files ?? 0) + (stats.trashed_folders ?? 0)}{" "}
                    <span className="font-normal text-muted-foreground">
                      ({formatBytes(stats.trashed_bytes ?? 0)})
                    </span>
                  </p>
                </div>
                <div className="p-3 rounded-2xl bg-white/[0.03] border border-white/10">
                  <p className="text-[11px] text-muted-foreground">Starred</p>
                  <p className="font-bold text-sm mt-0.5">{stats.starred_count ?? 0}</p>
                </div>
                <div className="p-3 rounded-2xl bg-white/[0.03] border border-white/10">
                  <p className="text-[11px] text-muted-foreground">Orphaned DB</p>
                  <p
                    className={`font-bold text-sm mt-0.5 ${
                      (stats.orphaned_files ?? 0) > 0 ? "text-red-400" : ""
                    }`}
                  >
                    {stats.orphaned_files ?? 0}
                  </p>
                </div>
              </div>

              {/* MAPPED HDD PATHS */}
              {mappings.length > 0 && (
                <div className="space-y-1.5 pt-1">
                  <p className="text-[11px] text-muted-foreground font-medium">
                    Mapped Physical HDD Paths
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {mappings.map((m) => (
                      <div
                        key={m.mapping_id}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-black/25 border border-white/10 text-[11px] font-mono max-w-full"
                      >
                        <HardDrive className="h-3 w-3 text-primary shrink-0" />
                        <span className="text-muted-foreground shrink-0">{m.disk_name}:</span>
                        <span className="truncate">{m.storage_path}</span>
                        <button
                          type="button"
                          onClick={() => handleCopy(m.storage_path)}
                          className="p-0.5 hover:text-primary shrink-0"
                          title="Copy HDD path"
                        >
                          {copiedPath === m.storage_path ? (
                            <Check className="h-3 w-3 text-emerald-400" />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </Card>

            {/* CONTROLS & RECORDS LIST */}
            <Card className="glass border-white/10 rounded-3xl p-5 sm:p-6 space-y-4">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                {/* VIEW MODE TOGGLE & FILTERS */}
                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex rounded-xl bg-white/5 border border-white/10 p-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        setViewMode("tree")
                        setPage(1)
                      }}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                        viewMode === "tree"
                          ? "bg-primary text-primary-foreground shadow"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      <FolderTree className="h-3.5 w-3.5" />
                      Folder Tree
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setViewMode("all")
                        setPage(1)
                      }}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                        viewMode === "all"
                          ? "bg-primary text-primary-foreground shadow"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      <List className="h-3.5 w-3.5" />
                      All DB Records
                    </button>
                  </div>

                  <div className="flex flex-wrap gap-1">
                    {FILTER_OPTIONS.map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => {
                          setFilterBy(f.id)
                          setPage(1)
                        }}
                        className={`px-2.5 py-1.5 rounded-xl text-[11px] font-medium border transition ${
                          filterBy === f.id
                            ? "bg-primary/20 border-primary/50 text-primary"
                            : "bg-white/[0.03] border-white/10 text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* SEARCH */}
                <div className="relative w-full lg:w-64 shrink-0">
                  <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                  <Input
                    value={searchQuery}
                    onChange={(e) => {
                      setSearchQuery(e.target.value)
                      setPage(1)
                    }}
                    placeholder="Filter name, path, tags, summary..."
                    className="h-9 pl-8 glass bg-white/5 border-white/10 text-xs"
                  />
                </div>
              </div>

              {/* TRANSFER POLICY + QUICK CREATE DRIVE FOLDER */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-3.5 py-2.5 rounded-2xl bg-white/[0.03] border border-white/10 text-xs">
                <label className="flex items-center gap-2 text-muted-foreground cursor-pointer">
                  <input
                    type="checkbox"
                    checked={movePhysicalOnTransfer}
                    onChange={(e) => setMovePhysicalOnTransfer(e.target.checked)}
                  />
                  Relocate physical HDD file into destination user&apos;s mapped folder when transferring ownership
                </label>

                <form onSubmit={handleCreateDriveFolder} className="flex items-center gap-1.5 shrink-0">
                  <Input
                    value={newFolderName}
                    onChange={(e) => setNewFolderName(e.target.value)}
                    placeholder="New Drive folder..."
                    className="h-8 w-40 glass bg-white/5 border-white/10 text-xs"
                  />
                  <Button
                    type="submit"
                    size="sm"
                    variant="outline"
                    disabled={!newFolderName.trim() || creatingFolder}
                    className="h-8 px-2.5 text-xs glass border-white/10"
                  >
                    <FolderPlus className="h-3.5 w-3.5 mr-1" />
                    Add Folder
                  </Button>
                </form>
              </div>

              {/* BREADCRUMBS IN TREE MODE */}
              {viewMode === "tree" &&
                !["trash", "orphans", "starred"].includes(filterBy) &&
                !searchQuery.trim() && (
                  <div className="flex items-center gap-1 flex-wrap text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setParentId(null)
                        setPage(1)
                      }}
                      className={`px-2.5 py-1 rounded-lg font-medium ${
                        !parentId ? "bg-primary/20 text-primary" : "bg-white/5 hover:bg-white/10"
                      }`}
                    >
                      Drive Root
                    </button>
                    {breadcrumbs.map((bc) => (
                      <div key={bc.id} className="flex items-center gap-1">
                        <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />
                        <button
                          type="button"
                          onClick={() => {
                            setParentId(bc.id)
                            setPage(1)
                          }}
                          className={`px-2.5 py-1 rounded-lg font-medium ${
                            parentId === bc.id
                              ? "bg-primary/20 text-primary"
                              : "bg-white/5 hover:bg-white/10"
                          }`}
                        >
                          {bc.name}
                        </button>
                      </div>
                    ))}
                  </div>
                )}

              {/* RECORDS LIST */}
              {userDatabaseLoading ? (
                <div className="py-12 flex items-center justify-center gap-2 text-xs text-muted-foreground">
                  <Loader2 className="h-5 w-5 animate-spin text-primary" />
                  <span>Loading user database records...</span>
                </div>
              ) : nodes.length === 0 ? (
                <div className="py-12 text-center text-xs text-muted-foreground border border-dashed border-white/10 rounded-2xl">
                  No records match the current view or filter for {activeUser.username}.
                </div>
              ) : (
                <div className="space-y-2">
                  {nodes.map((n) => {
                    const isBusy = busyNodeId === n.id
                    return (
                      <div
                        key={n.id}
                        className="p-3.5 rounded-2xl border border-white/10 bg-white/[0.02] flex flex-col gap-3 text-xs"
                      >
                        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              {n.type === "FOLDER" ? (
                                <FolderOpen className="h-4 w-4 text-amber-400 shrink-0" />
                              ) : (
                                <FileIcon className="h-4 w-4 text-primary shrink-0" />
                              )}

                              {n.type === "FOLDER" && !n.is_trashed ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setViewMode("tree")
                                    setFilterBy("all")
                                    setSearchQuery("")
                                    setParentId(n.id)
                                    setPage(1)
                                  }}
                                  className="font-semibold hover:underline text-left truncate"
                                >
                                  {n.name}
                                </button>
                              ) : (
                                <span className="font-semibold truncate">{n.name}</span>
                              )}

                              <span className="text-[10px] px-2 py-0.5 rounded-md bg-white/5 text-muted-foreground font-mono">
                                {n.folder_path}
                              </span>

                              {n.unlinked_parent && (
                                <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30">
                                  Relocated to Root
                                </span>
                              )}

                              {n.disk_name && (
                                <span className="text-[10px] px-2 py-0.5 rounded-full bg-white/10 text-muted-foreground">
                                  {n.disk_name}
                                </span>
                              )}

                              {n.is_starred && (
                                <Star className="h-3.5 w-3.5 text-amber-400 fill-amber-400 shrink-0" />
                              )}

                              {n.is_trashed && (
                                <span className="px-2 py-0.5 rounded-full text-[10px] bg-amber-500/20 text-amber-300">
                                  In Trash
                                </span>
                              )}

                              {!n.exists_on_disk && n.type === "FILE" && (
                                <span className="px-2 py-0.5 rounded-full text-[10px] bg-red-500/20 text-red-300 flex items-center gap-1">
                                  <AlertTriangle className="h-3 w-3" />
                                  Missing on HDD
                                </span>
                              )}
                            </div>

                            <p className="text-[11px] font-mono text-muted-foreground break-all">
                              {n.file_path || "Virtual Folder (MongoDB node)"} •{" "}
                              {n.type === "FILE" ? formatBytes(n.size) : "Folder"}
                            </p>

                            {(n.tags?.length > 0 || n.ai_tags?.length > 0) && (
                              <div className="flex flex-wrap gap-1 pt-0.5">
                                {[...new Set([...(n.tags || []), ...(n.ai_tags || [])])]
                                  .slice(0, 6)
                                  .map((tag) => (
                                    <span
                                      key={tag}
                                      className="px-1.5 py-0.5 rounded bg-primary/10 text-primary text-[10px]"
                                    >
                                      #{tag}
                                    </span>
                                  ))}
                              </div>
                            )}

                            {n.ai_summary && (
                              <p className="text-[11px] text-muted-foreground line-clamp-1">
                                <Sparkles className="h-3 w-3 inline mr-1 text-primary" />
                                {n.ai_summary}
                              </p>
                            )}
                          </div>

                          {/* PRIMARY ROW ACTIONS */}
                          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => setInspectedNode(n)}
                              className="h-8 px-2.5 text-[11px] glass border-white/10"
                              title="Inspect full DB record & preview"
                            >
                              <Eye className="h-3.5 w-3.5 mr-1" />
                              Inspect
                            </Button>

                            {n.type === "FILE" && n.exists_on_disk && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => downloadAdminUserFile(activeUser.id, n)}
                                className="h-8 px-2.5 text-[11px] glass border-white/10"
                                title="Download file"
                              >
                                <Download className="h-3.5 w-3.5 mr-1" />
                                Download
                              </Button>
                            )}

                            <Button
                              size="sm"
                              variant="ghost"
                              disabled={isBusy}
                              onClick={() => handleRenameNode(n)}
                              className="h-8 px-2 text-[11px]"
                              title="Rename record"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>

                            {n.is_trashed ? (
                              <Button
                                size="sm"
                                variant="ghost"
                                disabled={isBusy}
                                onClick={() => handleAction(n.id, { action: "restore_node" })}
                                className="h-8 px-2 text-[11px] text-emerald-400 hover:bg-emerald-500/15"
                              >
                                <RotateCcw className="h-3.5 w-3.5 mr-1" />
                                Restore
                              </Button>
                            ) : (
                              <Button
                                size="sm"
                                variant="ghost"
                                disabled={isBusy}
                                onClick={() => handleAction(n.id, { action: "trash_node" })}
                                className="h-8 px-2 text-[11px] text-amber-300 hover:bg-amber-500/15"
                                title="Move to user's Trash"
                              >
                                Trash
                              </Button>
                            )}

                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => {
                                const label =
                                  n.exists_on_disk && n.type === "FILE"
                                    ? `Permanently delete '${n.name}' from both DB and HDD?`
                                    : `Permanently remove '${n.name}' from ${activeUser.username}'s database?`
                                if (!window.confirm(label)) return
                                handleAction(n.id, {
                                  action:
                                    !n.exists_on_disk && n.type === "FILE"
                                      ? "remove_orphan_node"
                                      : "delete_node_permanent",
                                })
                              }}
                              className="h-8 w-8 rounded-lg bg-red-500/15 text-red-400 hover:bg-red-500/25 flex items-center justify-center"
                              title="Delete permanently"
                            >
                              {isBusy ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Trash2 className="h-3.5 w-3.5" />
                              )}
                            </button>
                          </div>
                        </div>

                        {/* MOVE FOLDER & TRANSFER OWNER BAR */}
                        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-white/5">
                          {n.unlinked_parent && (
                            <Button
                              size="sm"
                              disabled={isBusy}
                              onClick={() =>
                                handleAction(n.id, {
                                  action: "move_node",
                                  target_parent_id: null,
                                })
                              }
                              className="h-7 px-2.5 text-[11px]"
                            >
                              Pin to Drive Root
                            </Button>
                          )}

                          <div className="flex items-center gap-1.5">
                            <select
                              value={moveFolderTargets[n.id] ?? ""}
                              onChange={(e) =>
                                setMoveFolderTargets((prev) => ({
                                  ...prev,
                                  [n.id]: e.target.value,
                                }))
                              }
                              className="h-7 rounded-lg bg-background border border-white/15 px-2 text-[11px] outline-none"
                            >
                              <option value="">Move inside user Drive...</option>
                              <option value="__root__">/ (Drive Root)</option>
                              {availableFolders
                                .filter((f) => f.id !== n.id)
                                .map((f) => (
                                  <option key={f.id} value={f.id}>
                                    {f.folder_path}
                                  </option>
                                ))}
                            </select>
                            {moveFolderTargets[n.id] && (
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={isBusy}
                                onClick={() =>
                                  handleAction(n.id, {
                                    action: "move_node",
                                    target_parent_id:
                                      moveFolderTargets[n.id] === "__root__"
                                        ? null
                                        : moveFolderTargets[n.id],
                                  })
                                }
                                className="h-7 px-2 text-[11px] glass border-white/10"
                              >
                                Move Folder
                              </Button>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5">
                            <select
                              value={transferTargets[n.id] || ""}
                              onChange={(e) =>
                                setTransferTargets((prev) => ({
                                  ...prev,
                                  [n.id]: e.target.value,
                                }))
                              }
                              className="h-7 rounded-lg bg-background border border-white/15 px-2 text-[11px] outline-none"
                            >
                              <option value="">Transfer owner to...</option>
                              {users
                                .filter((u) => u.id !== activeUser.id)
                                .map((u) => (
                                  <option key={u.id} value={u.id}>
                                    {u.username}
                                  </option>
                                ))}
                            </select>

                            {transferTargets[n.id] && (
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={isBusy}
                                onClick={() =>
                                  handleAction(n.id, {
                                    action: "reassign_owner",
                                    target_user_id: Number(transferTargets[n.id]),
                                    move_physical: movePhysicalOnTransfer,
                                  })
                                }
                                className="h-7 px-2.5 text-[11px] glass border-white/10"
                              >
                                <ArrowRightLeft className="h-3 w-3 mr-1" />
                                Reassign User
                              </Button>
                            )}
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}

              <Pagination
                currentPage={pagination.page || 1}
                totalPages={pagination.total_pages || 1}
                totalItems={pagination.total_items ?? nodes.length}
                pageSize={pagination.page_size || 100}
                onPageChange={(nextPage) => setPage(nextPage)}
              />
            </Card>
          </>
        )}
      </div>

      {/* FULL RECORD METADATA + INLINE PREVIEW INSPECTOR MODAL */}
      {inspectedNode && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setInspectedNode(null)}
        >
          <div
            className="w-full max-w-2xl rounded-3xl glass border border-white/15 bg-background/95 p-6 space-y-4 max-h-[88vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-lg font-bold truncate">{inspectedNode.name}</h3>
                <p className="text-xs text-muted-foreground font-mono">
                  ID: {inspectedNode.id} • Drive Path: {inspectedNode.folder_path}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectedNode(null)}
                className="h-8 w-8 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center shrink-0"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {inspectedNode.type === "FILE" &&
              inspectedNode.exists_on_disk &&
              inspectedNode.mime_type?.startsWith("image/") && (
                <div className="rounded-2xl overflow-hidden border border-white/10 bg-black/30 flex justify-center">
                  <img
                    src={`/api/admin/user-database/${activeUser.id}/download/${inspectedNode.id}/?inline=1`}
                    alt={inspectedNode.name}
                    className="max-h-64 object-contain"
                  />
                </div>
              )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-2xl bg-white/5 border border-white/10">
                <span className="text-muted-foreground block text-[11px]">Type &amp; MIME</span>
                <span className="font-semibold">
                  {inspectedNode.type} • {inspectedNode.mime_type}
                </span>
              </div>
              <div className="p-3 rounded-2xl bg-white/5 border border-white/10">
                <span className="text-muted-foreground block text-[11px]">Size &amp; Disk</span>
                <span className="font-semibold">
                  {inspectedNode.type === "FILE" ? formatBytes(inspectedNode.size) : "Folder"} •{" "}
                  {inspectedNode.disk_name || "Default"}
                </span>
              </div>
              <div className="p-3 rounded-2xl bg-white/5 border border-white/10 sm:col-span-2">
                <span className="text-muted-foreground block text-[11px]">Physical HDD File Path</span>
                <code className="font-mono text-[11px] break-all">
                  {inspectedNode.file_path || "None (Virtual Folder)"}
                </code>
              </div>
              {inspectedNode.file_hash && (
                <div className="p-3 rounded-2xl bg-white/5 border border-white/10 sm:col-span-2">
                  <span className="text-muted-foreground block text-[11px]">SHA-256 Hash</span>
                  <code className="font-mono text-[11px] break-all">{inspectedNode.file_hash}</code>
                </div>
              )}
            </div>

            {inspectedNode.ai_summary && (
              <div className="p-3.5 rounded-2xl bg-primary/10 border border-primary/20 text-xs space-y-1">
                <p className="font-semibold text-primary flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5" />
                  AI Summary
                </p>
                <p className="text-muted-foreground whitespace-pre-wrap">{inspectedNode.ai_summary}</p>
              </div>
            )}

            {inspectedNode.ocr_text_preview && (
              <div className="p-3.5 rounded-2xl bg-white/5 border border-white/10 text-xs space-y-1">
                <p className="font-semibold">Extracted OCR / Text Snippet</p>
                <pre className="text-[11px] font-mono text-muted-foreground whitespace-pre-wrap max-h-40 overflow-y-auto">
                  {inspectedNode.ocr_text_preview}
                </pre>
              </div>
            )}

            <div className="flex flex-wrap justify-end gap-2 pt-2">
              {inspectedNode.type === "FILE" && (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busyNodeId === inspectedNode.id}
                  onClick={() => handleAction(inspectedNode.id, { action: "retag_node" })}
                  className="text-xs glass border-white/10"
                >
                  <Sparkles className="h-3.5 w-3.5 mr-1.5" />
                  Refresh AI Tags
                </Button>
              )}
              {inspectedNode.type === "FILE" && inspectedNode.exists_on_disk && (
                <Button
                  size="sm"
                  onClick={() => downloadAdminUserFile(activeUser.id, inspectedNode)}
                  className="text-xs"
                >
                  <Download className="h-3.5 w-3.5 mr-1.5" />
                  Download File
                </Button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
