import { useState } from "react"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Sparkles, FileText, Image as ImageIcon, Tags, Copy, Check, RefreshCw } from "lucide-react"
import { toast } from "sonner"
import { useFileStore } from "@/store/fileStore"
import { copyToClipboard } from "@/utils/clipboard"

export default function AISummaryModal({ open, onOpenChange, node }) {
  const [copied, setCopied] = useState(false)
  const [actionType, setActionType] = useState(null) // 'summarize' | 'ocr' | 'tag' | null

  const storeNodes = useFileStore((state) => state.nodes)
  const aiAllFiles = useFileStore((state) => state.aiAllFiles)
  const activeNode =
    storeNodes.find((n) => n.id === node?.id) ||
    aiAllFiles.find((n) => n.id === node?.id) ||
    node

  const aiSummarize = useFileStore((state) => state.aiSummarize)
  const aiOcr = useFileStore((state) => state.aiOcr)
  const aiAutoTag = useFileStore((state) => state.aiAutoTag)

  if (!activeNode) return null

  const handleGenerateSummary = async () => {
    setActionType("summarize")
    try {
      await aiSummarize(activeNode.id)
    } finally {
      setActionType(null)
    }
  }

  const handleExtractOcr = async () => {
    setActionType("ocr")
    try {
      await aiOcr(activeNode.id)
    } finally {
      setActionType(null)
    }
  }

  const handleAutoTag = async () => {
    setActionType("tag")
    try {
      await aiAutoTag(activeNode.id)
    } finally {
      setActionType(null)
    }
  }

  const handleCopy = async (text) => {
    const ok = await copyToClipboard(text)
    if (ok) {
      setCopied(true)
      toast.success("Copied to clipboard")
      setTimeout(() => setCopied(false), 2000)
    } else {
      toast.error("Copy failed")
    }
  }

  const isOcrSupported =
    activeNode.mime_type?.startsWith("image/") ||
    activeNode.mime_type === "application/pdf" ||
    /\.(jpg|jpeg|png|webp|bmp|tiff|pdf)$/i.test(activeNode.name || "")

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="glass border-white/10 text-foreground max-w-lg max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-purple-400" />
            <DialogTitle className="truncate">AI Intelligence: {activeNode.name}</DialogTitle>
          </div>
        </DialogHeader>

        <div className="space-y-4 pt-2">
          {/* Quick AI Action Buttons */}
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={handleGenerateSummary}
              disabled={Boolean(actionType)}
              className="glass border-purple-500/30 text-purple-300 hover:bg-purple-500/10 text-xs"
            >
              <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${actionType === "summarize" ? "animate-spin" : ""}`} />
              {actionType === "summarize" ? "Summarizing..." : "Summarize"}
            </Button>

            {isOcrSupported && (
              <Button
                size="sm"
                variant="outline"
                onClick={handleExtractOcr}
                disabled={Boolean(actionType)}
                className="glass border-blue-500/30 text-blue-300 hover:bg-blue-500/10 text-xs"
              >
                <ImageIcon className={`mr-1.5 h-3.5 w-3.5 ${actionType === "ocr" ? "animate-spin" : ""}`} />
                {actionType === "ocr" ? "Scanning OCR..." : "OCR Scan"}
              </Button>
            )}

            <Button
              size="sm"
              variant="outline"
              onClick={handleAutoTag}
              disabled={Boolean(actionType)}
              className="glass border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/10 text-xs"
            >
              <Tags className={`mr-1.5 h-3.5 w-3.5 ${actionType === "tag" ? "animate-spin" : ""}`} />
              {actionType === "tag" ? "Classifying..." : "Auto-Generate Tags"}
            </Button>
          </div>

          {/* AI Summary Section */}
          <div className="p-3.5 rounded-2xl bg-white/5 border border-white/10 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-purple-400 flex items-center gap-1.5">
                <FileText className="h-3.5 w-3.5" /> Document Summary
              </span>
              {activeNode.ai_summary && (
                <button
                  type="button"
                  onClick={() => handleCopy(activeNode.ai_summary)}
                  className="text-xs text-muted-foreground hover:text-white transition flex items-center gap-1"
                >
                  {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                  Copy
                </button>
              )}
            </div>

            {actionType === "summarize" ? (
              <div className="flex items-center gap-2 py-4 text-xs text-purple-400">
                <Sparkles className="h-4 w-4 animate-spin shrink-0" />
                <span className="animate-pulse">Analyzing document contents and synthesizing AI summary...</span>
              </div>
            ) : activeNode.ai_summary ? (
              <div className="text-xs leading-relaxed text-zinc-300 whitespace-pre-wrap font-sans">
                {activeNode.ai_summary}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground italic">
                No summary generated yet. Click &quot;Summarize&quot; above to analyze this file.
              </p>
            )}
          </div>

          {/* AI Suggested Tags */}
          <div className="p-3 rounded-2xl bg-white/5 border border-white/10 space-y-1.5">
            <span className="text-xs font-semibold uppercase tracking-wider text-emerald-400 flex items-center gap-1.5">
              <Tags className="h-3.5 w-3.5" /> AI Category Tags
            </span>
            {actionType === "tag" ? (
              <div className="flex items-center gap-2 py-2 text-xs text-emerald-400">
                <RefreshCw className="h-3.5 w-3.5 animate-spin shrink-0" />
                <span>Classifying document and assigning tags...</span>
              </div>
            ) : activeNode.ai_tags && activeNode.ai_tags.length > 0 ? (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {activeNode.ai_tags.map((tag) => (
                  <span
                    key={tag}
                    className="px-2 py-0.5 rounded-full text-[11px] bg-emerald-500/20 text-emerald-300 border border-emerald-500/30"
                  >
                    #{tag}
                  </span>
                ))}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground italic pt-1">
                No AI tags assigned yet. Click &quot;Auto-Generate Tags&quot; to categorize.
              </p>
            )}
          </div>

          {/* OCR Extracted Text */}
          {(isOcrSupported || activeNode.ocr_text || actionType === "ocr") && (
            <div className="p-3.5 rounded-2xl bg-white/5 border border-white/10 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-blue-400 flex items-center gap-1.5">
                  <ImageIcon className="h-3.5 w-3.5" /> OCR Extracted Text
                </span>
                {activeNode.ocr_text && (
                  <button
                    type="button"
                    onClick={() => handleCopy(activeNode.ocr_text)}
                    className="text-xs text-muted-foreground hover:text-white transition flex items-center gap-1"
                  >
                    {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                    Copy
                  </button>
                )}
              </div>
              {actionType === "ocr" ? (
                <div className="flex items-center gap-2 py-3 text-xs text-blue-400">
                  <RefreshCw className="h-3.5 w-3.5 animate-spin shrink-0" />
                  <span>Scanning image pixels and transcribing text...</span>
                </div>
              ) : activeNode.ocr_text ? (
                <p className="text-xs font-mono leading-relaxed text-zinc-300 max-h-40 overflow-y-auto whitespace-pre-wrap">
                  {activeNode.ocr_text}
                </p>
              ) : (
                <p className="text-xs text-muted-foreground italic">
                  No text extracted. Click &quot;Extract OCR Text&quot; to scan.
                </p>
              )}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
