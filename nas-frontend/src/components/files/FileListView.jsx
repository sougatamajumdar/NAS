import { useState } from "react"
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/ui/context-menu"
import {
  Folder,
  File,
  Eye,
  Download,
  Share2,
  Trash2,
  Star,
  Edit2,
  FolderInput,
  Globe,
  Tag,
  Sparkles,
  Check,
  FileText,
  Music,
  Video,
  Image as ImageIcon,
  Archive,
  Loader2,
} from "lucide-react"
import { useFileStore } from "@/store/fileStore"
import { formatBytes, formatDate } from "@/utils/formatters"
import { toast } from "sonner"
import ShareModal from "./ShareModal"
import PublicShareModal from "./PublicShareModal"
import RenameModal from "./RenameModal"
import MoveModal from "./MoveModal"
import TagModal from "./TagModal"
import AISummaryModal from "./AISummaryModal"

function getFileIcon(node) {
  if (node.type === "FOLDER") {
    return <Folder className="h-5 w-5 text-amber-400 fill-amber-400/20" />
  }
  const mime = node.mime_type || ""
  if (mime.startsWith("image/")) {
    return <ImageIcon className="h-5 w-5 text-blue-400" />
  }
  if (mime.startsWith("video/")) {
    return <Video className="h-5 w-5 text-purple-400" />
  }
  if (mime.startsWith("audio/")) {
    return <Music className="h-5 w-5 text-pink-400" />
  }
  if (mime === "application/pdf") {
    return <FileText className="h-5 w-5 text-red-400" />
  }
  if (mime.includes("zip") || mime.includes("tar") || mime.includes("compressed")) {
    return <Archive className="h-5 w-5 text-emerald-400" />
  }
  return <File className="h-5 w-5 text-muted-foreground" />
}

export default function FileListView({ nodes = [], onUnshare = null }) {
  const {
    fetchNodes,
    deleteNode,
    openPreview,
    downloadFile,
    validateDiskOperation,
    toggleStar,
    selectedNodeIds,
    toggleSelectNode,
    selectAllNodes,
    clearSelection,
  } = useFileStore()

  // Modal target state
  const [activeNode, setActiveNode] = useState(null)
  const [shareOpen, setShareOpen] = useState(false)
  const [publicShareOpen, setPublicShareOpen] = useState(false)
  const [renameOpen, setRenameOpen] = useState(false)
  const [moveOpen, setMoveOpen] = useState(false)
  const [tagOpen, setTagOpen] = useState(false)
  const [aiOpen, setAiOpen] = useState(false)
  const [busyRow, setBusyRow] = useState(null) // { id, action: 'download' | 'delete' }

  const allSelected = nodes.length > 0 && nodes.every((n) => selectedNodeIds.includes(n.id))

  const handleToggleSelectAll = () => {
    if (allSelected) {
      clearSelection()
    } else {
      selectAllNodes(nodes.map((n) => n.id))
    }
  }

  const handleOpenFolder = (node) => {
    if (node.type !== "FOLDER") return
    const currentStack = useFileStore.getState().folderStack
    const existingIndex = currentStack.findIndex((item) => item.id === node.id)
    const newStack =
      existingIndex !== -1
        ? currentStack.slice(0, existingIndex + 1)
        : [...currentStack, node]

    useFileStore.setState({ folderStack: newStack })
    fetchNodes(node.id, 1)
  }

  const handleRowClick = (node, e) => {
    // If clicking checkbox, ignore row navigation
    if (e.target.closest("button") || e.target.closest("input")) return

    if (node.type === "FOLDER") {
      handleOpenFolder(node)
    } else {
      openPreview(node)
    }
  }

  const handleDownload = async (node, e) => {
    e?.stopPropagation?.()
    if (busyRow) return
    setBusyRow({ id: node.id, action: "download" })
    try {
      const validation = await validateDiskOperation({ node, operation: "download" })
      if (!validation.valid) {
        toast.error(validation.error)
        return
      }
      await downloadFile(node)
    } finally {
      setBusyRow(null)
    }
  }

  const handleDelete = async (node, e) => {
    e?.stopPropagation?.()
    if (busyRow) return
    setBusyRow({ id: node.id, action: "delete" })
    try {
      const validation = await validateDiskOperation({ node, operation: "delete" })
      if (!validation.valid) {
        toast.error(validation.error)
        return
      }
      await deleteNode(node.id)
    } finally {
      setBusyRow(null)
    }
  }

  return (
    <div className="w-full overflow-hidden rounded-3xl glass border border-white/10 bg-card/60">
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs text-foreground">
          {/* TABLE HEADER */}
          <thead className="border-b border-white/10 bg-white/5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground select-none">
            <tr>
              <th className="py-3.5 pl-4 pr-2 w-10">
                <button
                  type="button"
                  onClick={handleToggleSelectAll}
                  className={`h-5 w-5 rounded-md border flex items-center justify-center transition ${
                    allSelected
                      ? "bg-primary border-primary text-primary-foreground"
                      : "border-white/20 hover:border-white/40 bg-white/5"
                  }`}
                  title={allSelected ? "Deselect All" : "Select All"}
                >
                  {allSelected && <Check className="h-3.5 w-3.5 stroke-[3]" />}
                </button>
              </th>
              <th className="py-3.5 px-2 w-8"></th>
              <th className="py-3.5 px-4 font-semibold text-foreground">Name</th>
              <th className="py-3.5 px-4 hidden md:table-cell">Type</th>
              <th className="py-3.5 px-4">Size</th>
              <th className="py-3.5 px-4 hidden lg:table-cell">Modified</th>
              <th className="py-3.5 px-4 hidden xl:table-cell">Tags</th>
              <th className="py-3.5 pr-4 pl-2 text-right">Actions</th>
            </tr>
          </thead>

          {/* TABLE BODY */}
          <tbody className="divide-y divide-white/5">
            {nodes.map((node) => {
              const isSelected = selectedNodeIds.includes(node.id)
              const isStarred = Boolean(node.is_starred)
              const isFolder = node.type === "FOLDER"

              return (
                <ContextMenu key={node.id}>
                  <ContextMenuTrigger asChild>
                    <tr
                      onClick={(e) => handleRowClick(node, e)}
                      className={`group hover:bg-white/5 transition-colors cursor-pointer ${
                        isSelected ? "bg-primary/10 hover:bg-primary/15" : ""
                      }`}
                    >
                      {/* CHECKBOX */}
                      <td className="py-3 pl-4 pr-2">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            toggleSelectNode(node.id)
                          }}
                          className={`h-5 w-5 rounded-md border flex items-center justify-center transition ${
                            isSelected
                              ? "bg-primary border-primary text-primary-foreground"
                              : "border-white/20 hover:border-white text-transparent hover:text-white/40"
                          }`}
                        >
                          <Check className="h-3.5 w-3.5 stroke-[3]" />
                        </button>
                      </td>

                      {/* STAR */}
                      <td className="py-3 px-2">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            toggleStar(node.id)
                          }}
                          className={`p-1 rounded-md transition ${
                            isStarred
                              ? "text-amber-400"
                              : "text-muted-foreground/40 hover:text-amber-400 group-hover:text-muted-foreground"
                          }`}
                          title={isStarred ? "Unstar" : "Star"}
                        >
                          <Star className={`h-4 w-4 ${isStarred ? "fill-amber-400" : ""}`} />
                        </button>
                      </td>

                      {/* NAME & ICON */}
                      <td className="py-3 px-4 font-medium text-foreground max-w-xs sm:max-w-md truncate">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="shrink-0">{getFileIcon(node)}</div>
                          <span className="truncate hover:underline" title={node.name}>
                            {node.name}
                          </span>
                        </div>
                      </td>

                      {/* TYPE */}
                      <td className="py-3 px-4 hidden md:table-cell text-muted-foreground">
                        <span className="px-2 py-0.5 rounded-full text-[10px] bg-white/5 border border-white/5 uppercase font-medium">
                          {isFolder ? "Folder" : (node.name.split(".").pop() || "File")}
                        </span>
                      </td>

                      {/* SIZE */}
                      <td className="py-3 px-4 text-muted-foreground whitespace-nowrap">
                        {isFolder ? "—" : formatBytes(node.size)}
                      </td>

                      {/* LAST MODIFIED */}
                      <td className="py-3 px-4 hidden lg:table-cell text-muted-foreground whitespace-nowrap">
                        {formatDate(node.updated_at || node.created_at)}
                      </td>

                      {/* TAGS */}
                      <td className="py-3 px-4 hidden xl:table-cell">
                        <div className="flex flex-wrap gap-1 max-w-[200px]">
                          {(node.tags || []).slice(0, 2).map((t) => (
                            <span
                              key={t}
                              className="px-1.5 py-0.5 rounded text-[10px] bg-primary/20 text-primary-foreground font-medium"
                            >
                              #{t}
                            </span>
                          ))}
                          {(node.ai_tags || []).slice(0, 1).map((t) => (
                            <span
                              key={t}
                              className="px-1.5 py-0.5 rounded text-[10px] bg-purple-500/20 text-purple-300 font-medium"
                            >
                              ✨{t}
                            </span>
                          ))}
                        </div>
                      </td>

                      {/* ACTION BUTTONS */}
                      <td className="py-3 pr-4 pl-2 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1 opacity-100 sm:opacity-80 group-hover:opacity-100 transition">
                          {!isFolder && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation()
                                openPreview(node)
                              }}
                              className="p-1.5 rounded-lg hover:bg-white/10 text-muted-foreground hover:text-foreground transition"
                              title="Preview"
                            >
                              <Eye className="h-4 w-4" />
                            </button>
                          )}
                          <button
                            disabled={busyRow?.id === node.id && busyRow?.action === "download"}
                            onClick={(e) => handleDownload(node, e)}
                            className="p-1.5 rounded-lg hover:bg-white/10 text-muted-foreground hover:text-foreground disabled:opacity-50 transition"
                            title={isFolder ? "Download ZIP" : "Download"}
                          >
                            {busyRow?.id === node.id && busyRow?.action === "download" ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <Download className="h-4 w-4" />
                            )}
                          </button>

                          {!isFolder && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation()
                                setActiveNode(node)
                                setAiOpen(true)
                              }}
                              className="p-1.5 rounded-lg hover:bg-white/10 text-purple-400 hover:text-purple-300 transition"
                              title="AI Insights"
                            >
                              <Sparkles className="h-4 w-4" />
                            </button>
                          )}

                          <button
                            onClick={(e) => {
                              e.stopPropagation()
                              setActiveNode(node)
                              setShareOpen(true)
                            }}
                            className="p-1.5 rounded-lg hover:bg-white/10 text-muted-foreground hover:text-foreground transition"
                            title="Share"
                          >
                            <Share2 className="h-4 w-4" />
                          </button>

                          <button
                            disabled={busyRow?.id === node.id && busyRow?.action === "delete"}
                            onClick={(e) => handleDelete(node, e)}
                            className="p-1.5 rounded-lg hover:bg-red-500/10 text-muted-foreground hover:text-red-400 disabled:opacity-50 transition"
                            title="Delete"
                          >
                            {busyRow?.id === node.id && busyRow?.action === "delete" ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <Trash2 className="h-4 w-4" />
                            )}
                          </button>
                        </div>
                      </td>
                    </tr>
                  </ContextMenuTrigger>

                  {/* RIGHT CLICK CONTEXT MENU */}
                  <ContextMenuContent className="bg-popover border-border text-popover-foreground min-w-44">
                    {!isFolder && (
                      <ContextMenuItem onClick={() => openPreview(node)}>
                        <Eye className="mr-2 h-4 w-4" /> Preview
                      </ContextMenuItem>
                    )}
                    <ContextMenuItem onClick={(e) => handleDownload(node, e)}>
                      <Download className="mr-2 h-4 w-4" /> {isFolder ? "Download ZIP" : "Download"}
                    </ContextMenuItem>
                    <ContextMenuSeparator />

                    <ContextMenuItem onClick={() => toggleStar(node.id)}>
                      <Star className={`mr-2 h-4 w-4 ${isStarred ? "fill-amber-400 text-amber-400" : ""}`} />
                      {isStarred ? "Remove Star" : "Add Star"}
                    </ContextMenuItem>

                    <ContextMenuItem onClick={() => { setActiveNode(node); setRenameOpen(true); }}>
                      <Edit2 className="mr-2 h-4 w-4" /> Rename
                    </ContextMenuItem>

                    <ContextMenuItem onClick={() => { setActiveNode(node); setMoveOpen(true); }}>
                      <FolderInput className="mr-2 h-4 w-4" /> Move to...
                    </ContextMenuItem>

                    <ContextMenuSeparator className="bg-zinc-800" />

                    {onUnshare ? (
                      <ContextMenuItem onClick={() => onUnshare(node)} className="text-orange-400">
                        <Share2 className="mr-2 h-4 w-4" /> Remove Access
                      </ContextMenuItem>
                    ) : (
                      <ContextMenuItem onClick={() => { setActiveNode(node); setShareOpen(true); }}>
                        <Share2 className="mr-2 h-4 w-4" /> Share with Users
                      </ContextMenuItem>
                    )}

                    <ContextMenuItem onClick={() => { setActiveNode(node); setPublicShareOpen(true); }}>
                      <Globe className="mr-2 h-4 w-4 text-primary" /> Public Link
                    </ContextMenuItem>

                    <ContextMenuItem onClick={() => { setActiveNode(node); setTagOpen(true); }}>
                      <Tag className="mr-2 h-4 w-4" /> Manage Tags
                    </ContextMenuItem>

                    <ContextMenuItem onClick={() => { setActiveNode(node); setAiOpen(true); }}>
                      <Sparkles className="mr-2 h-4 w-4 text-purple-400" /> AI Insights
                    </ContextMenuItem>

                    <ContextMenuSeparator className="bg-zinc-800" />

                    <ContextMenuItem onClick={(e) => handleDelete(node, e)} className="text-red-400">
                      <Trash2 className="mr-2 h-4 w-4" /> Delete
                    </ContextMenuItem>
                  </ContextMenuContent>
                </ContextMenu>
              )
            })}
          </tbody>
        </table>
      </div>

      {/* MODALS */}
      {activeNode && (
        <>
          <ShareModal open={shareOpen} onOpenChange={setShareOpen} node={activeNode} />
          <PublicShareModal open={publicShareOpen} onOpenChange={setPublicShareOpen} node={activeNode} />
          <RenameModal open={renameOpen} onOpenChange={setRenameOpen} node={activeNode} />
          <MoveModal open={moveOpen} onOpenChange={setMoveOpen} node={activeNode} />
          <TagModal open={tagOpen} onOpenChange={setTagOpen} node={activeNode} />
          <AISummaryModal open={aiOpen} onOpenChange={setAiOpen} node={activeNode} />
        </>
      )}
    </div>
  )
}
