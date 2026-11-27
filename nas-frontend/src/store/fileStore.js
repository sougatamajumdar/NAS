import { create } from "zustand"
import { persist } from "zustand/middleware"
import api from "@/services/api"
import { toast } from "sonner"
import { storeAction } from "@/store/storeActions"
import generateId from "@/utils/generateid.js"
import {
  sha256,
  createChunks,
} from "@/utils/uploadUtils"


const fetchControllers = new Map()

function getCSRFTokenFromCookie() {
  if (typeof document === "undefined") return null
  const cookies = document.cookie.split(";")
  for (let cookie of cookies) {
    cookie = cookie.trim()
    if (cookie.startsWith("csrftoken=")) {
      return cookie.substring("csrftoken=".length)
    }
  }
  return null
}

export const useFileStore = create(
  persist(
    (set, get) => ({

      nodes: [],
      currentFolder: null,

      fileLoading: false,

      uploads: [],
      folderStack: [],
      sharedNodes: [],
      sharedByMeNodes: [],

      searchQuery: "",

      searchLoading: false,

      searchMode: false,

      previewFile: null,
      previewOpen: false,
      previewUrl: null,
      previewLoading: false,
      previewError: null,

      storageStats: null,
      // disk status
      diskStatus: [],
      diskStatusMap: {},
      diskStatusLoading: false,
      hasActiveDisk: false,
      canAllocateDisk: false,

      pagination: {
        count: 0,
        next: null,
        previous: null,
        currentPage: 1,
        pageSize: 24,
        totalPages: 1,
      },

      // Selection state for batch operations
      selectedNodeIds: [],

      // Trash (Recycle Bin)
      trashNodes: [],
      trashLoading: false,
      trashPagination: {
        count: 0,
        next: null,
        previous: null,
        currentPage: 1,
        pageSize: 24,
        totalPages: 1,
      },

      // Starred
      starredNodes: [],
      starredLoading: false,
      starredPagination: {
        count: 0,
        next: null,
        previous: null,
        currentPage: 1,
        pageSize: 24,
        totalPages: 1,
      },

      // User Tags
      userTags: [],

      // Quota & Health
      userQuota: null,
      diskHealth: null,

      // Activity logs
      activityLogs: [],
      activityLoading: false,

      // UI View, Sort, & Filter preferences
      viewMode: "grid", // 'grid' | 'list'
      sortBy: "name",   // 'name' | 'date' | 'size' | 'type'
      sortOrder: "asc", // 'asc' | 'desc'
      filterType: "all", // 'all' | 'folder' | 'image' | 'video' | 'audio' | 'document' | 'archive'

      // AI States
      aiLoading: false,
      aiSearchResults: [],
      aiSummary: null,
      aiChatMessages: [],
      aiDuplicates: [],
      aiStatus: null,
      aiAllFiles: [],

      sharedPagination: {
        count: 0,
        next: null,
        previous: null,
        currentPage: 1,
        pageSize: 50,
        totalPages: 1,
      },

      sharedByMePagination: {
        count: 0,
        next: null,
        previous: null,
        currentPage: 1,
        pageSize: 50,
        totalPages: 1,
      },
      // =========================
      // UPLOAD HELPERS
      // =========================

      addUpload: (upload) => {
        set((state) => ({
          uploads: [...state.uploads, upload],
        }))
      },

      updateUpload: (localId, data) => {
        set((state) => ({
          uploads: state.uploads.map((upload) =>
            upload.localId === localId
              ? { ...upload, ...data }
              : upload
          ),
        }))
      },

      removeUpload: (localId) => {
        set((state) => ({
          uploads: state.uploads.filter(
            (upload) =>
              upload.localId !== localId
          ),
        }))
      },

      getUpload: (localId) => {
        return get().uploads.find(
          (upload) =>
            upload.localId === localId
        )
      },

      // =========================
      // FETCH NODES
      // =========================

      fetchNodes: async (
        parentId = null,
        page = 1,
        pageSize = null
      ) => {

        const effectivePageSize = pageSize || get().pagination.pageSize || 24

        const requestKey =
          `${parentId || "root"}-${page}-${effectivePageSize}`

        if (fetchControllers.has(requestKey)) {

          fetchControllers
            .get(requestKey)
            .abort()
        }

        const controller =
          new AbortController()

        fetchControllers.set(
          requestKey,
          controller
        )

        set({
          fileLoading: true,
          searchMode: false,
        })

        try {

          const params =
            new URLSearchParams()

          params.append("page", page)
          params.append("page_size", effectivePageSize)

          if (parentId) {
            params.append(
              "parent_id",
              parentId
            )
          }

          const response =
            await api.get(
              `/nodes/?${params.toString()}`,
              {
                signal:
                  controller.signal
              }
            )

          const count = response.data.count || 0
          const resolvedPageSize = response.data.page_size || effectivePageSize
          const totalPages = response.data.total_pages || Math.max(1, Math.ceil(count / resolvedPageSize))
          const currentPage = response.data.current_page || page
          const invalidParent = Boolean(response.data?.parent_not_found)

          set((state) => ({
            nodes: response.data.results || [],
            currentFolder: invalidParent ? null : parentId,
            folderStack: invalidParent ? [] : state.folderStack,

            pagination: {
              count,
              next: response.data.next,
              previous: response.data.previous,
              currentPage,
              pageSize: resolvedPageSize,
              totalPages,
            },
          }))

        } catch (error) {

          if (
            error.name ===
              "CanceledError" ||
            error.code ===
              "ERR_CANCELED"
          ) {
            return
          }

          console.error(error)

        } finally {

          fetchControllers.delete(
            requestKey
          )

          set({
            fileLoading: false
          })
        }
      },

      // =========================
      // SEARCH
      // =========================

      setSearchQuery: (value) => {

        set({
          searchQuery: value
        })
      },

      clearSearch: async () => {

        const currentFolder =
          get().currentFolder

        set({
          searchQuery: "",
          searchMode: false,
        })

        await get().fetchNodes(
          currentFolder,
          1
        )
      },

      searchNodes: async (
        query,
        page = 1,
        pageSize = null
      ) => {

        if (!query.trim()) {

          get().clearSearch()

          return
        }

        const effectivePageSize = pageSize || get().pagination.pageSize || 24

        set({
          searchLoading: true,
          searchMode: true,
        })

        try {

          const currentFolder =
            get().currentFolder

          const params =
            new URLSearchParams()

          params.append("q", query)
          params.append("page", page)
          params.append("page_size", effectivePageSize)

          if (currentFolder) {

            params.append(
              "parent_id",
              currentFolder
            )
          }

          const response =
            await api.get(
              `/search/?${params.toString()}`
            )

          const count = response.data.count || 0
          const resolvedPageSize = response.data.page_size || effectivePageSize
          const totalPages = response.data.total_pages || Math.max(1, Math.ceil(count / resolvedPageSize))
          const currentPage = response.data.current_page || page

          set({
            nodes: response.data.results || [],

            pagination: {
              count,
              next: response.data.next,
              previous: response.data.previous,
              currentPage,
              pageSize: resolvedPageSize,
              totalPages,
            },
          })

        } catch (error) {

          console.error(error)

        } finally {

          set({
            searchLoading: false
          })
        }
      },

      // =========================
      // CREATE FOLDER
      // =========================

      createFolder: async (data) => {
        const validation = await get().validateDiskOperation({
          operation: "create",
        })
        if (!validation.valid) {
          throw new Error(validation.error)
        }
        return await storeAction({

          action: async () => {

            await api.post(
              "/nodes/",
              data
            )

            await get().fetchNodes(
              get().currentFolder,
              get().pagination.currentPage || 1
            )
          },

          set,

          successMessage:
            "Folder created",

          errorMessage:
            "Failed to create folder",

          showSuccess: true,
        })
      },
            // =========================
      // DELETE
      // =========================

      deleteNode: async (nodeId) => {
        const validation = await get().validateDiskOperation({
          operation: "delete",
        });
        if (!validation.valid) {
          throw new Error(validation.error)
        }
        return await storeAction({

          action: async () => {

            await api.delete(
              `/delete/${nodeId}/`
            )

            await get().fetchNodes(
              get().currentFolder,
              get().pagination.currentPage || 1
            )
            get().fetchUserQuota()
          },

          set,

          successMessage:
            "Moved to trash",

          errorMessage:
            "Delete failed",

          showSuccess: true,
        })
      },

      // =========================
      // RENAME & MOVE
      // =========================

      renameNode: async (nodeId, name) => {
        return await storeAction({
          action: async () => {
            await api.patch(`/rename/${nodeId}/`, { name })
            await get().fetchNodes(
              get().currentFolder,
              get().pagination.currentPage || 1
            )
          },
          set,
          successMessage: "Renamed successfully",
          errorMessage: "Failed to rename",
          showSuccess: true,
        })
      },

      moveNode: async (nodeId, parentId) => {
        return await storeAction({
          action: async () => {
            await api.patch(`/move/${nodeId}/`, {
              parent_id: parentId || null,
            })
            await get().fetchNodes(
              get().currentFolder,
              get().pagination.currentPage || 1
            )
          },
          set,
          successMessage: "Moved successfully",
          errorMessage: "Failed to move node",
          showSuccess: true,
        })
      },

      // =========================
      // SELECTION (BATCH)
      // =========================

      toggleSelectNode: (nodeId) => {
        const { selectedNodeIds } = get()
        if (selectedNodeIds.includes(nodeId)) {
          set({
            selectedNodeIds: selectedNodeIds.filter((id) => id !== nodeId),
          })
        } else {
          set({
            selectedNodeIds: [...selectedNodeIds, nodeId],
          })
        }
      },

      selectAllNodes: (nodeIds) => {
        set({ selectedNodeIds: nodeIds || [] })
      },

      clearSelection: () => {
        set({ selectedNodeIds: [] })
      },

      batchDelete: async (nodeIds) => {
        const ids = nodeIds || get().selectedNodeIds
        if (!ids.length) return
        return await storeAction({
          action: async () => {
            await api.post("/nodes/batch-delete/", { node_ids: ids })
            get().clearSelection()
            await get().fetchNodes(
              get().currentFolder,
              get().pagination.currentPage || 1
            )
            get().fetchUserQuota()
          },
          set,
          successMessage: `Deleted ${ids.length} items`,
          errorMessage: "Failed to batch delete",
          showSuccess: true,
        })
      },

      batchMove: async (nodeIds, targetFolderId) => {
        const ids = nodeIds || get().selectedNodeIds
        if (!ids.length) return
        return await storeAction({
          action: async () => {
            await api.post("/nodes/batch-move/", {
              node_ids: ids,
              target_parent_id: targetFolderId || null,
            })
            get().clearSelection()
            await get().fetchNodes(
              get().currentFolder,
              get().pagination.currentPage || 1
            )
          },
          set,
          successMessage: `Moved ${ids.length} items`,
          errorMessage: "Failed to batch move",
          showSuccess: true,
        })
      },

      batchDownload: async (nodeIds) => {
        const ids = nodeIds || get().selectedNodeIds
        if (!ids.length) return
        try {
          toast.info("Preparing ZIP archive...")
          const response = await api.post(
            "/nodes/batch-download/",
            { node_ids: ids },
            { responseType: "blob" }
          )
          const blobUrl = URL.createObjectURL(response.data)
          const link = document.createElement("a")
          link.href = blobUrl
          link.download = `nas_batch_${Date.now()}.zip`
          document.body.appendChild(link)
          link.click()
          link.remove()
          URL.revokeObjectURL(blobUrl)
          toast.success("Download started")
        } catch (error) {
          console.error(error)
          toast.error("Failed to download ZIP")
        }
      },

      // =========================
      // VIEW, SORT & FILTER
      // =========================

      setViewMode: (mode) => set({ viewMode: mode }),
      setSortBy: (sortBy) =>
        set((state) => ({
          sortBy,
          sortOrder: state.sortBy === sortBy && state.sortOrder === "asc" ? "desc" : "asc",
        })),
      setSortOrder: (sortOrder) => set({ sortOrder }),
      setFilterType: (filterType) => set({ filterType }),
      clearActivityLogs: () => set({ activityLogs: [] }),

      // =========================
      // TRASH (RECYCLE BIN)
      // =========================

      fetchTrashNodes: async (page = 1, pageSize = null) => {
        const effectivePageSize = pageSize || get().trashPagination.pageSize || 24
        set({ trashLoading: true })
        try {
          const response = await api.get(`/trash/?page=${page}&page_size=${effectivePageSize}`)
          const list = Array.isArray(response.data)
            ? response.data
            : Array.isArray(response.data?.results)
            ? response.data.results
            : []
          const count = response.data?.count ?? list.length
          const resolvedPageSize = response.data?.page_size || effectivePageSize
          const totalPages = response.data?.total_pages || Math.max(1, Math.ceil(count / resolvedPageSize))
          set({
            trashNodes: list,
            trashPagination: {
              count,
              next: response.data?.next || null,
              previous: response.data?.previous || null,
              currentPage: response.data?.current_page || page,
              pageSize: resolvedPageSize,
              totalPages,
            },
          })
        } catch (error) {
          console.error(error)
          toast.error("Failed to load trash")
          set({ trashNodes: [] })
        } finally {
          set({ trashLoading: false })
        }
      },

      restoreTrashNode: async (nodeId) => {
        return await storeAction({
          action: async () => {
            await api.post(`/trash/${nodeId}/restore/`)
            await get().fetchTrashNodes(get().trashPagination.currentPage || 1)
            await get().fetchNodes(get().currentFolder, get().pagination.currentPage || 1)
          },
          set,
          successMessage: "Restored successfully",
          errorMessage: "Failed to restore item",
          showSuccess: true,
        })
      },

      deleteTrashNode: async (nodeId) => {
        return await storeAction({
          action: async () => {
            await api.delete(`/trash/${nodeId}/delete/`)
            await get().fetchTrashNodes(get().trashPagination.currentPage || 1)
            get().fetchUserQuota()
          },
          set,
          successMessage: "Permanently deleted",
          errorMessage: "Failed to permanently delete item",
          showSuccess: true,
        })
      },

      emptyTrash: async () => {
        return await storeAction({
          action: async () => {
            await api.delete("/trash/")
            set({
              trashNodes: [],
              trashPagination: { count: 0, next: null, previous: null, currentPage: 1, pageSize: 50, totalPages: 1 },
            })
            get().fetchUserQuota()
          },
          set,
          successMessage: "Trash emptied",
          errorMessage: "Failed to empty trash",
          showSuccess: true,
        })
      },

      batchRestoreTrash: async (nodeIds = [], onProgress = null) => {
        if (!nodeIds.length) return { success: true, restored: 0 }
        let restored = 0
        for (let i = 0; i < nodeIds.length; i++) {
          onProgress?.({ current: i + 1, total: nodeIds.length })
          try {
            await api.post(`/trash/${nodeIds[i]}/restore/`)
            restored++
          } catch (error) {
            console.error(error)
          }
        }
        await Promise.all([
          get().fetchTrashNodes(get().trashPagination.currentPage || 1),
          get().fetchNodes(get().currentFolder, get().pagination.currentPage || 1),
        ])
        if (restored > 0) {
          toast.success(`Restored ${restored} item${restored === 1 ? "" : "s"}`)
        } else {
          toast.error("Failed to restore selected items")
        }
        return { success: restored > 0, restored }
      },

      batchDeleteTrash: async (nodeIds = [], onProgress = null) => {
        if (!nodeIds.length) return { success: true, deleted: 0 }
        let deleted = 0
        for (let i = 0; i < nodeIds.length; i++) {
          onProgress?.({ current: i + 1, total: nodeIds.length })
          try {
            await api.delete(`/trash/${nodeIds[i]}/delete/`)
            deleted++
          } catch (error) {
            console.error(error)
          }
        }
        await get().fetchTrashNodes(get().trashPagination.currentPage || 1)
        get().fetchUserQuota()
        if (deleted > 0) {
          toast.success(`Permanently deleted ${deleted} item${deleted === 1 ? "" : "s"}`)
        } else {
          toast.error("Failed to permanently delete selected items")
        }
        return { success: deleted > 0, deleted }
      },

      // =========================
      // STARRED
      // =========================

      fetchStarredNodes: async (page = 1, pageSize = null) => {
        const effectivePageSize = pageSize || get().starredPagination.pageSize || 24
        set({ starredLoading: true })
        try {
          const response = await api.get(`/nodes/starred/?page=${page}&page_size=${effectivePageSize}`)
          const list = Array.isArray(response.data)
            ? response.data
            : Array.isArray(response.data?.results)
            ? response.data.results
            : []
          const count = response.data?.count ?? list.length
          const resolvedPageSize = response.data?.page_size || effectivePageSize
          const totalPages = response.data?.total_pages || Math.max(1, Math.ceil(count / resolvedPageSize))
          set({
            starredNodes: list,
            starredPagination: {
              count,
              next: response.data?.next || null,
              previous: response.data?.previous || null,
              currentPage: response.data?.current_page || page,
              pageSize: resolvedPageSize,
              totalPages,
            },
          })
        } catch (error) {
          console.error(error)
          toast.error("Failed to load starred files")
          set({ starredNodes: [] })
        } finally {
          set({ starredLoading: false })
        }
      },

      toggleStar: async (nodeId) => {
        try {
          const response = await api.post(`/nodes/${nodeId}/star/`)
          const payload = response.data?.data ?? response.data
          const isStarred = Boolean(payload?.is_starred)
          set((state) => {
            const fullNode = state.nodes.find((n) => n.id === nodeId)
            const alreadyInStarred = state.starredNodes.some((n) => n.id === nodeId)
            return {
              nodes: state.nodes.map((n) =>
                n.id === nodeId ? { ...n, is_starred: isStarred } : n
              ),
              starredNodes: isStarred
                ? alreadyInStarred
                  ? state.starredNodes.map((n) =>
                      n.id === nodeId ? { ...n, is_starred: true } : n
                    )
                  : fullNode
                  ? [{ ...fullNode, is_starred: true }, ...state.starredNodes]
                  : state.starredNodes
                : state.starredNodes.filter((n) => n.id !== nodeId),
              previewFile:
                state.previewFile?.id === nodeId
                  ? { ...state.previewFile, is_starred: isStarred }
                  : state.previewFile,
            }
          })
          toast.success(isStarred ? "Added to Starred" : "Removed from Starred")
        } catch (error) {
          console.error(error)
          toast.error("Failed to update star")
        }
      },

      // =========================
      // TAGS
      // =========================

      fetchUserTags: async () => {
        try {
          const response = await api.get("/tags/")
          const payload = response.data?.data ?? response.data
          const tags = Array.isArray(payload?.tags)
            ? payload.tags
            : Array.isArray(payload)
            ? payload
            : []
          set({ userTags: tags })
        } catch (error) {
          console.error(error)
          set({ userTags: [] })
        }
      },

      updateNodeTags: async (nodeId, tags) => {
        try {
          const response = await api.post(`/nodes/${nodeId}/tags/`, { tags })
          const payload = response.data?.data ?? response.data
          const updatedTags = Array.isArray(payload?.tags) ? payload.tags : tags
          set((state) => ({
            nodes: state.nodes.map((n) =>
              n.id === nodeId ? { ...n, tags: updatedTags } : n
            ),
            previewFile:
              state.previewFile?.id === nodeId
                ? { ...state.previewFile, tags: updatedTags }
                : state.previewFile,
          }))
          toast.success("Tags updated")
        } catch (error) {
          console.error(error)
          toast.error("Failed to update tags")
        }
      },

      // =========================
      // PUBLIC SHARE
      // =========================

      createPublicShare: async (shareData) => {
        try {
          const response = await api.post("/public/shares/", shareData)
          toast.success("Public share link created!")
          return response.data?.data ?? response.data
        } catch (error) {
          console.error(error)
          toast.error("Failed to create public link")
          throw error
        }
      },

      fetchPublicShares: async (nodeId) => {
        try {
          const params = nodeId ? `?node_id=${nodeId}` : ""
          const response = await api.get(`/public/shares/${params}`)
          const payload = response.data?.data ?? response.data
          return Array.isArray(payload)
            ? payload
            : Array.isArray(payload?.results)
            ? payload.results
            : []
        } catch (error) {
          console.error(error)
          return []
        }
      },

      revokePublicShare: async (shareId) => {
        try {
          await api.delete(`/public/shares/${shareId}/revoke/`)
          toast.success("Public share link revoked")
        } catch (error) {
          console.error(error)
        }
      },

      // =========================
      // AI ASSISTANT FEATURES
      // =========================

      aiSemanticSearch: async (query) => {
        set({ aiLoading: true })
        try {
          const response = await api.post("/ai/semantic-search/", { query, q: query })
          const results = Array.isArray(response.data?.data)
            ? response.data.data
            : Array.isArray(response.data?.results)
            ? response.data.results
            : Array.isArray(response.data)
            ? response.data
            : []
          set({ aiSearchResults: results })
          return results
        } catch (error) {
          console.warn("AI search warning:", error?.message || error)
          toast.error("AI Semantic search failed")
          return []
        } finally {
          set({ aiLoading: false })
        }
      },

      fetchAllFilesForAI: async () => {
        try {
          const response = await api.get("/nodes/?type=FILE&all_files=true&page_size=200")
          const files = Array.isArray(response.data?.results)
            ? response.data.results
            : Array.isArray(response.data)
            ? response.data
            : []
          set({ aiAllFiles: files })
          return files
        } catch (error) {
          console.warn("Failed to load files for AI Suite:", error?.message || error)
          return []
        }
      },

      aiSummarize: async (nodeId) => {
        set({ aiLoading: true })
        try {
          const response = await api.post(`/ai/summarize/${nodeId}/`, { node_id: nodeId, file_id: nodeId })
          const data = response.data?.data || response.data
          const summary = data?.summary || data?.ai_summary
          const tags = data?.suggested_tags || data?.ai_tags
          const updateNode = (n) =>
            n.id === nodeId
              ? {
                  ...n,
                  ai_summary: summary || n.ai_summary,
                  ai_tags: tags || n.ai_tags,
                }
              : n
          set((state) => ({
            aiSummary: data,
            nodes: state.nodes.map(updateNode),
            aiAllFiles: state.aiAllFiles.map(updateNode),
            previewFile:
              state.previewFile?.id === nodeId
                ? {
                    ...state.previewFile,
                    ai_summary: summary || state.previewFile.ai_summary,
                    ai_tags: tags || state.previewFile.ai_tags,
                  }
                : state.previewFile,
          }))
          toast.success("Summary generated!")
          return data
        } catch (error) {
          console.warn("AI summarize warning:", error?.message || error)
          const errDetail =
            error?.response?.data?.error ||
            error?.response?.data?.message ||
            "Failed to generate AI summary"
          toast.error(errDetail)
        } finally {
          set({ aiLoading: false })
        }
      },

      aiChat: async (message, nodeIds = []) => {
        const userMsg = { role: "user", content: message, timestamp: new Date().toISOString() }
        set((state) => ({
          aiChatMessages: [...state.aiChatMessages, userMsg],
          aiLoading: true,
        }))
        try {
          const response = await api.post("/ai/chat/", {
            message,
            question: message,
            node_ids: nodeIds,
          })
          const data = response.data?.data || response.data
          const sources = data?.sources || data?.citations || []
          const botMsg = {
            role: "assistant",
            content: data?.answer || "No response generated.",
            sources: sources,
            citations: sources,
            model: data?.model || "ai",
            timestamp: new Date().toISOString(),
          }
          set((state) => ({
            aiChatMessages: [...state.aiChatMessages, botMsg],
          }))
          return botMsg
        } catch (error) {
          console.warn("AI chat warning:", error?.message || error)
          const errorMsg = {
            role: "assistant",
            content: "Sorry, I encountered an error answering your question. Please ensure your files are uploaded and indexed.",
            timestamp: new Date().toISOString(),
          }
          set((state) => ({
            aiChatMessages: [...state.aiChatMessages, errorMsg],
          }))
        } finally {
          set({ aiLoading: false })
        }
      },

      aiChatStream: async (message, nodeIds = []) => {
        const userMsg = { role: "user", content: message, timestamp: new Date().toISOString() }
        const assistantId = generateId()
        const placeholderMsg = {
          id: assistantId,
          role: "assistant",
          content: "",
          sources: [],
          citations: [],
          streaming: true,
          timestamp: new Date().toISOString(),
        }
        set((state) => ({
          aiChatMessages: [...state.aiChatMessages, userMsg, placeholderMsg],
          aiLoading: true,
        }))

        const updateAssistant = (updater) => {
          set((state) => ({
            aiChatMessages: state.aiChatMessages.map((m) =>
              m.id === assistantId ? updater(m) : m
            ),
          }))
        }

        try {
          const baseURL = api.defaults.baseURL || (import.meta.env.DEV ? "http://localhost:8000/api" : "/api")
          const csrfToken = getCSRFTokenFromCookie()
          const res = await fetch(`${baseURL}/ai/chat/stream/`, {
            method: "POST",
            credentials: "include",
            headers: {
              "Content-Type": "application/json",
              ...(csrfToken ? { "X-CSRFToken": csrfToken } : {}),
            },
            body: JSON.stringify({
              message,
              question: message,
              node_ids: nodeIds,
            }),
          })

          if (!res.ok || !res.body) {
            const response = await api.post("/ai/chat/", {
              message,
              question: message,
              node_ids: nodeIds,
            })
            const data = response.data?.data || response.data
            const sources = data?.sources || data?.citations || []
            updateAssistant((m) => ({
              ...m,
              content: data?.answer || "No response generated.",
              sources,
              citations: sources,
              model: data?.model || "ai",
              streaming: false,
            }))
            return
          }

          const reader = res.body.getReader()
          const decoder = new TextDecoder()
          let buffer = ""

          while (true) {
            const { value, done } = await reader.read()
            if (done) break
            buffer += decoder.decode(value, { stream: true })
            const events = buffer.split("\n\n")
            buffer = events.pop() || ""

            for (const rawEvent of events) {
              const lines = rawEvent.split("\n")
              for (const line of lines) {
                if (!line.startsWith("data: ")) continue
                const jsonStr = line.slice(6).trim()
                if (!jsonStr) continue
                try {
                  const evt = JSON.parse(jsonStr)
                  if (evt.type === "meta") {
                    const sources = evt.sources || evt.citations || []
                    updateAssistant((m) => ({
                      ...m,
                      sources,
                      citations: sources,
                      model: evt.model || m.model,
                    }))
                  } else if (evt.type === "token") {
                    updateAssistant((m) => ({
                      ...m,
                      content: (m.content || "") + (evt.delta || ""),
                    }))
                  } else if (evt.type === "replace") {
                    updateAssistant((m) => ({
                      ...m,
                      content: evt.content || m.content,
                    }))
                  } else if (evt.type === "done") {
                    const sources = evt.sources || evt.citations
                    updateAssistant((m) => ({
                      ...m,
                      content: evt.answer ?? m.content,
                      sources: sources || m.sources,
                      citations: sources || m.citations,
                      model: evt.model || m.model,
                      streaming: false,
                    }))
                  }
                } catch {
                  // Ignore malformed partial SSE frame
                }
              }
            }
          }

          updateAssistant((m) => ({
            ...m,
            streaming: false,
            content: m.content || "No response generated.",
          }))
        } catch (error) {
          console.warn("AI chat stream warning:", error?.message || error)
          updateAssistant((m) => ({
            ...m,
            streaming: false,
            content:
              m.content ||
              "Sorry, I encountered an error answering your question. Please ensure your files are uploaded and indexed.",
          }))
        } finally {
          set({ aiLoading: false })
        }
      },

      clearAiChat: () => {
        set({ aiChatMessages: [] })
      },

      aiScanDuplicates: async () => {
        set({ aiLoading: true })
        try {
          const response = await api.get("/ai/duplicates/")
          const resData = response.data?.data || response.data
          const dupes = Array.isArray(resData?.groups)
            ? resData.groups
            : Array.isArray(resData?.duplicates)
            ? resData.duplicates
            : Array.isArray(resData)
            ? resData
            : []
          set({ aiDuplicates: dupes })
          if (dupes.length === 0) {
            toast.info("Storage is optimized! No duplicate files detected.")
          } else {
            toast.success(`Found ${dupes.length} duplicate file group${dupes.length > 1 ? "s" : ""}!`)
          }
          return dupes
        } catch (error) {
          console.warn("AI scan duplicates warning:", error?.message || error)
          toast.error("Failed to scan duplicates")
          set({ aiDuplicates: [] })
        } finally {
          set({ aiLoading: false })
        }
      },

      aiOcr: async (nodeId) => {
        set({ aiLoading: true })
        try {
          toast.info("Scanning document for OCR text...")
          const response = await api.post(`/ai/ocr/${nodeId}/`, { node_id: nodeId, file_id: nodeId })
          const data = response.data?.data || response.data
          if (data?.detected) {
            toast.success(data?.message || "OCR extraction complete!")
          } else {
            toast.warning(data?.message || "No readable text detected in this file.")
          }
          const updateNode = (n) =>
            n.id === nodeId
              ? {
                  ...n,
                  ocr_text: data?.detected ? data?.ocr_text || "" : "",
                  ai_tags: data?.ai_tags || n.ai_tags,
                }
              : n
          set((state) => ({
            nodes: state.nodes.map(updateNode),
            aiAllFiles: state.aiAllFiles.map(updateNode),
            previewFile:
              state.previewFile?.id === nodeId
                ? {
                    ...state.previewFile,
                    ocr_text: data?.detected ? data?.ocr_text || "" : "",
                    ai_tags: data?.ai_tags || state.previewFile.ai_tags,
                  }
                : state.previewFile,
          }))
          return data
        } catch (error) {
          console.warn("AI OCR warning:", error?.message || error)
          toast.error(error?.response?.data?.error || "Failed to extract OCR text")
        } finally {
          set({ aiLoading: false })
        }
      },

      aiAutoTag: async (nodeId) => {
        set({ aiLoading: true })
        try {
          const response = await api.post(`/ai/auto-tag/${nodeId}/`, { node_id: nodeId, file_id: nodeId })
          const data = response.data?.data || response.data
          const tags = data?.ai_tags || data?.tags || []
          toast.success("Auto-tagged successfully!")
          const updateNode = (n) =>
            n.id === nodeId
              ? {
                  ...n,
                  tags: tags.length ? tags : n.tags,
                  ai_tags: tags.length ? tags : n.ai_tags,
                }
              : n
          set((state) => ({
            nodes: state.nodes.map(updateNode),
            aiAllFiles: state.aiAllFiles.map(updateNode),
          }))
          return data
        } catch (error) {
          console.warn("AI autotag warning:", error?.message || error)
          toast.error("Auto-tagging failed")
        } finally {
          set({ aiLoading: false })
        }
      },

      fetchAiStatus: async () => {
        try {
          const response = await api.get("/ai/status/")
          const data = response.data?.data || response.data
          set({ aiStatus: data })
          return data
        } catch (error) {
          console.warn("AI status fetch warning:", error?.message || error)
          set({
            aiStatus: {
              ai_engine: "local_nlp",
              engine_label: "Local Salience NLP (Offline)",
              ollama_connected: false,
              model: "local_nlp",
            },
          })
        }
      },

      // =========================
      // QUOTA, HEALTH, & ACTIVITY
      // =========================

      fetchUserQuota: async () => {
        try {
          const response = await api.get("/user/quota/")
          set({ userQuota: response.data })
          return response.data
        } catch (error) {
          console.error(error)
        }
      },

      fetchDiskHealth: async () => {
        try {
          const response = await api.get("/disks/health/")
          const payload = response.data
          const disks = Array.isArray(payload?.disks)
            ? payload.disks
            : Array.isArray(payload)
            ? payload
            : []
          set({ diskHealth: disks })
          return payload
        } catch (error) {
          console.warn("Disk health check unavailable:", error?.message || error)
          set({ diskHealth: [] })
          return { disks: [] }
        }
      },

      fetchActivityLogs: async () => {
        set({ activityLoading: true })
        try {
          const response = await api.get("/activity/")
          const logs = Array.isArray(response.data)
            ? response.data
            : Array.isArray(response.data?.results)
            ? response.data.results
            : []
          set({ activityLogs: logs })
        } catch (error) {
          console.error(error)
          set({ activityLogs: [] })
        } finally {
          set({ activityLoading: false })
        }
      },

      // =========================
      // SHARED
      // =========================

      fetchSharedNodes: async (page = 1) => {
        try {
          const response = await api.get(`/shared/?page=${page}`)
          const count = response.data.count || 0
          const pageSize = response.data.page_size || 50
          const totalPages = response.data.total_pages || Math.max(1, Math.ceil(count / pageSize))

          set({
            sharedNodes: response.data.results || [],
            sharedPagination: {
              count,
              next: response.data.next,
              previous: response.data.previous,
              currentPage: response.data.current_page || page,
              pageSize,
              totalPages,
            },
          })
        } catch (error) {
          console.error(error)
          set({ sharedNodes: [] })
        }
      },
      fetchSharedByMeNodes: async (page = 1) => {
        try {
          const response = await api.get(`/share/my/?page=${page}`)
          const count = response.data.count || 0
          const pageSize = response.data.page_size || 50
          const totalPages = response.data.total_pages || Math.max(1, Math.ceil(count / pageSize))

          set({
            sharedByMeNodes: response.data.results || [],
            sharedByMePagination: {
              count,
              next: response.data.next,
              previous: response.data.previous,
              currentPage: response.data.current_page || page,
              pageSize,
              totalPages,
            },
          })
        } catch (error) {
          console.error(error)
        }
      },
      unshareNode: async (shareId) => {
        return await storeAction({
          action: async () => {
            await api.delete(`/share/${shareId}/`)
            await get().fetchSharedByMeNodes(
              get().sharedByMePagination.currentPage || 1
            )
          },

          set,

          successMessage:
            "Access removed",

          errorMessage:
            "Failed to remove access",

          showSuccess: true,
        })
      },
      // =========================
      // STORAGE STATS
      // =========================

      getStorageStats: () => {

        const { nodes } = get()

        const files = nodes.filter(
          (n) => n.type === "FILE"
        )

        const folders =
          nodes.filter(
            (n) =>
              n.type === "FOLDER"
          )

        const totalSize =
          files.reduce(
            (acc, file) =>
              acc + file.size,
            0
          )

        return {
          totalFiles:
            files.length,

          totalFolders:
            folders.length,

          totalSize,
        }
      },

      fetchStorageStats: async () => {
        const response =
          await api.get("/storage/stats/")

        set({
          storageStats: response.data
        })
      },
      // =========================
      // UPLOAD FILE
      // =========================
      uploadFile: async (
        file,
        parentId = null,
        conflictMode = "fail"
      ) => {

        const localId =
          generateId()

        const controller =
          new AbortController()

        try {

          get().addUpload({
            localId,

            uploadId: null,

            file,
            parentId,

            name: file.name,
            size: file.size,

            progress: 0,

            uploadedChunks: 0,
            totalChunks: 0,

            status: "hashing",

            speed: 0,
            remaining: 0,

            error: null,

            controller,

            uploadedBytes: 0,

            startedAt: Date.now(),
          })
          const validation =
            await get().validateDiskOperation({
              operation: "upload",
              fileSize: file.size,
            })

          if (!validation.valid) {
            throw new Error(validation.error)
          }
          // HASH
          const hash =
            await sha256(file)

          const chunks =
            createChunks(file)

          get().updateUpload(
            localId,
            {
              hash,
              totalChunks:
                chunks.length,
              status:
                "initiating",
            }
          )

          // INITIATE
          const chunkSize =
            chunks[0]?.size || file.size

          const initiateResponse =
            await api.post(
              "/upload/initiate/",
              {
                filename: file.name,
                total_size: file.size,
                total_chunks: chunks.length,
                chunk_size: chunkSize,
                file_hash: hash,
                parent_id: parentId,
                conflict_mode: conflictMode,
              }
            )

          const uploadId =
            initiateResponse.data
              .upload_id

          get().updateUpload(
            localId,
            {
              uploadId,
              status:
                "uploading",
            }
          )

          await get().uploadChunks(
            localId
          )

        } catch (error) {
          const errCode = error?.response?.data?.code
          const errMsg =
            error?.response?.data?.error ||
            error?.response?.data?.detail ||
            error?.message ||
            "Upload failed"

          if (errCode === "FILE_EXISTS" || /already exists/i.test(errMsg)) {
            get().updateUpload(localId, {
              status: "conflict",
              error: errMsg,
            })
            toast.warning(`"${file.name}" already exists. Choose Keep Both or Overwrite.`)
            return
          }

          console.error("upload error-", error)

          get().updateUpload(
            localId,
            {
              status: "failed",
              error: errMsg,
            }
          )
        }
      },

      resolveUploadConflict: async (localId, conflictMode = "keep_both") => {
        const upload = get().getUpload(localId)
        if (!upload || !upload.file) return

        try {
          get().updateUpload(localId, {
            status: "initiating",
            error: null,
          })

          const hash = upload.hash || (await sha256(upload.file))
          const chunks = createChunks(upload.file)
          const chunkSize = chunks[0]?.size || upload.file.size

          const initiateResponse = await api.post("/upload/initiate/", {
            filename: upload.name,
            total_size: upload.size,
            total_chunks: chunks.length,
            chunk_size: chunkSize,
            file_hash: hash,
            parent_id: upload.parentId ?? null,
            conflict_mode: conflictMode,
          })

          get().updateUpload(localId, {
            hash,
            totalChunks: chunks.length,
            uploadId: initiateResponse.data.upload_id,
            status: "uploading",
          })

          await get().uploadChunks(localId)
        } catch (error) {
          const errMsg =
            error?.response?.data?.error ||
            error?.response?.data?.detail ||
            error?.message ||
            "Upload conflict resolution failed"
          get().updateUpload(localId, {
            status: "failed",
            error: errMsg,
          })
        }
      },

          pauseUpload: (
        localId
      ) => {

        const upload =
          get().getUpload(
            localId
          )

        if (!upload) return

        get().updateUpload(
          localId,
          {
            status: "paused",
          }
        )
      },
      
      resumeUpload: async (
        localId
      ) => {

        const upload =
          get().getUpload(
            localId
          )

        if (!upload) return

        get().updateUpload(
          localId,
          {
            status:
              "uploading",
          }
        )

      await get().syncUploadStatus(
        localId
      )

      await get().uploadChunks(
        localId
      )
      },
            // =========================
      // PREVIEW
      // =========================

      openPreview: async (file) => {

        try {

          const oldUrl = get().previewUrl

          if (oldUrl && oldUrl.startsWith("blob:")) {
            URL.revokeObjectURL(oldUrl)
          }

          set({
            previewOpen: true,
            previewFile: file,
            previewLoading: true,
            previewError: null,
            previewUrl: null,
          })

          const mime = file.mime_type || ""

          // -----------------------------
          // VIDEO
          // -----------------------------
          if (mime.startsWith("video/")) {

            set({
              previewUrl: `${api.defaults.baseURL}/stream/${file.id}`,
              previewLoading: false,
            })

            return
          }

          // -----------------------------
          // IMAGE / PDF / OTHER PREVIEW
          // -----------------------------
          const response = await api.get(
            `/preview/${file.id}/`,
            {
              responseType: "blob",
            }
          )

          const blobUrl = URL.createObjectURL(
            response.data
          )

          set({
            previewUrl: blobUrl,
          })

        } catch (error) {

          console.error(error)

          let errMsg = "Failed to load preview"
          if (error?.response?.data instanceof Blob) {
            try {
              const txt = await error.response.data.text()
              const parsed = JSON.parse(txt)
              errMsg = parsed?.error || parsed?.detail || errMsg
            } catch {
              // ignore non-JSON blob error
            }
          } else {
            errMsg = error?.response?.data?.error || error?.response?.data?.detail || errMsg
          }

          set({
            previewError: errMsg,
          })

        } finally {

          set({
            previewLoading: false,
          })

        }

      },

      closePreview: () => {

        const { previewUrl } = get()

        // Only revoke blob URLs
        if (
          previewUrl &&
          previewUrl.startsWith("blob:")
        ) {
          URL.revokeObjectURL(previewUrl)
        }

        set({
          previewOpen: false,
          previewFile: null,
          previewUrl: null,
          previewLoading: false,
          previewError: null,
        })

      },

      fetchDiskStatus: async () => {
        try {

          set({
            diskStatusLoading: true
          })

          const response = await api.get(
            "/disk/status/"
          )

          console.log(
            "Disk status response:",
            response.data
          )

          const disks =
            response.data.disks || []

          const map = {}

          disks.forEach((disk) => {

            map[disk.mount_path] = disk
          })

          set({
            diskStatus: disks,
            diskStatusMap: map,
            hasActiveDisk:
              response.data.has_active_disk,
            canAllocateDisk:
              response.data.can_allocate_disk,
            diskStatusLoading: false,
          })

        } catch (error) {

          console.error(error)

          set({
            diskStatusLoading: false
          })
        }
      },

      validateDiskOperation: async ({
          operation,
          fileSize = 0,
        }) => {

          try {

            // ALWAYS FETCH LATEST STATUS
            await get().fetchDiskStatus()

            const {
              diskStatus,
              hasActiveDisk,
              canAllocateDisk
            } = get()

            // console.log(
            //   "Disk validation status:",
            //   diskStatus
            // )
            // console.log(
            //   "Has active disk:",
            //   hasActiveDisk
            // )

            // INVALID RESPONSE
            if (hasActiveDisk === undefined) {

              return {
                valid: false,
                error: "Disk status unavailable"
              }
            }

            // NO ACTIVE DISK
            if (!hasActiveDisk) {

              if (
                (operation === "upload" || operation === "create" || operation === "delete") &&
                canAllocateDisk
              ) {

                return {
                  valid: true
                }
              }

              return {
                valid: false,
                error: "No active storage disk available"
              }
            }

            const disks =
              diskStatus || []
            // console.log(
            //   "All disks:",
            //    diskStatus
            // )
            // ACTIVE + ONLINE DISKS
            const onlineDisks = disks.filter(
              (disk) =>
                disk.is_active === true &&
                disk.is_online === true
            )

            console.log(
              "Online disks:",
              onlineDisks
            )

            // ALL OFFLINE
            if (onlineDisks.length === 0) {

              return {
                valid: false,
                error: "All storage disks are offline"
              }
            }

            // WRITE OPERATIONS
            if (
              ["upload", "delete", "create", "share"]
                .includes(operation)
            ) {

              // WRITABLE DISKS
              const writableDisks =
                onlineDisks.filter(
                  (disk) =>
                    disk.is_writable === true
                )

              if (writableDisks.length === 0) {

                return {
                  valid: false,
                  error: "All disks are read only"
                }
              }

              // UPLOAD SIZE CHECK
              if (operation === "upload") {

                const enoughSpace =
                  writableDisks.some(
                    (disk) =>
                      Number(disk.free_space || 0)
                      >= fileSize
                  )

                if (!enoughSpace) {

                  return {
                    valid: false,
                    error: "Not enough storage space"
                  }
                }
              }
            }

            return {
              valid: true
            }

          } catch (error) {

            console.error(
              "Disk validation failed:",
              error
            )

            return {
              valid: false,
              error: "Validation failed"
            }
          }
      },

      cancelUpload: async (
        localId
      ) => {

        const upload =
          get().getUpload(
            localId
          )

        if (!upload) return

        try {

          upload.controller.abort()

          if (
            upload.uploadId
          ) {

            await api.delete(
              `/upload/cancel/${upload.uploadId}/`
            )
          }

        } catch (error) {

          console.error(error)

        } finally {

          get().updateUpload(
            localId,
            {
              status:
                "cancelled",
            }
          )

          setTimeout(() => {

            get().removeUpload(
              localId
            )

          }, 1000)
        }
      },

      syncUploadStatus: async (
        localId
      ) => {

        const upload =
          get().getUpload(localId)

        if (
          !upload ||
          !upload.uploadId
        ) {
          return
        }

        try {

          const response =
            await api.get(
              `/upload/status/${upload.uploadId}/`
            )

          const uploadedIndexes =
            response.data
              .uploaded_chunks || []

          get().updateUpload(
            localId,
            {
              uploadedChunkIndexes:
                uploadedIndexes,

              uploadedChunks:
                uploadedIndexes.length,
            }
          )

        } catch (error) {

          console.error(error)
        }
      },
      // =========================
      // DOWNLOAD
      // =========================

      downloadFolder: async (folder) => {
        try {
          const response = await api.get(
            `/download/folder/${folder.id}/`,
            { responseType: "blob" }
          )
          const blobUrl = URL.createObjectURL(response.data)
          const link = document.createElement("a")
          link.href = blobUrl
          link.download = `${folder.name || "folder"}.zip`
          document.body.appendChild(link)
          link.click()
          link.remove()
          URL.revokeObjectURL(blobUrl)
          toast.success(`Downloaded "${folder.name}.zip"`)
        } catch (error) {
          console.error(error)
          toast.error("Failed to download folder archive")
        }
      },

      downloadFile: async (file) => {
        if (file?.type === "FOLDER") {
          return get().downloadFolder(file)
        }

        try {

          const response =
            await api.get(
              `/download/${file.id}/`,
              {
                responseType:
                  "blob",
              }
            )

          const blobUrl =
            URL.createObjectURL(
              response.data
            )

          const link =
            document.createElement(
              "a"
            )

          link.href = blobUrl

          link.download =
            file.name

          document.body.appendChild(
            link
          )

          link.click()

          link.remove()

          URL.revokeObjectURL(
            blobUrl
          )

        } catch (error) {

          console.error(error)
          let errMsg = "Failed to download file"
          if (error?.response?.data instanceof Blob) {
            try {
              const txt = await error.response.data.text()
              const parsed = JSON.parse(txt)
              errMsg = parsed?.error || parsed?.detail || errMsg
            } catch {
              // ignore non-JSON blob error
            }
          } else {
            errMsg = error?.response?.data?.error || error?.response?.data?.detail || errMsg
          }
          toast.error(errMsg)
        }
      },

      resumePendingUploads:
        async () => {

          const uploads =
            get().uploads

          for (
            const upload
            of uploads
          ) {

            if (
              upload.status ===
                "uploading" ||
              upload.status ===
                "paused"
            ) {

              try {

                const response =
                  await api.get(
                    `/upload/status/${upload.uploadId}/`
                  )

                const uploadedIndexes =
                  response.data.uploaded_chunks || []

                get().updateUpload(
                  upload.localId,
                  {
                    uploadedChunkIndexes:
                      uploadedIndexes,

                    uploadedChunks:
                      uploadedIndexes.length,
                  }
                )

              } catch (
                error
              ) {
                console.error(
                  error
                )
              }
            }
          }
        },
        shareNode: async (
          nodeId,
          sharedUserId
        ) => {

          return await storeAction({

            action: async () => {

              await api.post(
                "/share/",
                {
                  node_id: nodeId,
                  shared_user_id:
                    sharedUserId,
                }
              )
            },

            set,

            successMessage:
              "Shared successfully",

            errorMessage:
              "Share failed",

            showSuccess: true,
          })
        },

      setPage: (page) => {
        set((state) => ({
          pagination: {
            ...state.pagination,
            currentPage: page,
          },
        }))
      },
        searchUsers: async (query) => {

          const response =
            await api.get(
              `/users/search/?q=${query}`
            )

          return response.data
        },
        refreshCurrentView: async () => {

          const {
            searchMode,
            searchQuery,
            currentFolder,
          } = get()

          if (
            searchMode &&
            searchQuery
          ) {

            return get().searchNodes(
              searchQuery
            )
          }

          return get().fetchNodes(
            currentFolder
          )
        },
        getThumbnailUrl: (fileId) => {
          return `${api.defaults.baseURL}/thumbnail/${fileId}/`
        },
      uploadChunks: async (
        localId
      ) => {

        const upload =
          get().getUpload(
            localId
          )

        if (!upload) return

        const {
          file,
          uploadId,
          controller,
        } = upload

        const chunks =
          createChunks(file)

        let uploadedBytes =
          upload.uploadedBytes || 0

        const startTime =
          Date.now()
        const uploadedSet = new Set(
          upload.uploadedChunkIndexes || []
        )
        for (let index = 0; index < chunks.length; index++) {
          if (uploadedSet.has(index)) {
              continue
            }
          const latest =
            get().getUpload(
              localId
            )

          if (
            !latest ||
            latest.status ===
              "paused"
          ) {
            return
          }

          const chunk =
            chunks[index]

          const formData =
            new FormData()

          formData.append(
            "upload_id",
            uploadId
          )

          formData.append(
            "chunk_index",
            index
          )

          formData.append(
            "chunk",
            chunk
          )

          await api.post(
            "/upload/chunk/",
            formData,
            {
              signal:
                controller.signal,
            }
          )

          uploadedBytes +=
            chunk.size

          uploadedSet.add(index)

          const completed =
            uploadedSet.size

          const progress =
            Math.round(
              (completed * 100) / chunks.length
            )

          const elapsed = Math.max(
            (Date.now() - startTime) / 1000,
            0.1
          )

          const speed =
            uploadedBytes /
            elapsed

          const remaining = speed > 0
            ? Math.max(0, (file.size - uploadedBytes) / speed)
            : 0

          get().updateUpload(
            localId,
            {
              uploadedChunks:
                uploadedSet.size,

              uploadedBytes,

              progress,

              speed,

              remaining,
            }
          )
        }

        try {
          await api.post(
            "/upload/complete/",
            {
              upload_id: uploadId,
            }
          )
        } catch (error) {

          get().updateUpload(
            localId,
            {
              status: "failed",
              error:
                error.response?.data?.error ||
                "Upload failed",
            }
          )

          return
        }

      get().updateUpload(
        localId,
        {
          progress: 100,
          status:
            "completed",
        }
      )
      setTimeout(() => {

        get().removeUpload(
          localId
        )

      }, 5000)
      await get().fetchNodes(
        get().currentFolder,
        get().pagination.currentPage || 1
      )
      get().fetchUserQuota()
    },
    resetStore: () => {

      set({
        nodes: [],
        currentFolder: null,

        uploads: [],

        folderStack: [],

        sharedNodes: [],
        sharedByMeNodes: [],

        searchQuery: "",

        searchLoading: false,
        searchMode: false,

        previewFile: null,
        previewOpen: false,
        previewUrl: null,
        previewLoading: false,
        previewError: null,

        storageStats: null,

        diskStatus: [],
        diskStatusMap: {},

        diskStatusLoading: false,

        hasActiveDisk: false,
        canAllocateDisk: false,

        pagination: {
          count: 0,
          next: null,
          previous: null,
          currentPage: 1,
          pageSize: 50,
          totalPages: 1,
        },
        sharedPagination: {
          count: 0,
          next: null,
          previous: null,
          currentPage: 1,
          pageSize: 50,
          totalPages: 1,
        },
        sharedByMePagination: {
          count: 0,
          next: null,
          previous: null,
          currentPage: 1,
          pageSize: 50,
          totalPages: 1,
        },
        trashPagination: {
          count: 0,
          next: null,
          previous: null,
          currentPage: 1,
          pageSize: 50,
          totalPages: 1,
        },
        starredPagination: {
          count: 0,
          next: null,
          previous: null,
          currentPage: 1,
          pageSize: 50,
          totalPages: 1,
        },

        selectedNodeIds: [],
        trashNodes: [],
        trashLoading: false,
        starredNodes: [],
        starredLoading: false,
        userTags: [],
        userQuota: null,
        diskHealth: null,
        activityLogs: [],
        activityLoading: false,
        aiLoading: false,
        aiSearchResults: [],
        aiSummary: null,
        aiChatMessages: [],
        aiDuplicates: [],
        aiStatus: null,
        aiAllFiles: [],
      })
    },
    clearPersistedState: () => {
      useFileStore.persist.clearStorage()
    }
    }),
    {
      name: "file-store",

      version: 3,

      partialize: (state) => ({
        currentFolder:
          state.currentFolder,

        folderStack:
          state.folderStack,
      }),

      migrate: (
        persistedState,
        version
      ) => {

        if (version !== 3) {

          return {
            currentFolder: null,
            folderStack: [],
          }
        }

        return persistedState
      }
    }
  )
)