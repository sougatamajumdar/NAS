import { useState, useEffect, useCallback } from "react"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { Globe, Copy, Check, Trash2, Key, Calendar, Loader2 } from "lucide-react"
import { toast } from "sonner"
import { useFileStore } from "@/store/fileStore"
import { copyToClipboard } from "@/utils/clipboard"

export default function PublicShareModal({ open, onOpenChange, node }) {
  const [password, setPassword] = useState("")
  const [expiresAt, setExpiresAt] = useState("")
  const [allowDownload, setAllowDownload] = useState(true)
  const [existingShares, setExistingShares] = useState([])
  const [copiedToken, setCopiedToken] = useState(null)
  const [creating, setCreating] = useState(false)
  const [loadingShares, setLoadingShares] = useState(false)
  const [revokingId, setRevokingId] = useState(null)

  const createPublicShare = useFileStore((state) => state.createPublicShare)
  const fetchPublicShares = useFileStore((state) => state.fetchPublicShares)
  const revokePublicShare = useFileStore((state) => state.revokePublicShare)

  const loadShares = useCallback(async () => {
    if (!node?.id) return
    setLoadingShares(true)
    try {
      const shares = await fetchPublicShares(node.id)
      setExistingShares(shares || [])
    } finally {
      setLoadingShares(false)
    }
  }, [node?.id, fetchPublicShares])

  useEffect(() => {
    if (open && node) {
      loadShares()
    } else {
      setPassword("")
      setExpiresAt("")
      setCopiedToken(null)
    }
  }, [open, node, loadShares])

  const handleCreate = async (e) => {
    e.preventDefault()
    if (!node) return
    setCreating(true)
    try {
      const payload = {
        node_id: node.id,
        allow_download: allowDownload,
      }
      if (password.trim()) payload.password = password.trim()
      if (expiresAt) payload.expires_at = new Date(expiresAt).toISOString()

      await createPublicShare(payload)
      setPassword("")
      setExpiresAt("")
      await loadShares()
    } catch {
      // error handled in store
    } finally {
      setCreating(false)
    }
  }

  const handleRevoke = async (shareId) => {
    setRevokingId(shareId)
    try {
      await revokePublicShare(shareId)
      await loadShares()
    } finally {
      setRevokingId(null)
    }
  }

  const handleCopyLink = async (token) => {
    const shareUrl = `${window.location.origin}/public/share/${token}`
    const ok = await copyToClipboard(shareUrl)
    if (ok) {
      setCopiedToken(token)
      toast.success("Public link copied to clipboard!")
      setTimeout(() => setCopiedToken(null), 3000)
    } else {
      toast.error("Could not copy link automatically")
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="glass border-white/10 text-foreground max-w-lg">
        <DialogHeader>
          <div className="flex items-center gap-2">
            <Globe className="h-5 w-5 text-primary" />
            <DialogTitle>Public Share Link</DialogTitle>
          </div>
        </DialogHeader>

        <div className="space-y-5 pt-2">
          {/* Create new share section */}
          <form onSubmit={handleCreate} className="p-3.5 rounded-2xl bg-white/5 border border-white/5 space-y-3">
            <h4 className="text-sm font-medium">Create New Share Link</h4>
            
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div>
                <label className="text-xs text-muted-foreground flex items-center gap-1 mb-1">
                  <Key className="h-3 w-3" /> Optional Password
                </label>
                <Input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Password protect..."
                  className="h-9 glass bg-white/5 border-white/10 text-xs"
                />
              </div>

              <div>
                <label className="text-xs text-muted-foreground flex items-center gap-1 mb-1">
                  <Calendar className="h-3 w-3" /> Expiration Date
                </label>
                <Input
                  type="datetime-local"
                  value={expiresAt}
                  onChange={(e) => setExpiresAt(e.target.value)}
                  className="h-9 glass bg-white/5 border-white/10 text-xs"
                />
              </div>
            </div>

            <div className="flex items-center justify-between pt-1">
              <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer">
                <input
                  type="checkbox"
                  checked={allowDownload}
                  onChange={(e) => setAllowDownload(e.target.checked)}
                  className="rounded border-white/20 bg-white/10 text-primary"
                />
                Allow file download
              </label>

              <Button type="submit" size="sm" disabled={creating}>
                {creating && <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />}
                {creating ? "Generating..." : "Generate Link"}
              </Button>
            </div>
          </form>

          {/* Active shares list */}
          <div className="space-y-2">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Active Public Links ({existingShares.length})
            </h4>

            {loadingShares ? (
              <div className="flex items-center justify-center gap-2 py-4 text-xs text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin text-primary" />
                <span>Loading active share links...</span>
              </div>
            ) : existingShares.length === 0 ? (
              <p className="text-xs text-muted-foreground py-2 text-center">
                No active public links for this item.
              </p>
            ) : (
              <div className="max-h-52 overflow-y-auto space-y-2 pr-1">
                {existingShares.map((share) => {
                  const token = share.share_token || share.token || ""
                  const hasPwd = Boolean(share.has_password || share.is_password_protected)
                  return (
                    <div
                      key={share.id}
                      className="flex items-center justify-between p-3 rounded-xl border border-white/10 bg-white/5 gap-2"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-mono truncate text-primary">
                            ...{token.slice(-10)}
                          </span>
                          {hasPwd && (
                            <span className="px-1.5 py-0.5 rounded text-[10px] bg-amber-500/20 text-amber-300 font-medium">
                              Password
                            </span>
                          )}
                          {share.expires_at && (
                            <span className="text-[10px] text-muted-foreground">
                              Expires: {new Date(share.expires_at).toLocaleDateString()}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-muted-foreground mt-0.5">
                          Downloads: {share.download_count ?? share.view_count ?? 0}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => handleCopyLink(token)}
                          className="h-8 px-2 glass border-white/10 text-xs"
                          title="Copy Public Link"
                        >
                          {copiedToken === token ? (
                            <Check className="h-3.5 w-3.5 text-emerald-400" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={revokingId === share.id}
                          onClick={() => handleRevoke(share.id)}
                          className="h-8 px-2 text-red-400 hover:text-red-300 hover:bg-red-500/10 text-xs"
                          title="Revoke Link"
                        >
                          {revokingId === share.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Trash2 className="h-3.5 w-3.5" />
                          )}
                        </Button>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
