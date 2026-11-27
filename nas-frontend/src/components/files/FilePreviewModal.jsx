import { useState, useEffect } from "react"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog"
import {
  Download,
  Info,
  Copy,
  Check,
  Music,
  FileCode,
  FileText,
  Star,
  Sparkles,
  X,
  Loader2,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { useFileStore } from "@/store/fileStore"
import { formatBytes, formatDate } from "@/utils/formatters"
import { copyToClipboard } from "@/utils/clipboard"
import { toast } from "sonner"

export default function FilePreviewModal() {
  const {
    previewOpen,
    previewFile,
    previewUrl,
    previewLoading,
    previewError,
    closePreview,
    downloadFile,
    toggleStar,
    aiSummarize,
    aiLoading,
  } = useFileStore()

  const [textContent, setTextContent] = useState("")
  const [textLoading, setTextLoading] = useState(false)
  const [copied, setCopied] = useState(false)
  const [downloading, setDownloading] = useState(false)
  const [showMetadata, setShowMetadata] = useState(false)

  const mime = previewFile?.mime_type || ""
  const name = previewFile?.name || ""

  const isImage = mime.startsWith("image/")
  const isVideo = mime.startsWith("video/")
  const isAudio = mime.startsWith("audio/")
  const isPDF = mime === "application/pdf"
  const isText =
    mime.startsWith("text/") ||
    mime.includes("json") ||
    mime.includes("javascript") ||
    mime.includes("python") ||
    mime.includes("xml") ||
    /\.(txt|md|json|js|jsx|ts|tsx|py|html|css|env|yml|yaml|csv|log|sh)$/i.test(name)

  useEffect(() => {
    if (previewOpen && previewUrl && isText) {
      setTextLoading(true)
      fetch(previewUrl)
        .then((res) => res.text())
        .then((text) => {
          setTextContent(text)
          setTextLoading(false)
        })
        .catch(() => {
          setTextContent("Error reading text contents.")
          setTextLoading(false)
        })
    } else {
      setTextContent("")
    }
  }, [previewOpen, previewUrl, isText])

  if (!previewFile) {
    return null
  }

  const handleCopyText = async () => {
    const ok = await copyToClipboard(textContent)
    if (ok) {
      setCopied(true)
      toast.success("Text copied to clipboard")
      setTimeout(() => setCopied(false), 2000)
    } else {
      toast.error("Copy failed")
    }
  }

  const isStarred = Boolean(previewFile.is_starred)

  return (
    <Dialog open={previewOpen} onOpenChange={closePreview}>
      <DialogContent
        className="
          max-w-7xl
          w-[96vw]
          h-[94dvh]
          p-0
          overflow-hidden
          border-white/10
          bg-background
          text-foreground
          flex
          flex-col
        "
      >
        {/* HEADER BAR */}
        <DialogHeader className="px-4 sm:px-5 py-3.5 border-b border-white/10 bg-background/85 backdrop-blur-xl shrink-0 flex flex-row items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <DialogTitle className="text-base font-semibold truncate" title={previewFile.name}>
                {previewFile.name}
              </DialogTitle>
              {isStarred && (
                <Star className="h-4 w-4 fill-amber-400 text-amber-400 shrink-0" />
              )}
            </div>
            <DialogDescription className="text-xs text-muted-foreground flex items-center gap-2 mt-0.5">
              <span>{formatBytes(previewFile.size)}</span>
              <span>•</span>
              <span className="uppercase">{previewFile.mime_type || "File"}</span>
            </DialogDescription>
          </div>

          {/* ACTION BUTTONS */}
          <div className="flex items-center gap-2 shrink-0 pr-8">
            <button
              onClick={() => toggleStar(previewFile.id)}
              className={`p-2 rounded-xl glass border border-white/10 transition ${
                isStarred ? "text-amber-400 bg-amber-500/10" : "text-zinc-400 hover:text-white"
              }`}
              title={isStarred ? "Remove Star" : "Add Star"}
            >
              <Star className={`h-4 w-4 ${isStarred ? "fill-amber-400" : ""}`} />
            </button>

            <button
              onClick={() => setShowMetadata(!showMetadata)}
              className={`p-2 rounded-xl glass border border-white/10 transition ${
                showMetadata ? "bg-primary text-primary-foreground" : "text-zinc-400 hover:text-white"
              }`}
              title="File Details & Metadata"
            >
              <Info className="h-4 w-4" />
            </button>

            <Button
              size="sm"
              disabled={downloading}
              onClick={async () => {
                setDownloading(true)
                try {
                  await downloadFile(previewFile)
                } finally {
                  setDownloading(false)
                }
              }}
              className="h-9 px-3 text-xs flex items-center gap-1.5"
            >
              {downloading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Download className="h-4 w-4" />
              )}
              <span className="hidden sm:inline">{downloading ? "Downloading..." : "Download"}</span>
            </Button>
          </div>
        </DialogHeader>

        {/* MAIN BODY (PREVIEW + OPTIONAL METADATA PANEL) */}
        <div className="flex-1 min-h-0 flex overflow-hidden bg-black/60 relative">
          {/* VIEWER AREA */}
          <div className="flex-1 h-full overflow-hidden flex items-center justify-center p-2 sm:p-4">
            {previewLoading ? (
              <div className="text-center space-y-2">
                <div className="h-8 w-8 mx-auto rounded-full border-2 border-primary border-t-transparent animate-spin" />
                <p className="text-xs text-muted-foreground">Loading preview stream...</p>
              </div>
            ) : previewError ? (
              <div className="text-center text-red-400 text-sm max-w-md p-6 glass rounded-2xl border-red-500/20">
                {previewError}
              </div>
            ) : isImage ? (
              <div className="w-full h-full flex items-center justify-center overflow-auto">
                <img
                  src={previewUrl}
                  alt={previewFile.name}
                  className="max-w-full max-h-full object-contain rounded-lg shadow-2xl transition-transform"
                />
              </div>
            ) : isPDF ? (
              <iframe
                src={previewUrl}
                title={previewFile.name}
                className="w-full h-full border-0 rounded-lg bg-zinc-900"
              />
            ) : isVideo ? (
              <div className="w-full h-full flex items-center justify-center bg-black">
                <video
                  controls
                  autoPlay
                  playsInline
                  preload="metadata"
                  className="max-w-full max-h-full rounded-lg shadow-2xl"
                >
                  <source src={previewUrl} type={mime} />
                  Your browser does not support the video tag.
                </video>
              </div>
            ) : isAudio ? (
              <div className="max-w-md w-full glass border border-white/10 rounded-3xl p-6 sm:p-8 space-y-6 bg-zinc-950/80 shadow-2xl text-center">
                <div className="h-20 w-20 mx-auto rounded-3xl bg-pink-500/10 border border-pink-500/20 flex items-center justify-center text-pink-400">
                  <Music className="h-10 w-10" />
                </div>
                <div>
                  <h3 className="font-semibold text-base truncate">{previewFile.name}</h3>
                  <p className="text-xs text-muted-foreground mt-1">Audio Recording / Track</p>
                </div>
                <audio controls autoPlay className="w-full mt-4">
                  <source src={previewUrl} type={mime} />
                  Your browser does not support audio playback.
                </audio>
              </div>
            ) : isText ? (
              <div className="w-full h-full glass border border-white/10 rounded-2xl overflow-hidden flex flex-col bg-zinc-950/90">
                <div className="flex items-center justify-between px-4 py-2 border-b border-white/10 bg-white/5 text-xs text-muted-foreground">
                  <span className="flex items-center gap-1.5">
                    <FileCode className="h-3.5 w-3.5 text-primary" />
                    Plaintext / Code Preview
                  </span>
                  <button
                    onClick={handleCopyText}
                    className="hover:text-white transition flex items-center gap-1"
                  >
                    {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                    {copied ? "Copied" : "Copy Content"}
                  </button>
                </div>
                <div className="flex-1 overflow-auto p-4 font-mono text-xs leading-relaxed text-zinc-300">
                  {textLoading ? (
                    <div className="py-8 text-center text-muted-foreground">Reading contents...</div>
                  ) : (
                    <pre className="whitespace-pre-wrap">{textContent || "(File is empty)"}</pre>
                  )}
                </div>
              </div>
            ) : (
              <div className="text-center space-y-4 max-w-sm glass rounded-3xl p-8 border-white/10 bg-white/3">
                <div className="h-16 w-16 mx-auto rounded-2xl bg-white/5 border border-white/10 flex items-center justify-center text-muted-foreground">
                  <FileText className="h-8 w-8" />
                </div>
                <div>
                  <h4 className="text-base font-semibold">No direct preview available</h4>
                  <p className="text-xs text-muted-foreground mt-1">
                    This file format ({mime || "unknown"}) cannot be previewed in the browser. You can download it to view locally.
                  </p>
                </div>
                <Button onClick={() => downloadFile(previewFile)} className="w-full">
                  <Download className="h-4 w-4 mr-2" />
                  Download File
                </Button>
              </div>
            )}
          </div>

          {/* METADATA SIDEBAR */}
          {showMetadata && (
            <div className="absolute inset-0 z-20 w-full md:static md:w-80 border-l border-white/10 bg-background/95 backdrop-blur-xl p-5 overflow-y-auto space-y-5 shrink-0">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-2">
                  <Info className="h-3.5 w-3.5 text-primary" />
                  File Details
                </h4>
                <button
                  type="button"
                  onClick={() => setShowMetadata(false)}
                  className="md:hidden h-7 w-7 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center text-muted-foreground hover:text-foreground"
                  aria-label="Close details"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="space-y-3 text-xs">
                <div>
                  <p className="text-[11px] text-muted-foreground">Filename</p>
                  <p className="font-medium text-foreground break-words mt-0.5">{previewFile.name}</p>
                </div>

                <div>
                  <p className="text-[11px] text-muted-foreground">Size</p>
                  <p className="font-medium text-foreground mt-0.5">{formatBytes(previewFile.size)}</p>
                </div>

                <div>
                  <p className="text-[11px] text-muted-foreground">MIME Type</p>
                  <p className="font-mono text-muted-foreground text-[11px] mt-0.5 break-words">{previewFile.mime_type || "N/A"}</p>
                </div>

                <div>
                  <p className="text-[11px] text-muted-foreground">Modified</p>
                  <p className="text-muted-foreground mt-0.5">{formatDate(previewFile.updated_at || previewFile.created_at)}</p>
                </div>

                {previewFile.hash && (
                  <div>
                    <p className="text-[11px] text-muted-foreground">SHA-256 Checksum</p>
                    <p className="font-mono text-[10px] text-muted-foreground break-all bg-white/5 p-1.5 rounded-lg mt-0.5">
                      {previewFile.hash}
                    </p>
                  </div>
                )}
              </div>

              {/* AI INSIGHTS IN METADATA */}
              <div className="pt-3 border-t border-white/10 space-y-2">
                <div className="flex items-center justify-between">
                  <h5 className="text-[11px] font-semibold uppercase tracking-wider text-purple-400 flex items-center gap-1.5">
                    <Sparkles className="h-3.5 w-3.5" />
                    AI Intelligence
                  </h5>
                  {!previewFile.ai_summary && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => aiSummarize(previewFile.id)}
                      disabled={aiLoading}
                      className="h-6 px-2 text-[10px] text-purple-400 hover:text-foreground hover:bg-purple-500/20"
                    >
                      {aiLoading ? "Analyzing..." : "Summarize"}
                    </Button>
                  )}
                </div>

                {previewFile.ai_summary && (
                  <div className="p-3 rounded-xl bg-purple-500/10 border border-purple-500/20 text-xs text-foreground/90 leading-relaxed whitespace-pre-wrap font-sans">
                    {previewFile.ai_summary}
                  </div>
                )}

                {previewFile.ai_tags && previewFile.ai_tags.length > 0 && (
                  <div className="flex flex-wrap gap-1 pt-1">
                    {previewFile.ai_tags.map((t) => (
                      <span key={t} className="px-2 py-0.5 rounded text-[10px] bg-purple-500/20 text-purple-400">
                        #{t}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
