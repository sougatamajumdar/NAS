import { useState, useEffect, useCallback, useMemo } from "react"
import { useNavigate } from "react-router-dom"
import {
  Dialog,
  DialogContent,
} from "@/components/ui/dialog"
import {
  Search,
  Folder,
  Star,
  Share2,
  Trash2,
  HardDrive,
  Sparkles,
  Shield,
  File,
  Copy,
  MessageSquare,
  ArrowRight,
} from "lucide-react"
import { useFileStore } from "@/store/fileStore"
import { useAuthStore } from "@/store/authStore"

export default function CommandPalette({ open, onOpenChange }) {
  const [query, setQuery] = useState("")
  const [selectedIndex, setSelectedIndex] = useState(0)
  const navigate = useNavigate()
  const user = useAuthStore((state) => state.user)
  const nodes = useFileStore((state) => state.nodes)
  const openPreview = useFileStore((state) => state.openPreview)
  const emptyTrash = useFileStore((state) => state.emptyTrash)

  const quickActions = useMemo(() => [
    {
      id: "ai-chat",
      title: "Ask AI Assistant about documents",
      category: "AI",
      icon: MessageSquare,
      action: () => navigate("/ai"),
    },
    {
      id: "ai-dupes",
      title: "Scan for duplicate files (reclaim space)",
      category: "AI",
      icon: Copy,
      action: () => navigate("/ai"),
    },
    {
      id: "empty-trash",
      title: "Empty Recycle Bin",
      category: "Storage",
      icon: Trash2,
      action: () => {
        if (confirm("Empty trash permanently?")) emptyTrash()
      },
    },
    {
      id: "storage-health",
      title: "Inspect drive health & partition status",
      category: "Diagnostics",
      icon: HardDrive,
      action: () => navigate("/storage"),
    },
  ], [navigate, emptyTrash])

  const navItems = useMemo(() => [
    { title: "My Drive", path: "/drive", icon: Folder, category: "Navigation" },
    { title: "Starred Files", path: "/starred", icon: Star, category: "Navigation" },
    { title: "Shared with Me", path: "/shared", icon: Share2, category: "Navigation" },
    { title: "Recycle Bin", path: "/trash", icon: Trash2, category: "Navigation" },
    { title: "Storage Analytics", path: "/storage", icon: HardDrive, category: "Navigation" },
    { title: "AI Intelligence Suite", path: "/ai", icon: Sparkles, category: "Navigation" },
    ...(user?.is_staff || user?.is_superuser
      ? [{ title: "Admin Dashboard", path: "/admin", icon: Shield, category: "Navigation" }]
      : []),
  ], [user])

  const handleKeyDown = useCallback(
    (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault()
        onOpenChange((prev) => !prev)
      }
    },
    [onOpenChange]
  )

  useEffect(() => {
    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [handleKeyDown])

  const filteredNav = navItems.filter((item) =>
    item.title.toLowerCase().includes(query.toLowerCase())
  )

  const filteredActions = quickActions.filter((item) =>
    item.title.toLowerCase().includes(query.toLowerCase())
  )

  const filteredFiles = (Array.isArray(nodes) ? nodes : []).filter((n) =>
    n.name?.toLowerCase().includes(query.toLowerCase())
  ).slice(0, 6)

  // Combined flat items for keyboard arrow selection
  const allItems = useMemo(() => {
    const list = []
    filteredActions.forEach((a) => list.push({ type: "action", data: a }))
    filteredNav.forEach((n) => list.push({ type: "nav", data: n }))
    filteredFiles.forEach((f) => list.push({ type: "file", data: f }))
    return list
  }, [filteredActions, filteredNav, filteredFiles])

  // Reset selected index when query changes
  useEffect(() => {
    setSelectedIndex(0)
  }, [query])

  const handleSelectCurrent = useCallback(() => {
    if (!allItems.length) return
    const current = allItems[selectedIndex] || allItems[0]
    if (!current) return

    onOpenChange(false)
    setQuery("")

    if (current.type === "action") {
      current.data.action()
    } else if (current.type === "nav") {
      navigate(current.data.path)
    } else if (current.type === "file") {
      openPreview(current.data)
    }
  }, [allItems, selectedIndex, onOpenChange, navigate, openPreview])

  const handleListKeyDown = (e) => {
    if (e.key === "ArrowDown") {
      e.preventDefault()
      setSelectedIndex((prev) => (prev + 1) % Math.max(allItems.length, 1))
    } else if (e.key === "ArrowUp") {
      e.preventDefault()
      setSelectedIndex((prev) => (prev - 1 + allItems.length) % Math.max(allItems.length, 1))
    } else if (e.key === "Enter") {
      e.preventDefault()
      handleSelectCurrent()
    }
  }

  let runningIndex = 0

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        onKeyDown={handleListKeyDown}
        className="glass border-white/20 text-popover-foreground w-[calc(100vw-2rem)] max-w-xl p-0 overflow-hidden shadow-2xl bg-popover/95 backdrop-blur-2xl rounded-3xl"
      >
        {/* SEARCH INPUT */}
        <div className="flex items-center px-4 border-b border-white/10 bg-white/3">
          <Search className="h-4 w-4 text-primary mr-3 shrink-0" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Type a command, page, or search files..."
            className="w-full h-13 bg-transparent text-sm outline-none placeholder:text-muted-foreground text-foreground"
            autoFocus
          />
          <kbd className="hidden sm:inline-block px-2 py-0.5 rounded text-[10px] font-mono border border-white/20 text-muted-foreground bg-white/5">
            ESC
          </kbd>
        </div>

        {/* RESULTS LIST */}
        <div className="max-h-96 overflow-y-auto p-2.5 space-y-4">
          {/* QUICK ACTIONS */}
          {filteredActions.length > 0 && (
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground px-2 py-1">
                Quick Actions
              </p>
              <div className="space-y-0.5">
                {filteredActions.map((item) => {
                  const Icon = item.icon
                  const currentIndex = runningIndex++
                  const isHighlighted = selectedIndex === currentIndex
                  return (
                    <button
                      key={item.id}
                      onClick={() => {
                        onOpenChange(false)
                        setQuery("")
                        item.action()
                      }}
                      className={`w-full flex items-center justify-between px-3 py-2.5 rounded-2xl text-xs transition text-left ${
                        isHighlighted
                          ? "bg-primary text-primary-foreground shadow-md"
                          : "text-foreground/85 hover:bg-white/10"
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <Icon className={`h-4 w-4 shrink-0 ${isHighlighted ? "text-primary-foreground" : "text-purple-400"}`} />
                        <span className="truncate">{item.title}</span>
                      </div>
                      <ArrowRight className="h-3.5 w-3.5 opacity-60 shrink-0" />
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          {/* NAVIGATION */}
          {filteredNav.length > 0 && (
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground px-2 py-1">
                Navigation
              </p>
              <div className="space-y-0.5">
                {filteredNav.map((item) => {
                  const Icon = item.icon
                  const currentIndex = runningIndex++
                  const isHighlighted = selectedIndex === currentIndex
                  return (
                    <button
                      key={item.path}
                      onClick={() => {
                        navigate(item.path)
                        onOpenChange(false)
                        setQuery("")
                      }}
                      className={`w-full flex items-center gap-3 px-3 py-2 rounded-xl text-xs transition text-left ${
                        isHighlighted
                          ? "bg-primary text-primary-foreground shadow-md"
                          : "text-foreground/85 hover:bg-white/10"
                      }`}
                    >
                      <Icon className={`h-4 w-4 shrink-0 ${isHighlighted ? "text-primary-foreground" : "text-primary"}`} />
                      <span>{item.title}</span>
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          {/* FILES & FOLDERS */}
          {filteredFiles.length > 0 && (
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground px-2 py-1">
                Files & Folders
              </p>
              <div className="space-y-0.5">
                {filteredFiles.map((node) => {
                  const isFolder = node.type === "FOLDER"
                  const currentIndex = runningIndex++
                  const isHighlighted = selectedIndex === currentIndex
                  return (
                    <button
                      key={node.id}
                      onClick={() => {
                        onOpenChange(false)
                        setQuery("")
                        openPreview(node)
                      }}
                      className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs transition text-left ${
                        isHighlighted
                          ? "bg-primary text-primary-foreground shadow-md"
                          : "text-zinc-200 hover:bg-white/10"
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        {isFolder ? (
                          <Folder className="h-4 w-4 text-amber-400 shrink-0" />
                        ) : (
                          <File className="h-4 w-4 text-primary shrink-0" />
                        )}
                        <span className="truncate">{node.name}</span>
                      </div>
                      {!isFolder && (
                        <span className="text-[11px] opacity-75 shrink-0">
                          {(node.size / 1024 / 1024).toFixed(2)} MB
                        </span>
                      )}
                    </button>
                  )
                })}
              </div>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
