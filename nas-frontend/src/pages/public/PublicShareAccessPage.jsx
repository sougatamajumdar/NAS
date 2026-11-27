import { useState, useEffect, useCallback } from "react"
import { useParams } from "react-router-dom"
import { Lock, Download, File, Globe, AlertCircle, Eye } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Card } from "@/components/ui/card"
import api from "@/services/api"
import { formatBytes } from "@/utils/formatters"
import { toast } from "sonner"

function isTextLike(mime = "", filename = "") {
  return (
    mime.startsWith("text/") ||
    mime === "application/json" ||
    mime === "application/xml" ||
    /\.(txt|md|json|csv|log|js|ts|jsx|tsx|py|yaml|yml|xml|html|css)$/i.test(filename)
  )
}

export default function PublicShareAccessPage() {
  const { token } = useParams()
  const [nodeData, setNodeData] = useState(null)
  const [passwordRequired, setPasswordRequired] = useState(false)
  const [password, setPassword] = useState("")
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [downloading, setDownloading] = useState(false)
  const [previewLoading, setPreviewLoading] = useState(false)
  const [previewUrl, setPreviewUrl] = useState(null)
  const [previewText, setPreviewText] = useState("")
  const [previewMime, setPreviewMime] = useState("")

  const loadInlinePreview = useCallback(
    async (data, pwd = "") => {
      const name = data?.name || data?.node_name || ""
      const mime = data?.mime_type || ""
      const canInline =
        mime.startsWith("image/") ||
        mime === "application/pdf" ||
        mime.startsWith("audio/") ||
        mime.startsWith("video/") ||
        isTextLike(mime, name)

      if (!canInline) return

      setPreviewLoading(true)
      try {
        const res = await api.post(
          `/public/share/${token}/preview/`,
          pwd ? { password: pwd } : {},
          { responseType: "blob" }
        )
        const blob = res.data
        const resolvedMime = mime || blob?.type || ""
        setPreviewMime(resolvedMime)

        if (isTextLike(resolvedMime, name)) {
          const text = await blob.text()
          setPreviewText(text.slice(0, 100000))
          setPreviewUrl(null)
        } else {
          const url = URL.createObjectURL(blob)
          setPreviewUrl((prev) => {
            if (prev && prev.startsWith("blob:")) URL.revokeObjectURL(prev)
            return url
          })
          setPreviewText("")
        }
      } catch {
        // Preview is optional enhancement; don't block main share view
      } finally {
        setPreviewLoading(false)
      }
    },
    [token]
  )

  const fetchAccess = useCallback(async (pwd = "") => {
    setLoading(true)
    setError(null)
    try {
      const payload = pwd ? { password: pwd } : {}
      const res = await api.post(`/public/share/${token}/access/`, payload)
      setNodeData(res.data)
      setPasswordRequired(false)
      loadInlinePreview(res.data, pwd)
    } catch (err) {
      if (err.response?.status === 401) {
        setPasswordRequired(true)
        if (pwd) {
          toast.error("Incorrect password")
        }
      } else {
        setError(err.response?.data?.error || "This share link has expired or does not exist.")
      }
    } finally {
      setLoading(false)
    }
  }, [token, loadInlinePreview])

  useEffect(() => {
    fetchAccess()
  }, [fetchAccess])

  useEffect(() => {
    return () => {
      if (previewUrl && previewUrl.startsWith("blob:")) {
        URL.revokeObjectURL(previewUrl)
      }
    }
  }, [previewUrl])

  const handlePasswordSubmit = (e) => {
    e.preventDefault()
    if (!password.trim()) return
    fetchAccess(password.trim())
  }

  const handleDownload = async () => {
    setDownloading(true)
    try {
      const response = await api.post(
        `/public/share/${token}/download/`,
        password ? { password } : {},
        { responseType: "blob" }
      )
      const blobUrl = URL.createObjectURL(response.data)
      const link = document.createElement("a")
      link.href = blobUrl
      link.download = nodeData?.name || nodeData?.node_name || "downloaded_file"
      document.body.appendChild(link)
      link.click()
      link.remove()
      URL.revokeObjectURL(blobUrl)
      toast.success("Download started")
    } catch {
      toast.error("Download failed or unauthorized")
    } finally {
      setDownloading(false)
    }
  }

  const hasInlinePreview = Boolean(previewUrl || previewText || previewLoading)

  return (
    <div className="min-h-screen bg-background flex flex-col items-center justify-center p-4">
      <Card
        className={`glass border-white/10 rounded-3xl p-6 md:p-8 w-full bg-card/70 shadow-2xl space-y-6 ${
          hasInlinePreview ? "max-w-3xl" : "max-w-md"
        }`}
      >
        {/* LOGO */}
        <div className="flex items-center justify-center gap-2 text-primary">
          <Globe className="h-6 w-6" />
          <span className="font-bold text-lg text-foreground">Public NAS Share</span>
        </div>

        {loading ? (
          <div className="py-12 text-center text-sm text-muted-foreground">
            Verifying share link...
          </div>
        ) : error ? (
          <div className="text-center py-6 space-y-3">
            <div className="h-12 w-12 mx-auto rounded-full bg-red-500/10 border border-red-500/20 flex items-center justify-center text-red-400">
              <AlertCircle className="h-6 w-6" />
            </div>
            <h3 className="text-base font-semibold text-red-400">Link Unavailable</h3>
            <p className="text-xs text-muted-foreground">{error}</p>
          </div>
        ) : passwordRequired ? (
          <form onSubmit={handlePasswordSubmit} className="space-y-4">
            <div className="text-center space-y-1">
              <div className="h-12 w-12 mx-auto rounded-full bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400">
                <Lock className="h-6 w-6" />
              </div>
              <h3 className="text-base font-semibold">Password Protected</h3>
              <p className="text-xs text-muted-foreground">
                Enter the password provided by the owner to access this file.
              </p>
            </div>

            <Input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter password..."
              className="glass bg-white/5 border-white/10 h-11"
              autoFocus
            />

            <Button type="submit" className="w-full h-11">
              Unlock File
            </Button>
          </form>
        ) : (
          <div className="space-y-5 text-center">
            <div className="h-16 w-16 mx-auto rounded-2xl bg-primary/20 border border-primary/30 flex items-center justify-center text-primary">
              <File className="h-8 w-8" />
            </div>

            <div>
              <h3
                className="text-lg font-semibold truncate"
                title={nodeData?.name || nodeData?.node_name}
              >
                {nodeData?.name || nodeData?.node_name}
              </h3>
              <p className="text-xs text-muted-foreground mt-1">
                Size: {formatBytes(nodeData?.size ?? nodeData?.node_size ?? 0)}
              </p>
            </div>

            {nodeData?.ai_summary && (
              <div className="p-3.5 rounded-2xl bg-white/5 border border-white/10 text-left text-xs text-foreground/90">
                <p className="text-[10px] uppercase font-bold text-purple-400 mb-1">AI Summary</p>
                <p className="line-clamp-4 leading-relaxed">{nodeData.ai_summary}</p>
              </div>
            )}

            {/* INLINE PREVIEW */}
            {(previewLoading || previewUrl || previewText) && (
              <div className="rounded-2xl border border-white/10 bg-black/40 p-3 text-left space-y-2">
                <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider font-semibold text-muted-foreground">
                  <Eye className="h-3.5 w-3.5 text-primary" />
                  Inline Preview
                </div>

                {previewLoading ? (
                  <p className="py-8 text-center text-xs text-muted-foreground">
                    Loading preview...
                  </p>
                ) : previewMime.startsWith("image/") && previewUrl ? (
                  <img
                    src={previewUrl}
                    alt={nodeData?.name || nodeData?.node_name}
                    className="max-h-[420px] mx-auto object-contain rounded-xl"
                  />
                ) : previewMime === "application/pdf" && previewUrl ? (
                  <iframe
                    src={previewUrl}
                    title={nodeData?.name || nodeData?.node_name}
                    className="w-full h-[420px] rounded-xl border-0 bg-zinc-900"
                  />
                ) : previewMime.startsWith("video/") && previewUrl ? (
                  <video controls playsInline className="w-full max-h-[400px] rounded-xl">
                    <source src={previewUrl} type={previewMime} />
                  </video>
                ) : previewMime.startsWith("audio/") && previewUrl ? (
                  <audio controls className="w-full">
                    <source src={previewUrl} type={previewMime} />
                  </audio>
                ) : previewText ? (
                  <pre className="text-xs font-mono leading-relaxed max-h-80 overflow-auto whitespace-pre-wrap p-3 rounded-xl bg-black/30 text-foreground">
                    {previewText}
                  </pre>
                ) : null}
              </div>
            )}

            {nodeData?.allow_download !== false ? (
              <Button onClick={handleDownload} disabled={downloading} className="w-full h-11 flex items-center justify-center gap-2">
                <Download className="h-4 w-4" />
                {downloading ? "Downloading..." : "Download File"}
              </Button>
            ) : (
              <p className="text-xs text-muted-foreground">
                View-only share (downloads disabled by owner)
              </p>
            )}
          </div>
        )}
      </Card>
    </div>
  )
}
