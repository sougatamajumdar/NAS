import { useEffect, useRef, useState } from "react"
import { UploadCloud } from "lucide-react"
import { toast } from "sonner"

import FileGrid from "@/components/files/FileGrid"
import Breadcrumbs from "@/components/files/Breadcrumbs"
import FilePreviewModal from "@/components/files/FilePreviewModal"
import QuickStats from "@/components/dashboard/QuickStats"
import FileActions from "@/components/files/FileActions"
import UploadProgress from "@/components/upload/UploadProgress"
import { useFileStore } from "@/store/fileStore"
import { useAuthStore } from "@/store/authStore"
import PaginationBar from "@/components/files/PaginationBar"
import BatchActionBar from "@/components/files/BatchActionBar"

export default function DashboardPage() {
  const user = useAuthStore((state) => state.user)

  const nodes = useFileStore((state) => state.nodes)
  const fetchNodes = useFileStore((state) => state.fetchNodes)
  const searchQuery = useFileStore((state) => state.searchQuery)
  const searchMode = useFileStore((state) => state.searchMode)
  const fetchDiskStatus = useFileStore((state) => state.fetchDiskStatus)
  const fetchUserQuota = useFileStore((state) => state.fetchUserQuota)
  const fetchDiskHealth = useFileStore((state) => state.fetchDiskHealth)
  const fileLoading = useFileStore((state) => state.fileLoading)
  const uploads = useFileStore((state) => state.uploads)
  const uploadFile = useFileStore((state) => state.uploadFile)
  const validateDiskOperation = useFileStore((state) => state.validateDiskOperation)
  const currentFolder = useFileStore((state) => state.currentFolder)

  const [isDraggingOver, setIsDraggingOver] = useState(false)
  const dragCounter = useRef(0)
  const initializedRef = useRef(false)

  useEffect(() => {
    if (initializedRef.current) return
    initializedRef.current = true

    fetchDiskStatus()
    fetchUserQuota()
    fetchDiskHealth()

    const folder = useFileStore.getState().currentFolder
    fetchNodes(folder, 1)
  }, [fetchDiskStatus, fetchNodes, fetchUserQuota, fetchDiskHealth])

  const handleDragEnter = (e) => {
    e.preventDefault()
    e.stopPropagation()
    if (e.dataTransfer?.types?.includes("Files")) {
      dragCounter.current += 1
      setIsDraggingOver(true)
    }
  }

  const handleDragLeave = (e) => {
    e.preventDefault()
    e.stopPropagation()
    dragCounter.current = Math.max(0, dragCounter.current - 1)
    if (dragCounter.current === 0) {
      setIsDraggingOver(false)
    }
  }

  const handleDragOver = (e) => {
    e.preventDefault()
    e.stopPropagation()
  }

  const handleDrop = async (e) => {
    e.preventDefault()
    e.stopPropagation()
    dragCounter.current = 0
    setIsDraggingOver(false)

    const files = Array.from(e.dataTransfer?.files || [])
    if (!files.length) return

    const totalSize = files.reduce((sum, f) => sum + f.size, 0)
    const validation = await validateDiskOperation({
      operation: "upload",
      fileSize: totalSize,
    })

    if (!validation.valid) {
      toast.error(validation.error)
      return
    }

    for (const file of files) {
      uploadFile(file, currentFolder)
    }
  }

  return (
    <div
      className="relative space-y-6 min-h-full pb-24"
      onDragEnter={handleDragEnter}
      onDragLeave={handleDragLeave}
      onDragOver={handleDragOver}
      onDrop={handleDrop}
    >
      {/* GLOBAL DRAG-AND-DROP OVERLAY */}
      {isDraggingOver && (
        <div className="fixed inset-0 z-50 bg-background/80 backdrop-blur-md flex items-center justify-center p-6 pointer-events-none">
          <div className="max-w-md w-full rounded-3xl border-2 border-dashed border-primary bg-primary/10 p-10 text-center space-y-3 shadow-2xl">
            <div className="h-16 w-16 mx-auto rounded-2xl bg-primary/20 border border-primary/40 flex items-center justify-center text-primary">
              <UploadCloud className="h-8 w-8 animate-bounce" />
            </div>
            <h3 className="text-xl font-bold">Drop files to upload</h3>
            <p className="text-sm text-muted-foreground">
              Files will be chunk-uploaded directly into the active folder.
            </p>
          </div>
        </div>
      )}

      {/* FUTURISTIC WELCOME HERO BANNER */}
      <div className="relative overflow-hidden rounded-3xl glass border border-white/10 bg-gradient-to-r from-primary/15 via-purple-500/10 to-cyan-500/10 p-6 md:p-8">
        <div className="absolute top-0 right-0 -mr-16 -mt-16 w-64 h-64 bg-primary/15 rounded-full blur-3xl pointer-events-none" />
        <div className="relative z-10 flex flex-col xl:flex-row xl:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-primary/15 border border-primary/30 text-xs font-medium text-primary">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
              </span>
              Cloud Storage System Operational
            </div>
            <h1 className="text-3xl md:text-4xl font-extrabold tracking-tight flex items-center gap-3">
              <span>My Drive</span>
              <span className="text-sm font-normal text-muted-foreground hidden sm:inline">
                • {user?.username ? `@${user.username}` : "Private Cloud"}
              </span>
            </h1>
            <p className="text-sm md:text-base text-muted-foreground max-w-xl">
              High-throughput AI-powered private NAS. Upload, stream, collaborate, and query documents with intelligent search.
            </p>
          </div>

          <div className="flex items-center gap-3 flex-wrap">
            <FileActions />
          </div>
        </div>
      </div>

      {/* BREADCRUMBS */}
      {!searchQuery && <Breadcrumbs />}

      {/* STATS */}
      <QuickStats />

      {/* UPLOADS */}
      {uploads.length > 0 && <UploadProgress />}

      {/* FILES */}
      {fileLoading ? (
        <div className="glass rounded-3xl p-16 text-center text-muted-foreground border border-white/10 space-y-3">
          <div className="h-10 w-10 mx-auto rounded-full border-2 border-primary border-t-transparent animate-spin" />
          <p className="text-sm">Synchronizing files from storage pool...</p>
        </div>
      ) : (
        <FileGrid
          nodes={nodes}
          showUploadActions={!searchMode}
          emptyTitle={searchMode ? `No results for "${searchQuery}"` : "This folder is empty"}
          emptyDescription={
            searchMode
              ? "Try a different keyword or switch to AI Semantic Search in the AI Suite."
              : "Drag and drop files anywhere on this page to start uploading, or use the quick action buttons below."
          }
        />
      )}

      <PaginationBar />
      <BatchActionBar />
      <FilePreviewModal />
    </div>
  )
}
