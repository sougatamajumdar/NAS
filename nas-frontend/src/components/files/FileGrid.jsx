import { useMemo } from "react"
import { UploadCloud, SearchX } from "lucide-react"
import { useFileStore } from "@/store/fileStore"
import FileCard from "./FileCard"
import FileListView from "./FileListView"
import FileControlBar from "./FileControlBar"
import UploadBox from "@/components/upload/UploadBox"
import CreateFolderModal from "./CreateFolderModal"

function filterNodes(nodes, filterType) {
  if (filterType === "all") return nodes
  return nodes.filter((n) => {
    if (filterType === "folder") return n.type === "FOLDER"
    if (n.type === "FOLDER") return false // exclude folders when filtering specifically for media types
    const mime = (n.mime_type || "").toLowerCase()
    const name = (n.name || "").toLowerCase()

    if (filterType === "image") return mime.startsWith("image/") || /\.(jpg|jpeg|png|webp|gif|svg|avif)$/i.test(name)
    if (filterType === "video") return mime.startsWith("video/") || /\.(mp4|mkv|webm|mov|avi)$/i.test(name)
    if (filterType === "audio") return mime.startsWith("audio/") || /\.(mp3|wav|flac|ogg|m4a|aac)$/i.test(name)
    if (filterType === "document") {
      return (
        mime.includes("pdf") ||
        mime.includes("word") ||
        mime.includes("text") ||
        mime.includes("sheet") ||
        mime.includes("presentation") ||
        mime.includes("document") ||
        /\.(pdf|docx|doc|txt|md|xlsx|csv|pptx)$/i.test(name)
      )
    }
    if (filterType === "archive") {
      return (
        mime.includes("zip") ||
        mime.includes("tar") ||
        mime.includes("rar") ||
        mime.includes("7z") ||
        mime.includes("compressed") ||
        /\.(zip|tar|gz|rar|7z)$/i.test(name)
      )
    }
    return true
  })
}

function sortNodes(nodes, sortBy, sortOrder) {
  return [...nodes].sort((a, b) => {
    // Folders always pinned to top
    if (a.type === "FOLDER" && b.type !== "FOLDER") return -1
    if (a.type !== "FOLDER" && b.type === "FOLDER") return 1

    let comp = 0
    if (sortBy === "name") {
      comp = (a.name || "").localeCompare(b.name || "", undefined, { numeric: true, sensitivity: "base" })
    } else if (sortBy === "date") {
      const da = new Date(a.updated_at || a.created_at || 0).getTime()
      const db = new Date(b.updated_at || b.created_at || 0).getTime()
      comp = da - db
    } else if (sortBy === "size") {
      comp = (a.size || 0) - (b.size || 0)
    } else if (sortBy === "type") {
      comp = (a.mime_type || a.type || "").localeCompare(b.mime_type || b.type || "")
    }

    return sortOrder === "desc" ? -comp : comp
  })
}

export default function FileGrid({
  nodes = [],
  onUnshare = null,
  showUploadActions = true,
  emptyTitle = "This folder is empty",
  emptyDescription = "Drag and drop files anywhere to start uploading, or use the quick action buttons below to populate your drive.",
}) {
  const { viewMode, sortBy, sortOrder, filterType, setFilterType } = useFileStore()

  const safeNodes = useMemo(() => (Array.isArray(nodes) ? nodes : []), [nodes])

  const processedNodes = useMemo(() => {
    const filtered = filterNodes(safeNodes, filterType)
    return sortNodes(filtered, sortBy, sortOrder)
  }, [safeNodes, filterType, sortBy, sortOrder])

  return (
    <div className="space-y-4">
      {/* TOOLBAR CONTROLS (ALWAYS VISIBLE) */}
      <FileControlBar totalCount={processedNodes.length} />

      {/* EMPTY STATES */}
      {safeNodes.length === 0 ? (
        <div className="glass rounded-3xl p-12 text-center space-y-6 max-w-xl mx-auto my-8 border border-white/10 bg-gradient-to-b from-white/5 to-transparent">
          <div className="h-20 w-20 mx-auto rounded-3xl bg-primary/10 border border-primary/20 flex items-center justify-center text-primary shadow-lg shadow-primary/10">
            {showUploadActions ? (
              <UploadCloud className="h-10 w-10 animate-pulse" />
            ) : (
              <SearchX className="h-10 w-10" />
            )}
          </div>
          <div className="space-y-2">
            <h3 className="text-2xl font-bold tracking-tight">{emptyTitle}</h3>
            <p className="text-sm text-muted-foreground max-w-md mx-auto leading-relaxed">
              {emptyDescription}
            </p>
          </div>
          {showUploadActions && (
            <div className="flex items-center justify-center gap-3 pt-2">
              <UploadBox compact />
              <CreateFolderModal />
            </div>
          )}
        </div>
      ) : processedNodes.length === 0 ? (
        <div className="glass rounded-3xl p-12 text-center space-y-3 max-w-md mx-auto my-6 border border-white/10 bg-white/3">
          <div className="h-12 w-12 mx-auto rounded-full bg-white/5 border border-white/10 flex items-center justify-center text-muted-foreground">
            <SearchX className="h-6 w-6" />
          </div>
          <h4 className="text-base font-medium text-white">No matching files</h4>
          <p className="text-xs text-muted-foreground">
            No items matched the active filter ({filterType}).
          </p>
          <button
            onClick={() => setFilterType("all")}
            className="text-xs px-3 py-1.5 rounded-xl bg-primary text-primary-foreground font-medium shadow"
          >
            Show All Files
          </button>
        </div>
      ) : viewMode === "list" ? (
        <FileListView nodes={processedNodes} onUnshare={onUnshare} />
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 gap-4">
          {processedNodes.map((node) => (
            <FileCard
              key={node.id}
              node={node}
              onUnshare={
                onUnshare
                  ? () => onUnshare(node.share_id)
                  : undefined
              }
            />
          ))}
        </div>
      )}
    </div>
  )
}
