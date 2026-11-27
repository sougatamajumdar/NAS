import { useState, useEffect } from "react"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Folder, HardDrive, Loader2 } from "lucide-react"
import api from "@/services/api"
import { useFileStore } from "@/store/fileStore"

export default function MoveModal({ open, onOpenChange, node, isBatch = false, batchNodeIds = [] }) {
  const [folders, setFolders] = useState([])
  const [selectedFolderId, setSelectedFolderId] = useState(null)
  const [loading, setLoading] = useState(false)
  const [moving, setMoving] = useState(false)
  const moveNode = useFileStore((state) => state.moveNode)
  const batchMove = useFileStore((state) => state.batchMove)

  useEffect(() => {
    if (!open) return
    const fetchFolders = async () => {
      setLoading(true)
      try {
        const res = await api.get("/nodes/?type=FOLDER&all_folders=true&page_size=200")
        const allFolders = res.data.results || res.data || []
        const excluded = new Set(isBatch ? batchNodeIds : node ? [node.id] : [])
        const filtered = allFolders.filter((f) => !excluded.has(f.id))
        setFolders(filtered)
      } catch (err) {
        console.error("Failed to load folders for move:", err)
      } finally {
        setLoading(false)
      }
    }
    fetchFolders()
    setSelectedFolderId(null)
  }, [open, node, isBatch, batchNodeIds])

  const handleMove = async () => {
    setMoving(true)
    try {
      if (isBatch) {
        await batchMove(batchNodeIds, selectedFolderId)
        onOpenChange(false)
      } else if (node) {
        const res = await moveNode(node.id, selectedFolderId)
        if (res?.success) {
          onOpenChange(false)
        }
      }
    } finally {
      setMoving(false)
    }
  }

  const targetCount = isBatch ? batchNodeIds.length : 1

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="glass border-white/10 text-foreground max-w-md">
        <DialogHeader>
          <DialogTitle>Move {targetCount > 1 ? `${targetCount} items` : node?.name || "Item"}</DialogTitle>
        </DialogHeader>

        <div className="space-y-3 py-2">
          <p className="text-xs text-muted-foreground">Select destination folder:</p>
          <div className="max-h-60 overflow-y-auto space-y-1 pr-1">
            {/* Root Option */}
            <button
              type="button"
              onClick={() => setSelectedFolderId(null)}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl border transition text-left text-sm ${
                selectedFolderId === null
                  ? "bg-primary/20 border-primary text-primary-foreground font-medium"
                  : "border-white/5 hover:bg-white/5 text-muted-foreground"
              }`}
            >
              <HardDrive className="h-4 w-4 shrink-0 text-primary" />
              <span>Drive Root (Top Level)</span>
            </button>

            {loading ? (
              <div className="py-4 text-center text-xs text-muted-foreground">Loading folders...</div>
            ) : folders.length === 0 ? (
              <div className="py-2 text-center text-xs text-muted-foreground">No other folders available</div>
            ) : (
              folders.map((folder) => (
                <button
                  key={folder.id}
                  type="button"
                  onClick={() => setSelectedFolderId(folder.id)}
                  className={`w-full flex items-center gap-3 px-3 py-2 rounded-xl border transition text-left text-sm ${
                    selectedFolderId === folder.id
                      ? "bg-primary/20 border-primary text-primary-foreground font-medium"
                      : "border-white/5 hover:bg-white/5 text-foreground"
                  }`}
                >
                  <Folder className="h-4 w-4 shrink-0 text-amber-400" />
                  <span className="truncate">{folder.name}</span>
                </button>
              ))
            )}
          </div>
        </div>

        <DialogFooter className="flex justify-end gap-2 pt-2">
          <Button
            type="button"
            variant="outline"
            disabled={moving}
            onClick={() => onOpenChange(false)}
            className="glass border-white/10"
          >
            Cancel
          </Button>
          <Button onClick={handleMove} disabled={loading || moving}>
            {moving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
            {moving ? "Moving..." : "Move Here"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
