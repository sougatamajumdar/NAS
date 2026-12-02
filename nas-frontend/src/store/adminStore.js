import { create } from "zustand"
import api from "@/services/api"
import { toast } from "sonner"
import { useAuthStore } from "@/store/authStore"

export const useAdminStore = create((set, get) => ({
  users: [],
  usersCount: 0,
  usersPageSize: 50,
  usersTotalPages: 1,
  usersNext: null,
  usersPrevious: null,
  userQuotas: {},

  disks: [],
  disksCount: 0,
  disksPageSize: 50,
  disksTotalPages: 1,
  disksNext: null,
  disksPrevious: null,

  backups: [],
  backupsCount: 0,
  backupsPageSize: 50,
  backupsTotalPages: 1,
  backupsNext: null,
  backupsPrevious: null,
  scannedDisks: [],

  dashboardStats: {
    users: 0,
    files: 0,
    folders: 0,
    active_disks: 0,
    host_platform: null,
  },

  systemSettings: null,
  hostPlatform: null,
  recommendedModels: [],
  ollamaStatus: {
    connected: false,
    base_url: "http://127.0.0.1:11434",
    models: [],
    model_names: [],
    error: null,
  },

  loading: false,
  scanLoading: false,
  actionLoading: false,
  settingsLoading: false,
  settingsSaving: false,
  ollamaLoading: false,
  pullingModel: null,
  testingOllama: false,
  processingDiskId: null,
  maintenanceLoading: false,

  userMappings: [],
  mappingDisks: [],
  mappingsLoading: false,
  browseData: null,
  browseLoading: false,
  diskBrowseData: null,
  diskBrowseLoading: false,
  syncingMappingId: null,
  assigningPathLoading: false,
  manipulatingLoading: false,
  userDbNodes: [],
  userDbNodesLoading: false,
  userDatabaseData: null,
  userDatabaseLoading: false,

  fetchAdminData: async () => {
    set({ loading: true })
    try {
      const [statsRes, usersRes, disksRes, backupsRes] = await Promise.all([
        api.get("/admin/dashboard/stats/"),
        api.get("/admin/users/"),
        api.get("/admin/disks/"),
        api.get("/admin/backups/"),
      ])

      set({
        dashboardStats: statsRes.data,
        hostPlatform: statsRes.data?.host_platform || get().hostPlatform,

        users: usersRes.data.results || [],
        usersCount: usersRes.data.count || 0,
        usersPageSize: usersRes.data.page_size || 50,
        usersTotalPages:
          usersRes.data.total_pages ||
          Math.max(1, Math.ceil((usersRes.data.count || 0) / (usersRes.data.page_size || 50))),
        usersNext: usersRes.data.next,
        usersPrevious: usersRes.data.previous,

        disks: disksRes.data.results || [],
        disksCount: disksRes.data.count || 0,
        disksPageSize: disksRes.data.page_size || 50,
        disksTotalPages:
          disksRes.data.total_pages ||
          Math.max(1, Math.ceil((disksRes.data.count || 0) / (disksRes.data.page_size || 50))),
        disksNext: disksRes.data.next,
        disksPrevious: disksRes.data.previous,

        backups: backupsRes.data.results || [],
        backupsCount: backupsRes.data.count || 0,
        backupsPageSize: backupsRes.data.page_size || 50,
        backupsTotalPages:
          backupsRes.data.total_pages ||
          Math.max(1, Math.ceil((backupsRes.data.count || 0) / (backupsRes.data.page_size || 50))),
        backupsNext: backupsRes.data.next,
        backupsPrevious: backupsRes.data.previous,

        loading: false,
      })
    } catch (error) {
      console.error(error)
      toast.error("Failed to load admin data")
      set({ loading: false })
    }
  },

  fetchQuotas: async () => {
    try {
      const response = await api.get("/admin/quotas/")
      const list = response.data?.data || response.data || []
      const map = {}
      if (Array.isArray(list)) {
        list.forEach((q) => {
          if (q?.user_id !== undefined) map[q.user_id] = q
        })
      }
      set({ userQuotas: map })
    } catch {
      // ignore if MongoDB offline
    }
  },

  updateUserQuota: async (userId, maxBytes) => {
    try {
      const response = await api.patch(`/admin/quotas/${userId}/`, { max_bytes: maxBytes })
      const updated = response.data?.data || response.data
      set((state) => ({
        userQuotas: {
          ...state.userQuotas,
          [userId]: updated,
        },
      }))
      toast.success("User quota updated")
      return { success: true }
    } catch (error) {
      toast.error(error?.response?.data?.error || "Failed to update quota")
      return { success: false }
    }
  },

  scanDisks: async () => {
    set({ scanLoading: true })
    try {
      const response = await api.get("/admin/disks/scan/")
      set({ scannedDisks: response.data || [] })
    } catch {
      toast.error("Failed to scan disks")
    } finally {
      set({ scanLoading: false })
    }
  },

  createUser: async (data) => {
    set({ actionLoading: true })
    try {
      await api.post("/admin/users/", data)
      toast.success("User created")
      await Promise.all([get().fetchAdminData(), get().fetchQuotas()])
      return { success: true }
    } catch (error) {
      const message =
        error?.response?.data?.detail ||
        error?.response?.data?.error ||
        error?.response?.data?.username?.[0] ||
        error?.response?.data?.email?.[0] ||
        "Failed to create user"
      toast.error(message)
      return { success: false, error: error.response?.data }
    } finally {
      set({ actionLoading: false })
    }
  },

  updateUser: async (userId, data) => {
    try {
      await api.patch(`/admin/users/${userId}/`, data)
      toast.success("User updated")
      await get().fetchAdminData()
    } catch (error) {
      console.error(error)
      toast.error("Failed to update user")
    }
  },

  deleteUser: async (userId) => {
    try {
      await api.delete(`/admin/users/${userId}/`)
      toast.success("User deleted")
      await get().fetchAdminData()
    } catch (error) {
      console.error(error)
      toast.error(error.response?.data?.error || "Delete failed")
    }
  },

  createDisk: async (data) => {
    try {
      await api.post("/admin/disks/", data)
      toast.success("Storage pool added")
      await Promise.all([get().fetchAdminData(), get().scanDisks()])
      return { success: true }
    } catch (error) {
      const msg =
        error?.response?.data?.mount_path?.[0] ||
        error?.response?.data?.error ||
        "Failed to add disk"
      toast.error(msg)
      return { success: false, error: error.response?.data }
    }
  },

  enableDisk: async (diskId) => {
    try {
      await api.patch(`/admin/disks/${diskId}/enable/`)
      toast.success("Disk enabled")
      await get().fetchAdminData()
    } catch (error) {
      console.error(error)
      toast.error("Failed to enable disk")
    }
  },

  disableDisk: async (diskId) => {
    try {
      await api.patch(`/admin/disks/${diskId}/disable/`)
      toast.success("Disk disabled")
      await get().fetchAdminData()
    } catch (error) {
      console.error(error)
      toast.error("Failed to disable disk")
    }
  },

  deleteDisk: async (diskId) => {
    try {
      await api.delete(`/admin/disks/${diskId}/`)
      toast.success("Disk deleted")
      await get().fetchAdminData()
    } catch (error) {
      console.error(error)
      toast.error(error.response?.data?.error || "Delete failed")
    }
  },

  createBackup: async (data) => {
    set({ actionLoading: true })
    try {
      await api.post("/admin/backups/", data)
      toast.success("Backup archive created")
      await get().fetchAdminData()
      return { success: true }
    } catch (error) {
      console.error(error)
      toast.error(error?.response?.data?.error || "Backup failed")
      return { success: false }
    } finally {
      set({ actionLoading: false })
    }
  },

  downloadBackup: async (backup) => {
    try {
      const response = await api.get(`/admin/backups/${backup.id}/download/`, {
        responseType: "blob",
      })
      const blobUrl = URL.createObjectURL(response.data)
      const link = document.createElement("a")
      link.href = blobUrl
      const filePart = backup.backup_file ? backup.backup_file.split(/[\\/]/).pop() : `backup_${backup.id}.zip`
      link.download = filePart
      document.body.appendChild(link)
      link.click()
      link.remove()
      URL.revokeObjectURL(blobUrl)
      toast.success("Backup archive downloaded")
    } catch (error) {
      toast.error(error?.response?.data?.error || "Backup file missing or failed to download")
    }
  },

  deleteBackup: async (backupId) => {
    try {
      await api.delete(`/admin/backups/${backupId}/`)
      toast.success("Backup archive deleted")
      await get().fetchAdminData()
    } catch (error) {
      toast.error(error?.response?.data?.error || "Failed to delete backup")
    }
  },

  runMaintenance: async (action = "all") => {
    set({ maintenanceLoading: true })
    try {
      const res = await api.post("/admin/maintenance/", { action })
      const data = res.data?.data || res.data || {}
      const parts = []
      if (data.uploads) {
        parts.push(`Cleaned ${data.uploads.cleaned_sessions ?? 0} temp upload sessions`)
      }
      if (data.trash) {
        parts.push(`Purged ${data.trash.purged_nodes ?? 0} expired trash items`)
      }
      toast.success(parts.join(" • ") || "Maintenance completed")
      await get().fetchAdminData()
      return data
    } catch (error) {
      toast.error(error?.response?.data?.error || "Maintenance action failed")
      return null
    } finally {
      set({ maintenanceLoading: false })
    }
  },

  // ======================
  // SETTINGS & OLLAMA ENGINE
  // ======================
  fetchSettings: async () => {
    set({ settingsLoading: true })
    try {
      const res = await api.get("/admin/settings/")
      const payload = res.data?.data || res.data
      set({
        systemSettings: payload.settings || null,
        hostPlatform: payload.host_platform || get().hostPlatform,
        recommendedModels: payload.recommended_models || [],
        settingsLoading: false,
      })
      return payload
    } catch (error) {
      console.error(error)
      set({ settingsLoading: false })
      return null
    }
  },

  updateSettings: async (updates) => {
    set({ settingsSaving: true })
    try {
      const res = await api.patch("/admin/settings/", updates)
      const payload = res.data?.data || res.data
      set({
        systemSettings: payload.settings || updates,
        settingsSaving: false,
      })
      useAuthStore.getState().fetchSystemConfig()
      toast.success("System & AI settings saved")
      return { success: true, data: payload }
    } catch (error) {
      set({ settingsSaving: false })
      toast.error(error?.response?.data?.error || "Failed to save settings")
      return { success: false }
    }
  },

  checkOllamaStatus: async (baseUrl = null) => {
    set({ ollamaLoading: true })
    try {
      const query = baseUrl ? `?base_url=${encodeURIComponent(baseUrl)}` : ""
      const res = await api.get(`/admin/ai/ollama/status/${query}`)
      const payload = res.data?.data || res.data
      set({
        ollamaStatus: {
          connected: Boolean(payload.connected),
          base_url: payload.base_url || baseUrl || "http://127.0.0.1:11434",
          models: payload.models || [],
          model_names: payload.model_names || [],
          error: payload.error || null,
        },
        recommendedModels: payload.recommended_models || get().recommendedModels,
        ollamaLoading: false,
      })
      return payload
    } catch (error) {
      set({ ollamaLoading: false })
      toast.error(error?.response?.data?.error || "Failed to check Ollama status")
      return null
    }
  },

  pullOllamaModel: async (modelName, baseUrl = null) => {
    set({ pullingModel: modelName })
    try {
      const res = await api.post("/admin/ai/ollama/pull/", {
        model: modelName,
        ...(baseUrl ? { base_url: baseUrl } : {}),
      })
      const payload = res.data?.data || res.data
      toast.success(`Model '${modelName}' pulled cleanly`)
      await get().checkOllamaStatus(baseUrl)
      return { success: true, data: payload }
    } catch (error) {
      toast.error(error?.response?.data?.error || `Failed to pull '${modelName}'`)
      return { success: false }
    } finally {
      set({ pullingModel: null })
    }
  },

  testOllamaConnection: async (baseUrl = null, model = null) => {
    set({ testingOllama: true })
    try {
      const res = await api.post("/admin/ai/ollama/test/", {
        ...(baseUrl ? { base_url: baseUrl } : {}),
        ...(model ? { model } : {}),
      })
      const payload = res.data?.data || res.data
      if (payload.connected && payload.model_installed && !payload.error) {
        toast.success(
          `Ollama OK (${payload.model}) — ping ${payload.ping_ms}ms, gen ${payload.generation_ms}ms`
        )
      } else if (payload.connected) {
        toast.warning(payload.error || "Ollama reachable, model check incomplete")
      } else {
        toast.error(payload.error || "Cannot reach Ollama daemon")
      }
      return payload
    } catch (error) {
      toast.error(error?.response?.data?.error || "Ollama connection test failed")
      return null
    } finally {
      set({ testingOllama: false })
    }
  },

  // ======================
  // PAGINATION HELPERS
  // ======================
  fetchDashboardStats: async () => {
    try {
      const response = await api.get("/admin/dashboard/stats/")
      set({ dashboardStats: response.data })
    } catch (error) {
      console.error(error)
    }
  },

  fetchUsersByPage: async (page) => {
    const response = await api.get(`/admin/users/?page=${page}`)
    const count = response.data.count || 0
    const pageSize = response.data.page_size || 50
    set({
      users: response.data.results || [],
      usersCount: count,
      usersPageSize: pageSize,
      usersTotalPages: response.data.total_pages || Math.max(1, Math.ceil(count / pageSize)),
      usersNext: response.data.next,
      usersPrevious: response.data.previous,
    })
  },

  fetchDisksByPage: async (page) => {
    const response = await api.get(`/admin/disks/?page=${page}`)
    const count = response.data.count || 0
    const pageSize = response.data.page_size || 50
    set({
      disks: response.data.results || [],
      disksCount: count,
      disksPageSize: pageSize,
      disksTotalPages: response.data.total_pages || Math.max(1, Math.ceil(count / pageSize)),
      disksNext: response.data.next,
      disksPrevious: response.data.previous,
    })
  },

  fetchBackupsByPage: async (page) => {
    const response = await api.get(`/admin/backups/?page=${page}`)
    const count = response.data.count || 0
    const pageSize = response.data.page_size || 50
    set({
      backups: response.data.results || [],
      backupsCount: count,
      backupsPageSize: pageSize,
      backupsTotalPages: response.data.total_pages || Math.max(1, Math.ceil(count / pageSize)),
      backupsNext: response.data.next,
      backupsPrevious: response.data.previous,
    })
  },

  // ======================
  // USER <-> HDD MAPPINGS, BROWSE & DB SYNC
  // ======================
  fetchUserMappings: async (userId = null) => {
    set({ mappingsLoading: true })
    try {
      const q = userId ? `?user_id=${userId}` : ""
      const res = await api.get(`/admin/storage-mappings/${q}`)
      const payload = res.data?.data || res.data || {}
      set({
        userMappings: payload.user_mappings || [],
        mappingDisks: payload.disks || [],
        mappingsLoading: false,
      })
      return payload
    } catch (error) {
      set({ mappingsLoading: false })
      toast.error(error?.response?.data?.error || "Failed to load user storage mappings")
      return null
    }
  },

  createUserMapping: async (data) => {
    try {
      const res = await api.post("/admin/storage-mappings/", data)
      const payload = res.data?.data || res.data || {}
      toast.success(
        payload.sync
          ? `Mapped storage & synced ${payload.sync.files_indexed || 0} files`
          : payload.created
          ? "HDD folder mapped to user"
          : "Storage mapping updated"
      )
      await Promise.all([get().fetchUserMappings(), get().fetchAdminData()])
      return { success: true, data: payload }
    } catch (error) {
      toast.error(error?.response?.data?.error || "Failed to map HDD folder to user")
      return { success: false }
    }
  },

  setPrimaryUserMapping: async (mappingId) => {
    try {
      await api.patch(`/admin/storage-mappings/${mappingId}/`, { is_primary: true })
      toast.success("Primary HDD upload folder updated")
      await get().fetchUserMappings()
      return { success: true }
    } catch (error) {
      toast.error(error?.response?.data?.error || "Failed to update primary mapping")
      return { success: false }
    }
  },

  deleteUserMapping: async (mappingId, deleteNodes = false) => {
    try {
      await api.delete(`/admin/storage-mappings/${mappingId}/?delete_nodes=${deleteNodes ? "true" : "false"}`)
      toast.success("Storage mapping removed")
      await Promise.all([get().fetchUserMappings(), get().fetchAdminData()])
      return { success: true }
    } catch (error) {
      toast.error(error?.response?.data?.error || "Failed to remove storage mapping")
      return { success: false }
    }
  },

  browseMappingDirectory: async (mappingId, subpath = "") => {
    set({ browseLoading: true })
    try {
      const q = subpath ? `?subpath=${encodeURIComponent(subpath)}` : ""
      const res = await api.get(`/admin/storage-mappings/${mappingId}/browse/${q}`)
      const payload = res.data?.data || res.data
      set({ browseData: payload, browseLoading: false })
      return payload
    } catch (error) {
      set({ browseLoading: false })
      toast.error(error?.response?.data?.error || "Failed to inspect HDD directory")
      return null
    }
  },

  browsePhysicalDisk: async (diskId, subpath = "") => {
    set({ diskBrowseLoading: true })
    try {
      const q = `?disk_id=${encodeURIComponent(diskId)}${subpath ? `&subpath=${encodeURIComponent(subpath)}` : ""}`
      const res = await api.get(`/admin/disks/browse/${q}`)
      const payload = res.data?.data || res.data
      set({ diskBrowseData: payload, diskBrowseLoading: false })
      return payload
    } catch (error) {
      set({ diskBrowseLoading: false })
      toast.error(error?.response?.data?.error || "Failed to browse disk folder")
      return null
    }
  },

  syncMappingToDb: async (mappingId, options = {}) => {
    set({ syncingMappingId: mappingId })
    try {
      const res = await api.post(`/admin/storage-mappings/${mappingId}/sync/`, options)
      const payload = res.data?.data || res.data || {}
      const sync = payload.sync || {}
      if (sync.is_empty_on_disk) {
        toast.info("Selected folder on HDD is empty (0 files, 0 folders found)")
      } else {
        const parts = []
        if ((sync.files_indexed ?? 0) > 0) parts.push(`${sync.files_indexed} added`)
        if ((sync.files_updated ?? 0) > 0) parts.push(`${sync.files_updated} updated/re-tagged`)
        if ((sync.files_restored ?? 0) > 0) parts.push(`${sync.files_restored} restored`)
        if ((sync.folders_created ?? 0) > 0) parts.push(`${sync.folders_created} folders created`)
        if ((sync.folders_linked ?? 0) > 0) parts.push(`${sync.folders_linked} folders linked`)
        if ((sync.skipped_existing ?? 0) > 0) parts.push(`${sync.skipped_existing} already in DB`)
        if ((sync.trashed_skipped ?? 0) > 0) parts.push(`${sync.trashed_skipped} in Trash`)
        if ((sync.orphans_removed ?? 0) > 0) parts.push(`${sync.orphans_removed} orphans cleaned`)
        toast.success(
          `Scanned ${sync.total_scanned_files ?? 0} files: ${parts.join(", ") || "up to date"}`
        )
      }
      if ((sync.trashed_skipped ?? 0) > 0) {
        toast.info(`${sync.trashed_skipped} file(s) are in the user's Recycle Bin — check 'Restore trashed' to restore to Drive.`)
      }
      await Promise.all([get().fetchUserMappings(), get().fetchAdminData(), get().fetchQuotas()])
      return { success: true, data: payload }
    } catch (error) {
      toast.error(error?.response?.data?.error || "Disk sync failed")
      return { success: false }
    } finally {
      set({ syncingMappingId: null })
    }
  },

  assignHddPathToUser: async (payload) => {
    set({ assigningPathLoading: true })
    try {
      const res = await api.post("/admin/storage-mappings/assign-path/", payload)
      const data = res.data?.data || res.data || {}
      const r = data.result || {}
      if (r.in_place_updated) {
        toast.success(`Updated '${r.node_name || "item"}' cleanly in user's HDD vault (no duplicate created)`)
      } else if (r.moved_physical_path) {
        toast.success(`Moved '${r.node_name || "item"}' cleanly to user's Drive & HDD vault`)
      } else {
        toast.success(`Mapped & indexed ${(r.files_indexed ?? 0) + (r.files_updated ?? 0)} item(s) to user database`)
      }
      await Promise.all([get().fetchUserMappings(), get().fetchAdminData(), get().fetchQuotas()])
      return { success: true, data }
    } catch (error) {
      toast.error(error?.response?.data?.error || "Failed to assign HDD path to user")
      return { success: false }
    } finally {
      set({ assigningPathLoading: false })
    }
  },

  fetchUserDatabase: async (userId, params = {}) => {
    if (!userId) return null
    set({ userDatabaseLoading: true })
    try {
      const sp = new URLSearchParams()
      if (params.view_mode) sp.set("view_mode", params.view_mode)
      if (params.parent_id) sp.set("parent_id", params.parent_id)
      if (params.filter) sp.set("filter", params.filter)
      if (params.q) sp.set("q", params.q)
      if (params.page) sp.set("page", String(params.page))
      if (params.page_size) sp.set("page_size", String(params.page_size))
      const qs = sp.toString() ? `?${sp.toString()}` : ""
      const res = await api.get(`/admin/user-database/${userId}/${qs}`)
      const payload = res.data?.data || res.data || null
      set({ userDatabaseData: payload, userDatabaseLoading: false })
      return payload
    } catch (error) {
      set({ userDatabaseLoading: false })
      toast.error(error?.response?.data?.error || "Failed to load user database")
      return null
    }
  },

  downloadAdminUserFile: async (userId, node) => {
    try {
      const response = await api.get(`/admin/user-database/${userId}/download/${node.id}/`, {
        responseType: "blob",
      })
      const blobUrl = URL.createObjectURL(response.data)
      const link = document.createElement("a")
      link.href = blobUrl
      link.download = node.name || "download"
      document.body.appendChild(link)
      link.click()
      link.remove()
      URL.revokeObjectURL(blobUrl)
      toast.success(`Downloaded '${node.name}'`)
    } catch (error) {
      toast.error(error?.response?.data?.error || "Failed to download user file")
    }
  },

  fetchUserDbNodes: async (userId, search = "") => {
    if (!userId) return
    set({ userDbNodesLoading: true })
    try {
      const q = search ? `&q=${encodeURIComponent(search)}` : ""
      const res = await api.get(`/admin/storage-mappings/manipulate/?user_id=${userId}${q}`)
      const payload = res.data?.data || res.data || {}
      set({ userDbNodes: payload.nodes || [], userDbNodesLoading: false })
    } catch (error) {
      set({ userDbNodesLoading: false })
      toast.error(error?.response?.data?.error || "Failed to load user database map")
    }
  },

  manipulateMapping: async (payload) => {
    set({ manipulatingLoading: true })
    try {
      const res = await api.post("/admin/storage-mappings/manipulate/", payload)
      const data = res.data?.data || res.data || {}
      toast.success("Database & storage updated cleanly")
      await Promise.all([get().fetchUserMappings(), get().fetchAdminData(), get().fetchQuotas()])
      return { success: true, data }
    } catch (error) {
      toast.error(error?.response?.data?.error || "Operation failed")
      return { success: false }
    } finally {
      set({ manipulatingLoading: false })
    }
  },
}))
