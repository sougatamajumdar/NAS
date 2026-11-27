import { useState } from "react"
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/ui/context-menu"
import {
  Download,
  Eye,
  File,
  Folder,
  Share2,
  Trash2,
  UserMinus,
  PlayCircle,
  Star,
  Edit2,
  FolderInput,
  Globe,
  Tag,
  Sparkles,
  Check,
  Music,
  FileText,
  Video as VideoIcon,
  Archive,
  FileCode,
  MoreVertical,
  Loader2,
} from "lucide-react"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Card } from "@/components/ui/card"
import { useFileStore } from "@/store/fileStore"
import { formatBytes } from "@/utils/formatters"
import { toast } from "sonner"
import ShareModal from "./ShareModal"
import PublicShareModal from "./PublicShareModal"
import RenameModal from "./RenameModal"
import MoveModal from "./MoveModal"
import TagModal from "./TagModal"
import AISummaryModal from "./AISummaryModal"

export default function FileCard({ node, onUnshare = null }) {
  const {
    fetchNodes,
    deleteNode,
    openPreview,
    downloadFile,
    validateDiskOperation,
    toggleStar,
    selectedNodeIds,
    toggleSelectNode,
  } = useFileStore()

  const [shareOpen, setShareOpen] = useState(false)
  const [publicShareOpen, setPublicShareOpen] = useState(false)
  const [renameOpen, setRenameOpen] = useState(false)
  const [moveOpen, setMoveOpen] = useState(false)
  const [tagOpen, setTagOpen] = useState(false)
  const [aiOpen, setAiOpen] = useState(false)
  const [imgError, setImgError] = useState(false)
  const [busyAction, setBusyAction] = useState(null) // 'download' | 'delete' | null

  const isFolder = node.type === "FOLDER"
  const isSelected = selectedNodeIds.includes(node.id)
  const isStarred = Boolean(node.is_starred)

  const handleOpen = (e) => {
    if (node.type !== "FOLDER") {
      handlePreview(e)
      return
    }

    const currentStack = useFileStore.getState().folderStack
    const existingIndex = currentStack.findIndex((item) => item.id === node.id)
    const newStack =
      existingIndex !== -1
        ? currentStack.slice(0, existingIndex + 1)
        : [...currentStack, node]

    useFileStore.setState({
      folderStack: newStack,
    })

    fetchNodes(node.id, 1)
  }

  const handlePreview = async (e) => {
    e?.stopPropagation?.()
    const validation = await validateDiskOperation({
      node,
      operation: "preview",
    })
    if (!validation.valid) {
      toast.error(validation.error)
      return
    }
    openPreview(node)
  }

  const handleDownload = async (e) => {
    e?.stopPropagation?.()
    if (busyAction) return
    setBusyAction("download")
    try {
      const validation = await validateDiskOperation({
        node,
        operation: "download",
      })
      if (!validation.valid) {
        toast.error(validation.error)
        return
      }
      await downloadFile(node)
    } finally {
      setBusyAction(null)
    }
  }

  const handleDelete = async (e) => {
    e?.stopPropagation?.()
    if (busyAction) return
    setBusyAction("delete")
    try {
      const validation = await validateDiskOperation({
        node,
        operation: "delete",
      })
      if (!validation.valid) {
        toast.error(validation.error)
        return
      }
      await deleteNode(node.id)
    } finally {
      setBusyAction(null)
    }
  }

  const handleShare = async (e) => {
    e?.stopPropagation?.()
    const validation = await validateDiskOperation({
      node,
      operation: "share",
    })
    if (!validation.valid) {
      toast.error(validation.error)
      return
    }
    setShareOpen(true)
  }

  const handleUnshare = async (e) => {
    e?.stopPropagation?.()
    if (!onUnshare) return
    await onUnshare(node)
  }

  const handleToggleStar = async (e) => {
    e?.stopPropagation?.()
    await toggleStar(node.id)
  }

  const handleSelect = (e) => {
    e?.stopPropagation?.()
    toggleSelectNode(node.id)
  }

  const isImage = node.mime_type?.startsWith("image/")
  const isVideo = node.mime_type?.startsWith("video/")

  return (
    <>
      <div className="relative">
        <ContextMenu>
          <ContextMenuTrigger>
            <Card
              onClick={handleOpen}
              className={`group relative rounded-3xl border transition-all duration-300 cursor-pointer p-3.5 sm:p-4 backdrop-blur-xl ${
                isSelected
                  ? "border-primary bg-primary/10 shadow-lg shadow-primary/10 ring-2 ring-primary"
                  : "border-white/10 bg-white/3 hover:border-primary/30 hover:bg-white/5"
              }`}
            >
              <div className="aspect-4/3 relative overflow-hidden rounded-2xl">
                {isImage && node.thumbnail_url && !imgError ? (
                  <img
                    src={node.thumbnail_url}
                    alt={node.name}
                    loading="lazy"
                    decoding="async"
                    onError={() => setImgError(true)}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                  />
                ) : isVideo && node.thumbnail_url && !imgError ? (
                  <div className="relative w-full h-full">
                    <img
                      src={node.thumbnail_url}
                      alt={node.name}
                      loading="lazy"
                      decoding="async"
                      onError={() => setImgError(true)}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                    />
                    <div className="absolute inset-0 flex items-center justify-center bg-black/30 pointer-events-none">
                      <PlayCircle className="h-12 w-12 text-white/90 drop-shadow-lg" />
                    </div>
                  </div>
                ) : (
                  <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-primary/20 to-transparent">
                    {isFolder ? (
                      <Folder className="h-16 w-16 text-amber-400 fill-amber-400/20 group-hover:scale-110 transition-transform duration-300" />
                    ) : node.mime_type?.startsWith("audio/") ? (
                      <Music className="h-14 w-14 text-pink-400 group-hover:scale-110 transition-transform duration-300" />
                    ) : node.mime_type === "application/pdf" ? (
                      <FileText className="h-14 w-14 text-red-400 group-hover:scale-110 transition-transform duration-300" />
                    ) : isVideo ? (
                      <div className="relative flex items-center justify-center">
                        <VideoIcon className="h-14 w-14 text-purple-400 group-hover:scale-110 transition-transform duration-300" />
                      </div>
                    ) : (node.mime_type?.includes("zip") || node.mime_type?.includes("tar")) ? (
                      <Archive className="h-14 w-14 text-emerald-400 group-hover:scale-110 transition-transform duration-300" />
                    ) : (node.mime_type?.startsWith("text/") || node.mime_type?.includes("json")) ? (
                      <FileCode className="h-14 w-14 text-blue-400 group-hover:scale-110 transition-transform duration-300" />
                    ) : (
                      <File className="h-16 w-16 text-primary group-hover:scale-110 transition-transform duration-300" />
                    )}
                  </div>
                )}

                {/* SELECT CHECKBOX (TOP LEFT) */}
                <button
                  type="button"
                  onClick={handleSelect}
                  className={`absolute top-2 left-2 h-6 w-6 rounded-lg border flex items-center justify-center transition-all z-10 ${
                    isSelected
                      ? "bg-primary border-primary text-primary-foreground opacity-100"
                      : "border-white/40 bg-black/55 text-white opacity-100 sm:opacity-0 sm:group-hover:opacity-100 hover:border-white"
                  }`}
                  title={isSelected ? "Deselect" : "Select"}
                >
                  {isSelected && <Check className="h-3.5 w-3.5 stroke-[3]" />}
                </button>

                {/* STAR BADGE (TOP LEFT NEXT TO SELECT) */}
                <button
                  type="button"
                  onClick={handleToggleStar}
                  className={`absolute top-2 left-9 h-6 w-6 rounded-lg flex items-center justify-center transition-all z-10 ${
                    isStarred
                      ? "text-amber-400 opacity-100 bg-black/55"
                      : "text-white/75 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 hover:text-amber-400 bg-black/55"
                  }`}
                  title={isStarred ? "Unstar" : "Star"}
                >
                  <Star className={`h-3.5 w-3.5 ${isStarred ? "fill-amber-400 text-amber-400" : ""}`} />
                </button>

                {/* COMPACT TOP-RIGHT ACTIONS: QUICK DOWNLOAD + PORTAL DROPDOWN MENU (NEVER CLIPS) */}
                <div
                  className="absolute top-2 right-2 z-10 flex items-center gap-1"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    disabled={busyAction === "download"}
                    onClick={handleDownload}
                    className="hidden md:flex h-7 w-7 rounded-lg bg-black/55 border border-white/15 text-white items-center justify-center opacity-0 group-hover:opacity-100 hover:bg-black/75 disabled:opacity-50 transition"
                    title={isFolder ? "Download ZIP" : "Download"}
                  >
                    {busyAction === "download" ? (
                      <Loader2 size={13} className="animate-spin" />
                    ) : (
                      <Download size={13} />
                    )}
                  </button>

                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <button
                        type="button"
                        className="h-7 w-7 rounded-lg bg-black/60 border border-white/15 text-white flex items-center justify-center opacity-100 sm:opacity-80 sm:group-hover:opacity-100 hover:bg-black/80 transition"
                        title="More actions"
                      >
                        <MoreVertical size={14} />
                      </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent
                      align="end"
                      sideOffset={6}
                      className="bg-popover border-border text-popover-foreground min-w-44 max-h-[70vh] overflow-y-auto shadow-xl"
                    >
                      {!isFolder && (
                        <DropdownMenuItem onClick={handlePreview}>
                          <Eye className="mr-2 h-4 w-4" />
                          Preview
                        </DropdownMenuItem>
                      )}
                      <DropdownMenuItem onClick={handleDownload}>
                        {busyAction === "download" ? (
                          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        ) : (
                          <Download className="mr-2 h-4 w-4" />
                        )}
                        {isFolder ? "Download ZIP" : "Download"}
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem onClick={handleToggleStar}>
                        <Star className={`mr-2 h-4 w-4 ${isStarred ? "fill-amber-400 text-amber-400" : ""}`} />
                        {isStarred ? "Remove Star" : "Add Star"}
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => setRenameOpen(true)}>
                        <Edit2 className="mr-2 h-4 w-4" />
                        Rename
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => setMoveOpen(true)}>
                        <FolderInput className="mr-2 h-4 w-4" />
                        Move to...
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      {onUnshare ? (
                        <DropdownMenuItem onClick={handleUnshare} className="text-orange-400">
                          <UserMinus className="mr-2 h-4 w-4" />
                          Remove Access
                        </DropdownMenuItem>
                      ) : (
                        <DropdownMenuItem onClick={handleShare}>
                          <Share2 className="mr-2 h-4 w-4" />
                          Share with Users
                        </DropdownMenuItem>
                      )}
                      <DropdownMenuItem onClick={() => setPublicShareOpen(true)}>
                        <Globe className="mr-2 h-4 w-4 text-primary" />
                        Public Link
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => setTagOpen(true)}>
                        <Tag className="mr-2 h-4 w-4" />
                        Manage Tags
                      </DropdownMenuItem>
                      {!isFolder && (
                        <DropdownMenuItem onClick={() => setAiOpen(true)}>
                          <Sparkles className="mr-2 h-4 w-4 text-purple-400" />
                          AI Insights
                        </DropdownMenuItem>
                      )}
                      {!onUnshare && (
                        <>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem onClick={handleDelete} className="text-red-400">
                            {busyAction === "delete" ? (
                              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                            ) : (
                              <Trash2 className="mr-2 h-4 w-4" />
                            )}
                            Delete
                          </DropdownMenuItem>
                        </>
                      )}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </div>

              {/* CARD INFO */}
              <div className="p-3">
                <div className="flex items-center justify-between gap-1">
                  <h3 className="font-medium text-sm truncate flex-1" title={node.name}>
                    {node.name}
                  </h3>
                  {isStarred && (
                    <Star className="h-3 w-3 fill-amber-400 text-amber-400 shrink-0" />
                  )}
                </div>

                <div className="flex items-center justify-between mt-1.5 text-xs text-muted-foreground">
                  <span>{node.type || "FILE"}</span>
                  {!isFolder && (
                    <span>
                      {formatBytes(node.size)}
                    </span>
                  )}
                </div>

                {/* TAG PILLS */}
                {((node.tags && node.tags.length > 0) || (node.ai_tags && node.ai_tags.length > 0)) && (
                  <div className="flex flex-wrap gap-1 mt-2">
                    {(node.tags || []).slice(0, 2).map((tag) => (
                      <span
                        key={tag}
                        className="px-1.5 py-0.5 rounded text-[10px] bg-primary/15 text-primary font-medium"
                      >
                        #{tag}
                      </span>
                    ))}
                    {(node.ai_tags || []).slice(0, 1).map((tag) => (
                      <span
                        key={tag}
                        className="px-1.5 py-0.5 rounded text-[10px] bg-purple-500/20 text-purple-400 font-medium"
                      >
                        ✨{tag}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </Card>
          </ContextMenuTrigger>

          <ContextMenuContent className="bg-popover border-border text-popover-foreground min-w-44 max-h-[75vh] overflow-y-auto">
            {!isFolder && (
              <ContextMenuItem onClick={handlePreview}>
                <Eye className="mr-2 h-4 w-4" />
                Preview
              </ContextMenuItem>
            )}
            <ContextMenuItem onClick={handleDownload}>
              <Download className="mr-2 h-4 w-4" />
              {isFolder ? "Download ZIP" : "Download"}
            </ContextMenuItem>
            <ContextMenuSeparator />

            <ContextMenuItem onClick={handleToggleStar}>
              <Star className={`mr-2 h-4 w-4 ${isStarred ? "fill-amber-400 text-amber-400" : ""}`} />
              {isStarred ? "Remove Star" : "Add Star"}
            </ContextMenuItem>

            <ContextMenuItem onClick={() => setRenameOpen(true)}>
              <Edit2 className="mr-2 h-4 w-4" />
              Rename
            </ContextMenuItem>

            <ContextMenuItem onClick={() => setMoveOpen(true)}>
              <FolderInput className="mr-2 h-4 w-4" />
              Move to...
            </ContextMenuItem>

            <ContextMenuSeparator className="bg-zinc-800" />

            {onUnshare ? (
              <ContextMenuItem onClick={handleUnshare} className="text-orange-400">
                <UserMinus className="mr-2 h-4 w-4" />
                Remove Access
              </ContextMenuItem>
            ) : (
              <ContextMenuItem onClick={handleShare}>
                <Share2 className="mr-2 h-4 w-4" />
                Share with Users
              </ContextMenuItem>
            )}

            <ContextMenuItem onClick={() => setPublicShareOpen(true)}>
              <Globe className="mr-2 h-4 w-4 text-primary" />
              Public Link
            </ContextMenuItem>

            <ContextMenuItem onClick={() => setTagOpen(true)}>
              <Tag className="mr-2 h-4 w-4" />
              Manage Tags
            </ContextMenuItem>

            <ContextMenuItem onClick={() => setAiOpen(true)}>
              <Sparkles className="mr-2 h-4 w-4 text-purple-400" />
              AI Insights
            </ContextMenuItem>

            <ContextMenuSeparator className="bg-zinc-800" />

            <ContextMenuItem onClick={handleDelete} className="text-red-400">
              <Trash2 className="mr-2 h-4 w-4" />
              Delete
            </ContextMenuItem>
          </ContextMenuContent>
        </ContextMenu>
      </div>

      <ShareModal open={shareOpen} onOpenChange={setShareOpen} node={node} />
      <PublicShareModal open={publicShareOpen} onOpenChange={setPublicShareOpen} node={node} />
      <RenameModal open={renameOpen} onOpenChange={setRenameOpen} node={node} />
      <MoveModal open={moveOpen} onOpenChange={setMoveOpen} node={node} />
      <TagModal open={tagOpen} onOpenChange={setTagOpen} node={node} />
      <AISummaryModal open={aiOpen} onOpenChange={setAiOpen} node={node} />
    </>
  )
}
