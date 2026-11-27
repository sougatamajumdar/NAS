import { useState } from "react"
import { motion, AnimatePresence } from "framer-motion"
import { Archive, FolderInput, Trash2, X, Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useFileStore } from "@/store/fileStore"
import MoveModal from "./MoveModal"

export default function BatchActionBar() {
  const selectedNodeIds = useFileStore((state) => state.selectedNodeIds)
  const clearSelection = useFileStore((state) => state.clearSelection)
  const batchDelete = useFileStore((state) => state.batchDelete)
  const batchDownload = useFileStore((state) => state.batchDownload)

  const [moveOpen, setMoveOpen] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [downloading, setDownloading] = useState(false)

  if (selectedNodeIds.length === 0) return null

  const handleDelete = async () => {
    if (confirm(`Move ${selectedNodeIds.length} items to trash?`)) {
      setDeleting(true)
      try {
        await batchDelete(selectedNodeIds)
      } finally {
        setDeleting(false)
      }
    }
  }

  const handleDownload = async () => {
    setDownloading(true)
    try {
      await batchDownload(selectedNodeIds)
    } finally {
      setDownloading(false)
    }
  }

  const isBusy = deleting || downloading

  return (
    <>
      <AnimatePresence>
        <motion.div
          initial={{ y: 80, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 80, opacity: 0 }}
          className="fixed bottom-4 sm:bottom-6 left-1/2 -translate-x-1/2 z-40 max-w-[calc(100vw-1.5rem)] flex items-center gap-2 sm:gap-3 px-3 sm:px-5 py-2.5 sm:py-3 rounded-2xl glass border border-white/20 shadow-2xl backdrop-blur-2xl bg-popover/90 text-popover-foreground"
        >
          <div className="flex items-center gap-2 border-r border-white/10 pr-3">
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
              {selectedNodeIds.length}
            </span>
            <span className="text-sm font-medium">selected</span>
          </div>

          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="ghost"
              disabled={isBusy}
              onClick={handleDownload}
              className="h-9 px-3 glass border-white/10 hover:bg-white/10 text-xs flex items-center gap-1.5"
            >
              {downloading ? (
                <Loader2 className="h-4 w-4 text-blue-400 animate-spin" />
              ) : (
                <Archive className="h-4 w-4 text-blue-400" />
              )}
              <span className="hidden sm:inline">{downloading ? "Zipping..." : "Download ZIP"}</span>
            </Button>

            <Button
              size="sm"
              variant="ghost"
              disabled={isBusy}
              onClick={() => setMoveOpen(true)}
              className="h-9 px-3 glass border-white/10 hover:bg-white/10 text-xs flex items-center gap-1.5"
            >
              <FolderInput className="h-4 w-4 text-amber-400" />
              <span className="hidden sm:inline">Move</span>
            </Button>

            <Button
              size="sm"
              variant="ghost"
              onClick={handleDelete}
              disabled={isBusy}
              className="h-9 px-3 text-red-400 hover:text-red-300 hover:bg-red-500/10 text-xs flex items-center gap-1.5"
            >
              {deleting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Trash2 className="h-4 w-4" />
              )}
              <span className="hidden sm:inline">{deleting ? "Deleting..." : "Delete"}</span>
            </Button>

            <button
              onClick={clearSelection}
              disabled={isBusy}
              className="p-1.5 rounded-lg hover:bg-white/10 text-muted-foreground hover:text-foreground transition ml-1 disabled:opacity-40"
              title="Clear selection"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </motion.div>
      </AnimatePresence>

      <MoveModal
        open={moveOpen}
        onOpenChange={setMoveOpen}
        isBatch={true}
        batchNodeIds={selectedNodeIds}
      />
    </>
  )
}
