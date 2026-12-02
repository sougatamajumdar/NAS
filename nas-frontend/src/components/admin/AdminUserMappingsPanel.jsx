import { useState, useEffect, useMemo } from "react"
import {
  HardDrive,
  FolderSync,
  FolderOpen,
  FolderPlus,
  File as FileIcon,
  Check,
  RefreshCw,
  Copy,
  Trash2,
  Star,
  ArrowRightLeft,
  AlertTriangle,
  Database,
  Link2,
  Loader2,
  ChevronRight,
  Search,
  Unlink,
} from "lucide-react"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { useAdminStore } from "@/store/adminStore"
import { formatBytes } from "@/utils/formatters"
import { copyToClipboard } from "@/utils/clipboard"
import { toast } from "sonner"

export default function AdminUserMappingsPanel({ initialUserId = null, onOpenDatabase = null }) {
  const {
    users,
    userMappings,
    mappingDisks,
    mappingsLoading,
    browseData,
    browseLoading,
    diskBrowseData,
    diskBrowseLoading,
    syncingMappingId,
    assigningPathLoading,
    manipulatingLoading,
    userDbNodes,
    userDbNodesLoading,

    fetchUserMappings,
    createUserMapping,
    setPrimaryUserMapping,
    deleteUserMapping,
    browseMappingDirectory,
    browsePhysicalDisk,
    syncMappingToDb,
    assignHddPathToUser,
    fetchUserDbNodes,
    manipulateMapping,
  } = useAdminStore()

  const [userSearch, setUserSearch] = useState("")
  const [selectedUserId, setSelectedUserId] = useState(
    initialUserId ? Number(initialUserId) : null
  )
  const [workspaceTab, setWorkspaceTab] = useState("mappings") // 'mappings' | 'db' | 'assign'
  const [movePhysicalOnReassign, setMovePhysicalOnReassign] = useState(true)
  const [newHddFolderName, setNewHddFolderName] = useState("")

  // Mapping create form
  const [newMapDiskId, setNewMapDiskId] = useState("")
  const [newMapCustomPath, setNewMapCustomPath] = useState("")
  const [newMapPrimary, setNewMapPrimary] = useState(false)
  const [newMapAutoSync, setNewMapAutoSync] = useState(true)
  const [creatingMap, setCreatingMap] = useState(false)

  // Inspecting specific mapping directory
  const [activeMappingId, setActiveMappingId] = useState(null)
  const [selectedRelPaths, setSelectedRelPaths] = useState([])
  const [targetParentId, setTargetParentId] = useState("")
  const [restoreTrashed, setRestoreTrashed] = useState(false)
  const [lastSyncReport, setLastSyncReport] = useState(null)
  const [copiedPath, setCopiedPath] = useState(null)
  const [rowBusyKey, setRowBusyKey] = useState(null)

  // DB Explorer & Transfer state
  const [dbSearch, setDbSearch] = useState("")
  const [transferTargetByNode, setTransferTargetByNode] = useState({})

  // Assign arbitrary HDD path state
  const [browseDiskId, setBrowseDiskId] = useState("")
  const [assignSourcePath, setAssignSourcePath] = useState("")
  const [assignTargetUserId, setAssignTargetUserId] = useState("")
  const [assignMode, setAssignMode] = useState("link_in_place")

  useEffect(() => {
    fetchUserMappings()
  }, [fetchUserMappings])

  useEffect(() => {
    if (initialUserId) {
      setSelectedUserId(Number(initialUserId))
    }
  }, [initialUserId])

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase()
    if (!q) return userMappings
    return userMappings.filter(
      (u) =>
        u.username?.toLowerCase().includes(q) ||
        u.email?.toLowerCase().includes(q) ||
        u.mappings?.some((m) => m.storage_path?.toLowerCase().includes(q))
    )
  }, [userMappings, userSearch])

  const selectedUser = useMemo(() => {
    if (!userMappings.length) return null
    return userMappings.find((u) => u.user_id === selectedUserId) || userMappings[0]
  }, [userMappings, selectedUserId])

  useEffect(() => {
    if (!newMapDiskId && mappingDisks.length > 0) {
      setNewMapDiskId(mappingDisks[0].id)
    }
    if (!browseDiskId && mappingDisks.length > 0) {
      setBrowseDiskId(mappingDisks[0].id)
    }
  }, [mappingDisks, newMapDiskId, browseDiskId])

  useEffect(() => {
    if (selectedUser && workspaceTab === "db") {
      fetchUserDbNodes(selectedUser.user_id, dbSearch)
    }
  }, [selectedUser, workspaceTab, dbSearch, fetchUserDbNodes])

  const handleCopyPath = async (text) => {
    const ok = await copyToClipboard(text)
    if (ok) {
      setCopiedPath(text)
      toast.success("Folder path copied")
      setTimeout(() => setCopiedPath(null), 2000)
    } else {
      toast.error("Copy failed")
    }
  }

  const handleCreateMapping = async (e) => {
    e.preventDefault()
    if (!selectedUser || !newMapDiskId) return
    setCreatingMap(true)
    try {
      const res = await createUserMapping({
        user_id: selectedUser.user_id,
        disk_id: newMapDiskId,
        ...(newMapCustomPath.trim() ? { custom_path: newMapCustomPath.trim() } : {}),
        is_primary: newMapPrimary,
        auto_sync: newMapAutoSync,
      })
      if (res.success) {
        setNewMapCustomPath("")
        setNewMapPrimary(false)
      }
    } finally {
      setCreatingMap(false)
    }
  }

  const handleInspectMapping = async (mappingId, subpath = "") => {
    setActiveMappingId(mappingId)
    setSelectedRelPaths([])
    await browseMappingDirectory(mappingId, subpath)
  }

  const handleSyncMapping = async (
    mappingId,
    relativePaths = null,
    { pruneOrphans = false, forceResync = false, restoreTrashedOverride = null } = {}
  ) => {
    const res = await syncMappingToDb(mappingId, {
      ...(relativePaths ? { relative_paths: relativePaths } : {}),
      ...(targetParentId ? { target_parent_id: targetParentId } : {}),
      prune_orphans: pruneOrphans,
      force_resync: forceResync,
      restore_trashed: restoreTrashedOverride ?? restoreTrashed,
    })
    if (res.success) {
      setSelectedRelPaths([])
      if (res.data?.sync) {
        setLastSyncReport(res.data.sync)
      }
      if (activeMappingId === mappingId) {
        await browseMappingDirectory(mappingId, browseData?.current_subpath || "")
      }
    }
  }

  const handleToggleRelSelect = (relPath) => {
    setSelectedRelPaths((prev) =>
      prev.includes(relPath) ? prev.filter((p) => p !== relPath) : [...prev, relPath]
    )
  }

  const handleDeleteUntracked = async (fullPath) => {
    if (!window.confirm(`Permanently delete untracked item from HDD?\n${fullPath}`)) return
    setRowBusyKey(fullPath)
    try {
      const res = await manipulateMapping({ action: "delete_untracked_path", path: fullPath })
      if (res.success && activeMappingId) {
        await browseMappingDirectory(activeMappingId, browseData?.current_subpath || "")
      }
    } finally {
      setRowBusyKey(null)
    }
  }

  const handleRemoveOrphan = async (nodeId) => {
    setRowBusyKey(nodeId)
    try {
      await manipulateMapping({ action: "remove_orphan_node", node_id: nodeId })
      if (activeMappingId) {
        await browseMappingDirectory(activeMappingId, browseData?.current_subpath || "")
      }
      if (selectedUser && workspaceTab === "db") {
        await fetchUserDbNodes(selectedUser.user_id, dbSearch)
      }
    } finally {
      setRowBusyKey(null)
    }
  }

  const handleReassignNode = async (nodeId) => {
    const targetUid = transferTargetByNode[nodeId]
    if (!targetUid) {
      toast.error("Select a destination user first")
      return
    }
    setRowBusyKey(nodeId)
    try {
      const res = await manipulateMapping({
        action: "reassign_owner",
        node_id: nodeId,
        target_user_id: Number(targetUid),
        move_physical: movePhysicalOnReassign,
      })
      if (res.success) {
        if (activeMappingId) {
          await browseMappingDirectory(activeMappingId, browseData?.current_subpath || "")
        }
        if (selectedUser && workspaceTab === "db") {
          await fetchUserDbNodes(selectedUser.user_id, dbSearch)
        }
      }
    } finally {
      setRowBusyKey(null)
    }
  }

  const handleAssignSubmit = async (e) => {
    e.preventDefault()
    const uid = assignTargetUserId || selectedUser?.user_id
    if (!assignSourcePath.trim() || !uid) {
      toast.error("Provide a valid HDD source path and target user")
      return
    }
    const res = await assignHddPathToUser({
      source_path: assignSourcePath.trim(),
      target_user_id: Number(uid),
      mode: assignMode,
      disk_id: browseDiskId || undefined,
      create_mapping: true,
    })
    if (res.success) {
      setAssignSourcePath("")
      if (diskBrowseData?.disk?.id) {
        await browsePhysicalDisk(diskBrowseData.disk.id, diskBrowseData.current_subpath || "")
      }
    }
  }

  const activeMapping = selectedUser?.mappings?.find((m) => m.mapping_id === activeMappingId) || null

  return (
    <div className="grid grid-cols-1 xl:grid-cols-[340px_1fr] gap-6 items-start">
      {/* LEFT: USER <-> HDD SUMMARY DIRECTORY */}
      <Card className="glass border-white/10 rounded-3xl p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold flex items-center gap-2">
              <FolderSync className="h-5 w-5 text-primary" />
              User Storage Map
            </h2>
            <p className="text-xs text-muted-foreground">
              Users, mapped HDD paths &amp; sync status
            </p>
          </div>
          <Button
            size="sm"
            variant="ghost"
            disabled={mappingsLoading}
            onClick={() => fetchUserMappings()}
            className="h-8 w-8 p-0"
            title="Rescan all HDD mappings"
          >
            <RefreshCw className={`h-4 w-4 ${mappingsLoading ? "animate-spin" : ""}`} />
          </Button>
        </div>

        <div className="relative">
          <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
          <Input
            value={userSearch}
            onChange={(e) => setUserSearch(e.target.value)}
            placeholder="Filter user or HDD path..."
            className="h-9 pl-8 glass bg-white/5 border-white/10 text-xs"
          />
        </div>

        {mappingsLoading && userMappings.length === 0 ? (
          <div className="py-10 flex flex-col items-center gap-2 text-xs text-muted-foreground">
            <Loader2 className="h-5 w-5 animate-spin text-primary" />
            <span>Scanning user HDD folders...</span>
          </div>
        ) : filteredUsers.length === 0 ? (
          <div className="py-8 text-center text-xs text-muted-foreground">
            No matching users found
          </div>
        ) : (
          <div className="space-y-2.5 max-h-[620px] overflow-y-auto pr-1">
            {filteredUsers.map((u) => {
              const isSelected = selectedUser?.user_id === u.user_id
              return (
                <button
                  key={u.user_id}
                  type="button"
                  onClick={() => {
                    setSelectedUserId(u.user_id)
                    setActiveMappingId(u.mappings?.[0]?.mapping_id || null)
                    setSelectedRelPaths([])
                  }}
                  className={`w-full text-left p-3.5 rounded-2xl border transition space-y-2 ${
                    isSelected
                      ? "bg-primary/15 border-primary/50 shadow-md"
                      : "bg-white/[0.02] border-white/10 hover:bg-white/[0.05]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-sm truncate">{u.username}</p>
                      <p className="text-[11px] text-muted-foreground truncate">{u.email}</p>
                    </div>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-white/10 text-muted-foreground shrink-0">
                      {u.mappings?.length || 0} HDD{(u.mappings?.length || 0) === 1 ? "" : "s"}
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-1.5 text-[10px]">
                    <span className="px-2 py-0.5 rounded-md bg-white/5 border border-white/10 text-muted-foreground">
                      {u.total_db_files} in DB
                    </span>
                    {u.total_untracked_count > 0 && (
                      <span className="px-2 py-0.5 rounded-md bg-amber-500/20 border border-amber-500/30 text-amber-300 font-semibold">
                        +{u.total_untracked_count} new on HDD
                      </span>
                    )}
                    {u.total_missing_count > 0 && (
                      <span className="px-2 py-0.5 rounded-md bg-red-500/20 border border-red-500/30 text-red-300 font-medium">
                        {u.total_missing_count} missing
                      </span>
                    )}
                  </div>
                </button>
              )
            })}
          </div>
        )}
      </Card>

      {/* RIGHT: WORKSPACE FOR SELECTED USER */}
      <div className="space-y-6 min-w-0">
        {!selectedUser ? (
          <Card className="glass border-white/10 rounded-3xl p-12 text-center text-muted-foreground">
            Select a user on the left to inspect mapped HDD paths and sync directly copied files.
          </Card>
        ) : (
          <>
            {/* SELECTED USER HEADER + SUB-TABS */}
            <Card className="glass border-white/10 rounded-3xl p-5 sm:p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-xl font-bold">{selectedUser.username}</h2>
                    {selectedUser.is_staff && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30">
                        Admin
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Quota: {formatBytes(selectedUser.quota?.used_bytes)} /{" "}
                    {formatBytes(selectedUser.quota?.max_bytes)} ({selectedUser.quota?.usage_percentage ?? 0}%) •{" "}
                    {selectedUser.total_db_files} files &amp; {selectedUser.total_db_folders} folders in database
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {onOpenDatabase && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => onOpenDatabase(selectedUser.user_id)}
                      className="glass border-white/10 text-xs"
                    >
                      <Database className="h-3.5 w-3.5 mr-1.5" />
                      Open User Data &amp; DB
                    </Button>
                  )}

                  <Button
                    size="sm"
                    variant="outline"
                    disabled={manipulatingLoading}
                    onClick={() =>
                      manipulateMapping({
                        action: "recalculate_usage",
                        user_id: selectedUser.user_id,
                      })
                    }
                    className="glass border-white/10 text-xs"
                  >
                    {manipulatingLoading ? (
                      <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                    ) : (
                      <RefreshCw className="h-3.5 w-3.5 mr-1.5" />
                    )}
                    Recalculate Quota
                  </Button>
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5 p-1 rounded-2xl bg-white/[0.04] border border-white/10">
                {[
                  { id: "mappings", label: "Mapped HDD Folders & Sync", icon: HardDrive },
                  { id: "db", label: "User Database Map", icon: Database },
                  { id: "assign", label: "Browse Disk & Assign Data", icon: Link2 },
                ].map((t) => {
                  const Icon = t.icon
                  const isActive = workspaceTab === t.id
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setWorkspaceTab(t.id)}
                      className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-medium transition ${
                        isActive
                          ? "bg-primary text-primary-foreground shadow"
                          : "text-muted-foreground hover:text-foreground hover:bg-white/5"
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      {t.label}
                    </button>
                  )
                })}
              </div>
            </Card>

            {/* SUB-TAB 1: MAPPED HDD FOLDERS & DIRECT SYNC */}
            {workspaceTab === "mappings" && (
              <div className="space-y-6">
                {/* EXISTING MAPPINGS LIST */}
                <Card className="glass border-white/10 rounded-3xl p-5 sm:p-6 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="text-base font-bold">
                        Mapped HDD Folders for {selectedUser.username}
                      </h3>
                      <p className="text-xs text-muted-foreground">
                        Copy files directly into any folder below on the host HDD, then click Sync to register them in the user&apos;s NAS Drive.
                      </p>
                    </div>
                  </div>

                  {selectedUser.mappings?.length === 0 ? (
                    <div className="py-8 text-center text-xs text-muted-foreground border border-dashed border-white/10 rounded-2xl">
                      No HDD folders mapped yet for this user. Map a storage pool below.
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {selectedUser.mappings.map((m) => {
                        const isInspecting = activeMappingId === m.mapping_id
                        const isSyncing = syncingMappingId === m.mapping_id
                        return (
                          <div
                            key={m.mapping_id}
                            className={`rounded-2xl border p-4 space-y-3 transition ${
                              isInspecting
                                ? "border-primary/40 bg-primary/5"
                                : "border-white/10 bg-white/[0.02]"
                            }`}
                          >
                            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                              <div className="min-w-0 space-y-1">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <HardDrive className="h-4 w-4 text-primary shrink-0" />
                                  <span className="font-semibold text-sm">{m.disk_name}</span>
                                  {m.is_primary && (
                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/15 text-amber-300 border border-amber-500/30 flex items-center gap-1">
                                      <Star className="h-2.5 w-2.5 fill-amber-400" />
                                      Primary Upload Vault
                                    </span>
                                  )}
                                  <span
                                    className={`px-2 py-0.5 rounded-full text-[10px] ${
                                      m.path_exists
                                        ? "bg-emerald-500/15 text-emerald-400"
                                        : "bg-red-500/15 text-red-400"
                                    }`}
                                  >
                                    {m.path_exists ? "Folder Ready" : "Missing on Disk"}
                                  </span>
                                  {m.path_exists && (
                                    <span
                                      className={`px-2 py-0.5 rounded-full text-[10px] font-medium ${
                                        !m.contains_files && (m.disk_folder_count || 0) === 0
                                          ? "bg-white/10 text-muted-foreground"
                                          : m.has_untracked
                                          ? "bg-amber-500/15 text-amber-300 border border-amber-500/30"
                                          : "bg-emerald-500/10 text-emerald-300 border border-emerald-500/20"
                                      }`}
                                    >
                                      {!m.contains_files && (m.disk_folder_count || 0) === 0
                                        ? "Empty on HDD"
                                        : m.has_untracked
                                        ? `Has ${m.disk_file_count} files • +${m.untracked_count} new to add`
                                        : `Has ${m.disk_file_count} files (All in DB)`}
                                    </span>
                                  )}
                                </div>

                                <div className="flex items-center gap-2">
                                  <code className="text-xs font-mono text-muted-foreground bg-black/25 px-2.5 py-1 rounded-lg border border-white/5 break-all">
                                    {m.storage_path}
                                  </code>
                                  <button
                                    type="button"
                                    onClick={() => handleCopyPath(m.storage_path)}
                                    className="p-1.5 rounded-lg hover:bg-white/10 text-muted-foreground hover:text-foreground shrink-0"
                                    title="Copy physical HDD path"
                                  >
                                    {copiedPath === m.storage_path ? (
                                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                                    ) : (
                                      <Copy className="h-3.5 w-3.5" />
                                    )}
                                  </button>
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center gap-2 shrink-0">
                                <Button
                                  size="sm"
                                  disabled={isSyncing || !m.path_exists}
                                  onClick={() =>
                                    handleSyncMapping(m.mapping_id, null, {
                                      forceResync: !m.has_untracked,
                                    })
                                  }
                                  className="h-8 text-xs"
                                >
                                  {isSyncing ? (
                                    <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                                  ) : (
                                    <FolderSync className="h-3.5 w-3.5 mr-1.5" />
                                  )}
                                  {isSyncing
                                    ? "Syncing..."
                                    : m.untracked_count > 0
                                    ? `Sync +${m.untracked_count} to DB`
                                    : (m.untracked_folder_count || 0) > 0
                                    ? `Sync +${m.untracked_folder_count} Folders`
                                    : "Resync & Retag"}
                                </Button>

                                <Button
                                  size="sm"
                                  variant="outline"
                                  disabled={!m.path_exists}
                                  onClick={() => handleInspectMapping(m.mapping_id)}
                                  className="h-8 text-xs glass border-white/10"
                                >
                                  <FolderOpen className="h-3.5 w-3.5 mr-1.5" />
                                  Browse HDD
                                </Button>

                                {!m.is_primary && (
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    onClick={() => setPrimaryUserMapping(m.mapping_id)}
                                    className="h-8 text-xs"
                                    title="Set as default upload disk"
                                  >
                                    Set Primary
                                  </Button>
                                )}

                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => {
                                    if (!window.confirm("Remove this HDD folder mapping for the user? (Physical files remain intact on disk)"))
                                      return
                                    deleteUserMapping(m.mapping_id, false)
                                  }}
                                  className="h-8 px-2 text-red-400 hover:bg-red-500/15"
                                  title="Unmap folder"
                                >
                                  <Unlink className="h-3.5 w-3.5" />
                                </Button>
                              </div>
                            </div>

                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-white/5 text-xs">
                              <div>
                                <p className="text-[11px] text-muted-foreground">Tracked in DB</p>
                                <p className="font-semibold mt-0.5">
                                  {m.db_file_count} files ({formatBytes(m.db_total_bytes)})
                                </p>
                              </div>
                              <div>
                                <p className="text-[11px] text-muted-foreground">On Physical HDD</p>
                                <p className="font-semibold mt-0.5">
                                  {m.disk_file_count} files ({formatBytes(m.disk_total_bytes)})
                                </p>
                              </div>
                              <div>
                                <p className="text-[11px] text-muted-foreground">Untracked (New)</p>
                                <p
                                  className={`font-semibold mt-0.5 ${
                                    m.untracked_count > 0 ? "text-amber-400" : "text-emerald-400"
                                  }`}
                                >
                                  {m.untracked_count} files ({formatBytes(m.untracked_bytes)})
                                  {m.other_owner_count > 0 ? ` • ${m.other_owner_count} owned by other` : ""}
                                </p>
                              </div>
                              <div>
                                <p className="text-[11px] text-muted-foreground">Orphaned DB Links</p>
                                <p
                                  className={`font-semibold mt-0.5 ${
                                    m.missing_on_disk_count > 0 ? "text-red-400" : "text-muted-foreground"
                                  }`}
                                >
                                  {m.missing_on_disk_count} missing
                                </p>
                              </div>
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  )}
                </Card>

                {/* LIVE HDD DIRECTORY BROWSER FOR INSPECTED MAPPING */}
                {activeMapping && (
                  <Card className="glass border-white/10 rounded-3xl p-5 sm:p-6 space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <h3 className="text-base font-bold flex items-center gap-2">
                          <FolderOpen className="h-4 w-4 text-primary" />
                          HDD Folder Inspector
                        </h3>
                        <p className="text-xs font-mono text-muted-foreground break-all mt-0.5">
                          {browseData?.current_path || activeMapping.storage_path}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {browseData?.target_folders?.length > 0 && (
                          <select
                            value={targetParentId}
                            onChange={(e) => setTargetParentId(e.target.value)}
                            className="h-8 rounded-xl bg-background border border-white/15 px-2.5 text-xs outline-none"
                            title="Optional destination folder inside user's Drive"
                          >
                            <option value="">Into Drive Root</option>
                            {browseData.target_folders.map((f) => (
                              <option key={f.id} value={f.id}>
                                Folder: {f.name}
                              </option>
                            ))}
                          </select>
                        )}

                        <label className="flex items-center gap-1.5 text-[11px] text-muted-foreground px-2 py-1 rounded-lg bg-white/5 border border-white/10 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={restoreTrashed}
                            onChange={(e) => setRestoreTrashed(e.target.checked)}
                          />
                          Restore trashed
                        </label>

                        {selectedRelPaths.length > 0 && (
                          <Button
                            size="sm"
                            disabled={syncingMappingId === activeMapping.mapping_id}
                            onClick={() =>
                              handleSyncMapping(activeMapping.mapping_id, selectedRelPaths, {
                                forceResync: true,
                              })
                            }
                            className="h-8 text-xs"
                          >
                            <FolderSync className="h-3.5 w-3.5 mr-1.5" />
                            Sync Selected ({selectedRelPaths.length})
                          </Button>
                        )}

                        {browseData?.current_subpath && (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={syncingMappingId === activeMapping.mapping_id}
                            onClick={() =>
                              handleSyncMapping(activeMapping.mapping_id, [browseData.current_subpath], {
                                forceResync: true,
                              })
                            }
                            className="h-8 text-xs glass border-white/10"
                          >
                            <FolderSync className="h-3.5 w-3.5 mr-1.5" />
                            Sync Current Folder
                          </Button>
                        )}

                        {activeMapping.missing_on_disk_count > 0 && (
                          <Button
                            size="sm"
                            variant="destructive"
                            disabled={syncingMappingId === activeMapping.mapping_id}
                            onClick={() =>
                              handleSyncMapping(activeMapping.mapping_id, null, { pruneOrphans: true })
                            }
                            className="h-8 text-xs"
                          >
                            <AlertTriangle className="h-3.5 w-3.5 mr-1.5" />
                            Clean {activeMapping.missing_on_disk_count} Orphans
                          </Button>
                        )}
                      </div>
                    </div>

                    {browseData?.summary && (
                      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-2xl bg-white/[0.03] border border-white/10 text-xs">
                        <span className="text-muted-foreground">
                          {browseData.summary.contains_files ? (
                            <>
                              Folder contains <strong className="text-foreground">{browseData.summary.total_files}</strong> files across{" "}
                              <strong className="text-foreground">{browseData.summary.total_folders}</strong> folders:{" "}
                              <span className="text-emerald-400">{browseData.summary.synced_files} in DB</span>
                              {browseData.summary.untracked_files > 0 && (
                                <span className="text-amber-300 font-semibold">
                                  {" "}• +{browseData.summary.untracked_files} untracked ready to add
                                </span>
                              )}
                              {browseData.summary.trashed_files > 0 && (
                                <span className="text-muted-foreground"> • {browseData.summary.trashed_files} in Trash</span>
                              )}
                            </>
                          ) : browseData.summary.total_folders > 0 ? (
                            `Contains ${browseData.summary.total_folders} subfolders (0 files found inside)`
                          ) : (
                            "Assigned folder currently has 0 files on physical HDD."
                          )}
                        </span>

                        {lastSyncReport && lastSyncReport.mapping_id === activeMapping.mapping_id && (
                          <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-primary/15 text-primary border border-primary/25">
                            Last sync: {lastSyncReport.total_scanned_files ?? 0} scanned • {lastSyncReport.files_indexed ?? 0} added •{" "}
                            {lastSyncReport.files_updated ?? 0} updated • {lastSyncReport.folders_created ?? 0} folders created •{" "}
                            {lastSyncReport.skipped_existing ?? 0} already in DB
                          </span>
                        )}
                      </div>
                    )}

                    {/* BREADCRUMBS & NEW HDD SUBFOLDER */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="flex items-center gap-1 flex-wrap text-xs">
                        <button
                          type="button"
                          onClick={() => handleInspectMapping(activeMapping.mapping_id, "")}
                          className="px-2 py-1 rounded-lg bg-white/5 hover:bg-white/10 font-medium"
                        >
                          Root
                        </button>
                        {(browseData?.breadcrumbs || []).map((bc) => (
                          <div key={bc.subpath} className="flex items-center gap-1">
                            <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />
                            <button
                              type="button"
                              onClick={() => handleInspectMapping(activeMapping.mapping_id, bc.subpath)}
                              className="px-2 py-1 rounded-lg bg-white/5 hover:bg-white/10 font-medium"
                            >
                              {bc.name}
                            </button>
                          </div>
                        ))}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <Input
                          value={newHddFolderName}
                          onChange={(e) => setNewHddFolderName(e.target.value)}
                          placeholder="New HDD subfolder..."
                          className="h-8 w-40 glass bg-white/5 border-white/10 text-xs"
                        />
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={!newHddFolderName.trim() || manipulatingLoading}
                          onClick={async () => {
                            const res = await manipulateMapping({
                              action: "create_hdd_subfolder",
                              mapping_id: activeMapping.mapping_id,
                              subpath: browseData?.current_subpath || "",
                              name: newHddFolderName.trim(),
                            })
                            if (res.success) {
                              setNewHddFolderName("")
                              await browseMappingDirectory(
                                activeMapping.mapping_id,
                                browseData?.current_subpath || ""
                              )
                            }
                          }}
                          className="h-8 px-2.5 text-xs glass border-white/10"
                        >
                          <FolderPlus className="h-3.5 w-3.5 mr-1" />
                          Create
                        </Button>
                      </div>
                    </div>

                    {browseLoading ? (
                      <div className="py-10 flex items-center justify-center gap-2 text-xs text-muted-foreground">
                        <Loader2 className="h-5 w-5 animate-spin text-primary" />
                        <span>Inspecting directory contents...</span>
                      </div>
                    ) : !browseData?.entries?.length ? (
                      <div className="py-10 text-center text-xs text-muted-foreground border border-dashed border-white/10 rounded-2xl">
                        Directory is empty.
                      </div>
                    ) : (
                      <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
                        {browseData.entries.map((entry) => {
                          const isChecked = selectedRelPaths.includes(entry.relative_path)
                          const isBusy = rowBusyKey === entry.full_path || rowBusyKey === entry.node_id
                          return (
                            <div
                              key={entry.full_path}
                              className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-xl border border-white/10 bg-white/[0.02] text-xs"
                            >
                              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                <input
                                  type="checkbox"
                                  checked={isChecked}
                                  onChange={() => handleToggleRelSelect(entry.relative_path)}
                                  className="rounded border-white/30"
                                />
                                {entry.is_dir ? (
                                  <FolderOpen className="h-4 w-4 text-amber-400 shrink-0" />
                                ) : (
                                  <FileIcon className="h-4 w-4 text-primary shrink-0" />
                                )}
                                <div className="min-w-0 flex-1">
                                  {entry.is_dir ? (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleInspectMapping(activeMapping.mapping_id, entry.relative_path)
                                      }
                                      className="font-semibold hover:underline truncate block text-left"
                                    >
                                      {entry.name}
                                    </button>
                                  ) : (
                                    <p className="font-medium truncate">
                                      {entry.name}
                                      {entry.db_name && entry.db_name !== entry.name && (
                                        <span className="ml-2 text-[11px] text-primary font-normal">
                                          (DB: {entry.db_name})
                                        </span>
                                      )}
                                    </p>
                                  )}
                                  <p className="text-[10px] text-muted-foreground">
                                    {entry.is_dir
                                      ? entry.contains_files
                                        ? `${entry.child_file_count} files, ${entry.child_folder_count} subfolders • ${formatBytes(entry.child_total_bytes)}`
                                        : entry.child_folder_count > 0
                                        ? `${entry.child_folder_count} subfolders (0 files)`
                                        : "Empty folder on HDD"
                                      : `${formatBytes(entry.size)} • ${entry.mime_type}`}
                                    {entry.owner_username ? ` • Owner: ${entry.owner_username}` : ""}
                                  </p>
                                  {entry.tags?.length > 0 && (
                                    <div className="flex flex-wrap gap-1 mt-1">
                                      {entry.tags.slice(0, 4).map((tag) => (
                                        <span
                                          key={tag}
                                          className="px-1.5 py-0.5 rounded bg-primary/10 text-primary text-[9px]"
                                        >
                                          #{tag}
                                        </span>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              </div>

                              <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                                {entry.is_dir ? (
                                  <>
                                    {(entry.child_untracked_count || 0) > 0 || entry.status === "untracked" ? (
                                      <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-amber-500/15 text-amber-300 border border-amber-500/30">
                                        {entry.child_untracked_count > 0
                                          ? `+${entry.child_untracked_count} untracked inside`
                                          : "Untracked Folder"}
                                      </span>
                                    ) : (
                                      <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                                        {entry.child_file_count > 0
                                          ? `${entry.child_synced_count}/${entry.child_file_count} in DB`
                                          : "In DB"}
                                      </span>
                                    )}
                                    <Button
                                      size="sm"
                                      variant={
                                        (entry.child_untracked_count || 0) > 0 || entry.status === "untracked"
                                          ? "default"
                                          : "outline"
                                      }
                                      disabled={syncingMappingId === activeMapping.mapping_id}
                                      onClick={() =>
                                        handleSyncMapping(activeMapping.mapping_id, [entry.relative_path], {
                                          forceResync: entry.status === "synced" && (entry.child_untracked_count || 0) === 0,
                                        })
                                      }
                                      className="h-7 px-2.5 text-[11px]"
                                    >
                                      <FolderSync className="h-3 w-3 mr-1" />
                                      {(entry.child_untracked_count || 0) > 0 || entry.status === "untracked"
                                        ? `Sync Folder${entry.child_untracked_count > 0 ? ` (+${entry.child_untracked_count})` : ""}`
                                        : "Resync & Retag"}
                                    </Button>
                                    {entry.status === "untracked" && (
                                      <button
                                        type="button"
                                        disabled={isBusy}
                                        onClick={() => handleDeleteUntracked(entry.full_path)}
                                        className="h-7 w-7 rounded-lg bg-red-500/15 text-red-400 hover:bg-red-500/25 flex items-center justify-center"
                                        title="Delete untracked folder from HDD"
                                      >
                                        {isBusy ? (
                                          <Loader2 className="h-3 w-3 animate-spin" />
                                        ) : (
                                          <Trash2 className="h-3 w-3" />
                                        )}
                                      </button>
                                    )}
                                  </>
                                ) : entry.status === "synced" ? (
                                  <>
                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                                      In DB
                                    </span>
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      disabled={syncingMappingId === activeMapping.mapping_id}
                                      onClick={() =>
                                        handleSyncMapping(activeMapping.mapping_id, [entry.relative_path], {
                                          forceResync: true,
                                        })
                                      }
                                      className="h-7 px-2 text-[11px] glass border-white/10"
                                      title="Refresh metadata & AI tags"
                                    >
                                      Resync
                                    </Button>
                                  </>
                                ) : entry.status === "trashed" ? (
                                  <>
                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-amber-500/15 text-amber-300 border border-amber-500/30">
                                      In Trash
                                    </span>
                                    <Button
                                      size="sm"
                                      disabled={syncingMappingId === activeMapping.mapping_id}
                                      onClick={() =>
                                        handleSyncMapping(activeMapping.mapping_id, [entry.relative_path], {
                                          restoreTrashedOverride: true,
                                        })
                                      }
                                      className="h-7 px-2.5 text-[11px]"
                                    >
                                      Restore &amp; Sync
                                    </Button>
                                  </>
                                ) : (
                                  <>
                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-amber-500/15 text-amber-300 border border-amber-500/30">
                                      Untracked
                                    </span>
                                    <Button
                                      size="sm"
                                      disabled={syncingMappingId === activeMapping.mapping_id}
                                      onClick={() =>
                                        handleSyncMapping(activeMapping.mapping_id, [entry.relative_path])
                                      }
                                      className="h-7 px-2.5 text-[11px]"
                                    >
                                      Add to DB
                                    </Button>
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() => handleDeleteUntracked(entry.full_path)}
                                      className="h-7 w-7 rounded-lg bg-red-500/15 text-red-400 hover:bg-red-500/25 flex items-center justify-center"
                                      title="Delete untracked item from HDD"
                                    >
                                      {isBusy ? (
                                        <Loader2 className="h-3 w-3 animate-spin" />
                                      ) : (
                                        <Trash2 className="h-3 w-3" />
                                      )}
                                    </button>
                                  </>
                                )}
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    )}

                    {/* ORPHANED DB RECORDS */}
                    {activeMapping.orphaned_nodes?.length > 0 && (
                      <div className="pt-3 border-t border-white/10 space-y-2">
                        <h4 className="text-xs font-semibold text-red-400 flex items-center gap-1.5">
                          <AlertTriangle className="h-3.5 w-3.5" />
                          Orphaned Database Records (Files Missing From HDD)
                        </h4>
                        <div className="space-y-1.5 max-h-40 overflow-y-auto">
                          {activeMapping.orphaned_nodes.map((orph) => (
                            <div
                              key={orph.id}
                              className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-red-500/10 border border-red-500/20 text-xs"
                            >
                              <div className="min-w-0">
                                <p className="font-medium truncate">{orph.name}</p>
                                <p className="text-[10px] font-mono text-muted-foreground truncate">
                                  {orph.file_path}
                                </p>
                              </div>
                              <Button
                                size="sm"
                                variant="ghost"
                                disabled={rowBusyKey === orph.id}
                                onClick={() => handleRemoveOrphan(orph.id)}
                                className="h-7 text-[11px] text-red-300 hover:bg-red-500/20 shrink-0"
                              >
                                Remove Record
                              </Button>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </Card>
                )}

                {/* MAP ANOTHER HDD OR SUBFOLDER TO THIS USER */}
                <Card className="glass border-white/10 rounded-3xl p-5 sm:p-6 space-y-4">
                  <div className="flex items-center gap-2.5">
                    <div className="h-10 w-10 rounded-2xl bg-primary/10 border border-primary/20 flex items-center justify-center">
                      <FolderPlus className="h-5 w-5 text-primary" />
                    </div>
                    <div>
                      <h3 className="text-base font-bold">Map HDD Folder to {selectedUser.username}</h3>
                      <p className="text-xs text-muted-foreground">
                        Link an additional HDD pool or custom subfolder directly to this user
                      </p>
                    </div>
                  </div>

                  <form onSubmit={handleCreateMapping} className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs text-muted-foreground block mb-1">Storage Disk Pool</label>
                      <select
                        value={newMapDiskId}
                        onChange={(e) => setNewMapDiskId(e.target.value)}
                        className="w-full h-10 rounded-xl bg-background border border-white/15 px-3 text-xs outline-none"
                      >
                        {mappingDisks.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.name} ({d.mount_path})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="text-xs text-muted-foreground block mb-1">
                        Custom Subfolder or Path (optional)
                      </label>
                      <Input
                        value={newMapCustomPath}
                        onChange={(e) => setNewMapCustomPath(e.target.value)}
                        placeholder="Leave empty for auto users/user_<id>/storage_<n>"
                        className="h-10 glass bg-white/5 border-white/10 text-xs font-mono"
                      />
                    </div>

                    <div className="md:col-span-2 flex flex-wrap items-center justify-between gap-3 pt-1">
                      <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={newMapPrimary}
                            onChange={(e) => setNewMapPrimary(e.target.checked)}
                          />
                          Set as Primary Upload HDD
                        </label>
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={newMapAutoSync}
                            onChange={(e) => setNewMapAutoSync(e.target.checked)}
                          />
                          Auto-index existing files into User DB
                        </label>
                      </div>

                      <Button type="submit" disabled={creatingMap || !newMapDiskId} className="h-10 px-5 text-xs">
                        {creatingMap && <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />}
                        {creatingMap ? "Mapping..." : "Map Storage Folder"}
                      </Button>
                    </div>
                  </form>
                </Card>
              </div>
            )}

            {/* SUB-TAB 2: USER DATABASE MAP & OWNERSHIP TRANSFER */}
            {workspaceTab === "db" && (
              <Card className="glass border-white/10 rounded-3xl p-5 sm:p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h3 className="text-base font-bold">
                      User Database Records ({selectedUser.username})
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      Inspect tracked MongoDB nodes, verify physical HDD paths, and reassign files between users.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <label className="flex items-center gap-1.5 text-[11px] text-muted-foreground px-2.5 py-1.5 rounded-xl bg-white/5 border border-white/10 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={movePhysicalOnReassign}
                        onChange={(e) => setMovePhysicalOnReassign(e.target.checked)}
                      />
                      Move physical file to target HDD vault
                    </label>
                    <Input
                      value={dbSearch}
                      onChange={(e) => setDbSearch(e.target.value)}
                      placeholder="Filter name or HDD path..."
                      className="h-9 w-56 glass bg-white/5 border-white/10 text-xs"
                    />
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={userDbNodesLoading}
                      onClick={() => fetchUserDbNodes(selectedUser.user_id, dbSearch)}
                      className="h-9 px-2.5"
                    >
                      <RefreshCw className={`h-4 w-4 ${userDbNodesLoading ? "animate-spin" : ""}`} />
                    </Button>
                  </div>
                </div>

                {userDbNodesLoading ? (
                  <div className="py-10 flex items-center justify-center gap-2 text-xs text-muted-foreground">
                    <Loader2 className="h-5 w-5 animate-spin text-primary" />
                    <span>Loading user database map...</span>
                  </div>
                ) : userDbNodes.length === 0 ? (
                  <div className="py-10 text-center text-xs text-muted-foreground border border-dashed border-white/10 rounded-2xl">
                    No database entries found for this user.
                  </div>
                ) : (
                  <div className="space-y-2 max-h-[540px] overflow-y-auto pr-1">
                    {userDbNodes.map((n) => (
                      <div
                        key={n.id}
                        className="p-3 rounded-2xl border border-white/10 bg-white/[0.02] flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs"
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            {n.type === "FOLDER" ? (
                              <FolderOpen className="h-4 w-4 text-amber-400 shrink-0" />
                            ) : (
                              <FileIcon className="h-4 w-4 text-primary shrink-0" />
                            )}
                            <span className="font-semibold truncate">{n.name}</span>
                            {n.disk_name && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] bg-white/10 text-muted-foreground">
                                {n.disk_name}
                              </span>
                            )}
                            {n.is_trashed && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] bg-amber-500/20 text-amber-300">
                                In Trash
                              </span>
                            )}
                            {!n.exists_on_disk && n.type === "FILE" && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] bg-red-500/20 text-red-300">
                                Missing on HDD
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] font-mono text-muted-foreground break-all">
                            {n.file_path || "Virtual Folder (No physical path)"} •{" "}
                            {n.type === "FILE" ? formatBytes(n.size) : "Folder"}
                          </p>
                        </div>

                        <div className="flex items-center gap-2 shrink-0 flex-wrap">
                          <select
                            value={transferTargetByNode[n.id] || ""}
                            onChange={(e) =>
                              setTransferTargetByNode((prev) => ({
                                ...prev,
                                [n.id]: e.target.value,
                              }))
                            }
                            className="h-8 rounded-lg bg-background border border-white/15 px-2 text-[11px] outline-none"
                          >
                            <option value="">Transfer to user...</option>
                            {users
                              .filter((u) => u.id !== selectedUser.user_id)
                              .map((u) => (
                                <option key={u.id} value={u.id}>
                                  {u.username}
                                </option>
                              ))}
                          </select>

                          <Button
                            size="sm"
                            variant="outline"
                            disabled={!transferTargetByNode[n.id] || rowBusyKey === n.id}
                            onClick={() => handleReassignNode(n.id)}
                            className="h-8 text-[11px] glass border-white/10"
                          >
                            {rowBusyKey === n.id ? (
                              <Loader2 className="h-3 w-3 mr-1 animate-spin" />
                            ) : (
                              <ArrowRightLeft className="h-3 w-3 mr-1" />
                            )}
                            Reassign
                          </Button>

                          {!n.exists_on_disk && n.type === "FILE" && (
                            <Button
                              size="sm"
                              variant="ghost"
                              disabled={rowBusyKey === n.id}
                              onClick={() => handleRemoveOrphan(n.id)}
                              className="h-8 text-[11px] text-red-400 hover:bg-red-500/15"
                            >
                              Purge Orphan
                            </Button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            )}

            {/* SUB-TAB 3: BROWSE ANY HDD & ASSIGN/IMPORT TO USER */}
            {workspaceTab === "assign" && (
              <div className="space-y-6">
                <Card className="glass border-white/10 rounded-3xl p-5 sm:p-6 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <h3 className="text-base font-bold">Browse Mounted HDD Volumes</h3>
                      <p className="text-xs text-muted-foreground">
                        Explore any configured HDD root directory and select folders or files to link/import to a user.
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      <select
                        value={browseDiskId}
                        onChange={(e) => {
                          setBrowseDiskId(e.target.value)
                          browsePhysicalDisk(e.target.value, "")
                        }}
                        className="h-9 rounded-xl bg-background border border-white/15 px-3 text-xs outline-none"
                      >
                        {mappingDisks.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.name}
                          </option>
                        ))}
                      </select>

                      <Button
                        size="sm"
                        disabled={!browseDiskId || diskBrowseLoading}
                        onClick={() => browsePhysicalDisk(browseDiskId, "")}
                        className="h-9 text-xs"
                      >
                        {diskBrowseLoading ? (
                          <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                        ) : (
                          <FolderOpen className="h-3.5 w-3.5 mr-1.5" />
                        )}
                        Browse Disk
                      </Button>
                    </div>
                  </div>

                  {diskBrowseData && (
                    <div className="space-y-3">
                      <div className="flex items-center gap-1 flex-wrap text-xs">
                        <button
                          type="button"
                          onClick={() => browsePhysicalDisk(browseDiskId, "")}
                          className="px-2 py-1 rounded-lg bg-white/5 hover:bg-white/10 font-medium"
                        >
                          {diskBrowseData.disk?.name || "Disk Root"}
                        </button>
                        {(diskBrowseData.breadcrumbs || []).map((bc) => (
                          <div key={bc.subpath} className="flex items-center gap-1">
                            <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />
                            <button
                              type="button"
                              onClick={() => browsePhysicalDisk(browseDiskId, bc.subpath)}
                              className="px-2 py-1 rounded-lg bg-white/5 hover:bg-white/10 font-medium"
                            >
                              {bc.name}
                            </button>
                          </div>
                        ))}
                      </div>

                      <div className="space-y-1.5 max-h-72 overflow-y-auto pr-1">
                        {(diskBrowseData.entries || []).map((entry) => (
                          <div
                            key={entry.full_path}
                            className="flex items-center justify-between gap-2 p-2.5 rounded-xl border border-white/10 bg-white/[0.02] text-xs"
                          >
                            <div className="flex items-center gap-2 min-w-0 flex-1">
                              {entry.is_dir ? (
                                <FolderOpen className="h-4 w-4 text-amber-400 shrink-0" />
                              ) : (
                                <FileIcon className="h-4 w-4 text-primary shrink-0" />
                              )}
                              {entry.is_dir ? (
                                <button
                                  type="button"
                                  onClick={() => browsePhysicalDisk(browseDiskId, entry.relative_path)}
                                  className="font-medium hover:underline truncate text-left"
                                >
                                  {entry.name}
                                </button>
                              ) : (
                                <span className="truncate">
                                  {entry.name}
                                  {entry.db_name && entry.db_name !== entry.name && (
                                    <span className="ml-1.5 text-[10px] text-primary">
                                      (DB: {entry.db_name})
                                    </span>
                                  )}
                                </span>
                              )}
                              <span className="text-[10px] text-muted-foreground shrink-0">
                                {entry.is_dir
                                  ? `${entry.child_file_count ?? 0} files`
                                  : formatBytes(entry.size)}
                              </span>
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] ${
                                  entry.status === "synced"
                                    ? "bg-emerald-500/15 text-emerald-400"
                                    : entry.status === "trashed"
                                    ? "bg-amber-500/15 text-amber-300"
                                    : "bg-white/10 text-muted-foreground"
                                }`}
                              >
                                {entry.status === "synced"
                                  ? `Owned by ${entry.owner_username}`
                                  : entry.status === "trashed"
                                  ? `In Trash (${entry.owner_username})`
                                  : "Unmapped"}
                              </span>
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => {
                                  setAssignSourcePath(entry.full_path)
                                  setAssignTargetUserId(String(selectedUser.user_id))
                                }}
                                className="h-7 text-[11px] glass border-white/10"
                              >
                                Select Path
                              </Button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </Card>

                {/* ASSIGN PATH FORM */}
                <Card className="glass border-white/10 rounded-3xl p-5 sm:p-6 space-y-4">
                  <h3 className="text-base font-bold flex items-center gap-2">
                    <Link2 className="h-4 w-4 text-primary" />
                    Map or Import HDD Path to User Database
                  </h3>

                  <form onSubmit={handleAssignSubmit} className="space-y-3">
                    <div>
                      <label className="text-xs text-muted-foreground block mb-1">
                        Physical HDD Folder or File Path (inside configured Storage Disk)
                      </label>
                      <Input
                        value={assignSourcePath}
                        onChange={(e) => setAssignSourcePath(e.target.value)}
                        placeholder="Select an item above or paste full path e.g. /mnt/hdd/SharedMedia"
                        className="h-10 glass bg-white/5 border-white/10 text-xs font-mono"
                      />
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <div>
                        <label className="text-xs text-muted-foreground block mb-1">Target User</label>
                        <select
                          value={assignTargetUserId || selectedUser.user_id}
                          onChange={(e) => setAssignTargetUserId(e.target.value)}
                          className="w-full h-10 rounded-xl bg-background border border-white/15 px-3 text-xs outline-none"
                        >
                          {users.map((u) => (
                            <option key={u.id} value={u.id}>
                              {u.username} ({u.email})
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="text-xs text-muted-foreground block mb-1">Import Mode</label>
                        <select
                          value={assignMode}
                          onChange={(e) => setAssignMode(e.target.value)}
                          className="w-full h-10 rounded-xl bg-background border border-white/15 px-3 text-xs outline-none"
                        >
                          <option value="link_in_place">Link In-Place (Zero copy, index directly)</option>
                          <option value="copy_to_user_vault">Copy into User&apos;s Primary HDD Folder</option>
                          <option value="move_to_user_vault">Move into User&apos;s Primary HDD Folder</option>
                        </select>
                      </div>
                    </div>

                    <Button
                      type="submit"
                      disabled={assigningPathLoading || !assignSourcePath.trim()}
                      className="h-10 px-5 text-xs font-semibold"
                    >
                      {assigningPathLoading && <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />}
                      {assigningPathLoading ? "Mapping & Indexing..." : "Map & Index Data to User"}
                    </Button>
                  </form>
                </Card>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}
