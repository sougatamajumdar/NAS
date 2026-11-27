import { useState, useEffect } from "react"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { Tag, X, Plus, Loader2 } from "lucide-react"
import { useFileStore } from "@/store/fileStore"

export default function TagModal({ open, onOpenChange, node }) {
  const [tags, setTags] = useState([])
  const [newTag, setNewTag] = useState("")
  const [saving, setSaving] = useState(false)
  const updateNodeTags = useFileStore((state) => state.updateNodeTags)

  useEffect(() => {
    if (node) {
      setTags(node.tags || [])
    }
  }, [node])

  const handleAddTag = async (e) => {
    e.preventDefault()
    const trimmed = newTag.trim().toLowerCase()
    if (!trimmed || tags.includes(trimmed) || saving) return
    const updated = [...tags, trimmed]
    setTags(updated)
    setNewTag("")
    if (node?.id) {
      setSaving(true)
      try {
        await updateNodeTags(node.id, updated)
      } finally {
        setSaving(false)
      }
    }
  }

  const handleRemoveTag = async (tagToRemove) => {
    if (saving) return
    const updated = tags.filter((t) => t !== tagToRemove)
    setTags(updated)
    if (node?.id) {
      setSaving(true)
      try {
        await updateNodeTags(node.id, updated)
      } finally {
        setSaving(false)
      }
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="glass border-white/10 text-foreground max-w-sm">
        <DialogHeader>
          <div className="flex items-center gap-2">
            <Tag className="h-4 w-4 text-primary" />
            <DialogTitle>Manage Tags</DialogTitle>
            {saving && <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground ml-auto" />}
          </div>
        </DialogHeader>

        <div className="space-y-4 pt-2">
          <form onSubmit={handleAddTag} className="flex gap-2">
            <Input
              value={newTag}
              onChange={(e) => setNewTag(e.target.value)}
              placeholder="Add tag (e.g. project, invoice)..."
              disabled={saving}
              className="h-9 glass bg-white/5 border-white/10 text-xs"
            />
            <Button type="submit" size="sm" disabled={saving || !newTag.trim()} className="h-9 px-3">
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
            </Button>
          </form>

          <div>
            <p className="text-xs text-muted-foreground mb-2">Applied Tags:</p>
            {tags.length === 0 ? (
              <p className="text-xs text-muted-foreground italic">No tags attached</p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {tags.map((t) => (
                  <span
                    key={t}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-primary/20 text-primary-foreground border border-primary/30"
                  >
                    #{t}
                    <button
                      type="button"
                      onClick={() => handleRemoveTag(t)}
                      className="hover:text-red-400 transition"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
