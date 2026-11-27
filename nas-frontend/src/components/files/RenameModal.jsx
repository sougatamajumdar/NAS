import { useState, useEffect } from "react"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { Loader2 } from "lucide-react"
import { useFileStore } from "@/store/fileStore"

export default function RenameModal({ open, onOpenChange, node }) {
  const [name, setName] = useState("")
  const [saving, setSaving] = useState(false)
  const renameNode = useFileStore((state) => state.renameNode)

  useEffect(() => {
    if (node) {
      setName(node.name || "")
    }
  }, [node])

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!name.trim() || !node || saving) return
    setSaving(true)
    try {
      const res = await renameNode(node.id, name.trim())
      if (res?.success) {
        onOpenChange(false)
      }
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="glass border-white/10 text-foreground max-w-md">
        <DialogHeader>
          <DialogTitle>Rename {node?.type === "FOLDER" ? "Folder" : "File"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4 pt-2">
          <div>
            <label className="text-xs text-muted-foreground mb-1 block">New Name</label>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Enter name..."
              className="glass bg-white/5 border-white/10"
              disabled={saving}
              autoFocus
            />
          </div>
          <DialogFooter className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              disabled={saving}
              onClick={() => onOpenChange(false)}
              className="glass border-white/10"
            >
              Cancel
            </Button>
            <Button type="submit" disabled={saving || !name.trim() || name === node?.name}>
              {saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              {saving ? "Renaming..." : "Rename"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
