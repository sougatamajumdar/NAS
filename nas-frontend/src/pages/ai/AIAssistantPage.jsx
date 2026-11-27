import { useState, useMemo, useEffect } from "react"
import { useNavigate } from "react-router-dom"
import {
  Sparkles,
  Search,
  MessageSquare,
  Copy,
  Check,
  Trash2,
  FileText,
  Send,
  Bot,
  User,
  ShieldAlert,
  FolderOpen,
  CheckCheck,
  ScanText,
  Tags,
  RefreshCw,
  File as FileIcon,
  Image as ImageIcon,
  X,
  Eye,
  Settings2,
  ChevronDown,
  ChevronUp,
  Loader2,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Card } from "@/components/ui/card"
import { useFileStore } from "@/store/fileStore"
import { useAuthStore } from "@/store/authStore"
import { formatBytes } from "@/utils/formatters"
import { copyToClipboard } from "@/utils/clipboard"
import { toast } from "sonner"

export default function AIAssistantPage() {
  const navigate = useNavigate()
  const authUser = useAuthStore((state) => state.user)
  const [activeTab, setActiveTab] = useState("chat") // 'chat' | 'tools' | 'search' | 'duplicates'
  const [copiedIndex, setCopiedIndex] = useState(null)
  const [copiedToolField, setCopiedToolField] = useState(null)
  const [cleaningAll, setCleaningAll] = useState(false)
  const [deletingDupId, setDeletingDupId] = useState(null)
  const [hasScanned, setHasScanned] = useState(false)

  // File Selection state for Chat & Doc Analyzer/OCR
  const [fileFilter, setFileFilter] = useState("")
  const [selectedChatIds, setSelectedChatIds] = useState([])
  const [selectedToolFileId, setSelectedToolFileId] = useState(null)
  const [toolActionLoading, setToolActionLoading] = useState(null) // 'summarize' | 'ocr' | 'tag' | null
  const [showChatFiles, setShowChatFiles] = useState(false)
  const [showToolFiles, setShowToolFiles] = useState(false)

  // AI Store hooks
  const aiChatMessages = useFileStore((state) => state.aiChatMessages)
  const aiChatStream = useFileStore((state) => state.aiChatStream)
  const clearAiChat = useFileStore((state) => state.clearAiChat)
  const aiLoading = useFileStore((state) => state.aiLoading)

  const aiSearchResults = useFileStore((state) => state.aiSearchResults)
  const aiSemanticSearch = useFileStore((state) => state.aiSemanticSearch)
  const openPreview = useFileStore((state) => state.openPreview)

  const aiDuplicates = useFileStore((state) => state.aiDuplicates)
  const aiScanDuplicates = useFileStore((state) => state.aiScanDuplicates)
  const deleteNode = useFileStore((state) => state.deleteNode)

  const aiSummarize = useFileStore((state) => state.aiSummarize)
  const aiOcr = useFileStore((state) => state.aiOcr)
  const aiAutoTag = useFileStore((state) => state.aiAutoTag)

  const aiStatus = useFileStore((state) => state.aiStatus)
  const fetchAiStatus = useFileStore((state) => state.fetchAiStatus)
  const aiAllFiles = useFileStore((state) => state.aiAllFiles)
  const storeNodes = useFileStore((state) => state.nodes)
  const fetchAllFilesForAI = useFileStore((state) => state.fetchAllFilesForAI)

  useEffect(() => {
    fetchAiStatus()
    fetchAllFilesForAI()
  }, [fetchAiStatus, fetchAllFilesForAI])

  // Merge store files cleanly so selector works even before/after navigation
  const allFiles = useMemo(() => {
    const map = new Map()
    for (const f of Array.isArray(aiAllFiles) ? aiAllFiles : []) {
      if (f.type === "FILE" || !f.type) map.set(f.id, f)
    }
    for (const n of Array.isArray(storeNodes) ? storeNodes : []) {
      if (n.type === "FILE") map.set(n.id, n)
    }
    return Array.from(map.values())
  }, [aiAllFiles, storeNodes])

  const filteredFiles = useMemo(() => {
    const q = fileFilter.trim().toLowerCase()
    if (!q) return allFiles
    return allFiles.filter((f) => (f.name || "").toLowerCase().includes(q))
  }, [allFiles, fileFilter])

  const selectedToolFile = useMemo(() => {
    if (!selectedToolFileId) return allFiles[0] || null
    return allFiles.find((f) => f.id === selectedToolFileId) || allFiles[0] || null
  }, [allFiles, selectedToolFileId])

  // AI Chat & Search inputs
  const [chatInput, setChatInput] = useState("")
  const [searchQuery, setSearchQuery] = useState("")

  const safeMessages = Array.isArray(aiChatMessages) ? aiChatMessages : []
  const safeSearchResults = Array.isArray(aiSearchResults) ? aiSearchResults : []
  const safeDuplicates = useMemo(() => (Array.isArray(aiDuplicates) ? aiDuplicates : []), [aiDuplicates])

  const totalReclaimableBytes = useMemo(() => {
    return safeDuplicates.reduce((sum, g) => sum + (g.wasted_bytes || g.reclaimable_bytes || 0), 0)
  }, [safeDuplicates])

  const toggleChatFileSelection = (id) => {
    setSelectedChatIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    )
  }

  const handleSendMessage = async (e) => {
    e.preventDefault()
    if (!chatInput.trim() || aiLoading) return
    const msg = chatInput
    setChatInput("")
    await aiChatStream(msg, selectedChatIds)
  }

  const handleSearch = async (e) => {
    e.preventDefault()
    if (!searchQuery.trim() || aiLoading) return
    await aiSemanticSearch(searchQuery.trim())
  }

  const handleScanDuplicates = async () => {
    setHasScanned(true)
    await aiScanDuplicates()
  }

  const handleDeleteDuplicate = async (nodeId) => {
    if (!confirm("Delete this redundant duplicate copy?")) return
    setDeletingDupId(nodeId)
    try {
      await deleteNode(nodeId)
      await aiScanDuplicates()
    } finally {
      setDeletingDupId(null)
    }
  }

  const handleCleanAllDuplicates = async () => {
    if (
      !confirm(
        `Are you sure you want to clean all redundant copies? Primary copies will be preserved, freeing ${formatBytes(
          totalReclaimableBytes
        )}.`
      )
    ) {
      return
    }

    setCleaningAll(true)
    try {
      let count = 0
      for (const group of safeDuplicates) {
        const redundantNodes = (group.nodes || group.files || []).slice(1)
        for (const node of redundantNodes) {
          await deleteNode(node.id)
          count++
        }
      }
      toast.success(`Cleaned ${count} duplicate copies!`)
      await aiScanDuplicates()
    } finally {
      setCleaningAll(false)
    }
  }

  const handleCopyMessage = async (content, idx) => {
    const ok = await copyToClipboard(content)
    if (ok) {
      setCopiedIndex(idx)
      toast.success("Message copied")
      setTimeout(() => setCopiedIndex(null), 2000)
    } else {
      toast.error("Copy failed")
    }
  }

  const handleCopyToolText = async (content, field) => {
    const ok = await copyToClipboard(content)
    if (ok) {
      setCopiedToolField(field)
      toast.success("Copied to clipboard")
      setTimeout(() => setCopiedToolField(null), 2000)
    } else {
      toast.error("Copy failed")
    }
  }

  const handleRunToolAction = async (action) => {
    if (!selectedToolFile) return
    setToolActionLoading(action)
    try {
      if (action === "summarize") {
        await aiSummarize(selectedToolFile.id)
      } else if (action === "ocr") {
        await aiOcr(selectedToolFile.id)
      } else if (action === "tag") {
        await aiAutoTag(selectedToolFile.id)
      }
    } finally {
      setToolActionLoading(null)
    }
  }

  const isOcrEligible = (file) =>
    Boolean(
      file &&
        (file.mime_type?.startsWith("image/") ||
          file.mime_type === "application/pdf" ||
          /\.(jpg|jpeg|png|webp|bmp|tiff|pdf)$/i.test(file.name || ""))
    )

  return (
    <div className="space-y-6">
      {/* HEADER */}
      <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4">
        <div>
          <div className="flex items-center gap-3 flex-wrap">
            <h1 className="text-3xl md:text-4xl font-bold tracking-tight flex items-center gap-3">
              <Sparkles className="h-8 w-8 text-purple-400" />
              AI Intelligence Suite
            </h1>
            {aiStatus && (
              <div className="flex items-center gap-2 flex-wrap">
                <span
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-medium border ${
                    aiStatus.ai_engine === "ollama" && aiStatus.ollama_connected
                      ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/30"
                      : aiStatus.ai_engine === "ollama"
                      ? "bg-amber-500/10 text-amber-300 border-amber-500/30"
                      : "bg-purple-500/10 text-purple-300 border-purple-500/30"
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      aiStatus.ai_engine === "ollama" && aiStatus.ollama_connected
                        ? "bg-emerald-400 animate-pulse"
                        : aiStatus.ai_engine === "ollama"
                        ? "bg-amber-400"
                        : "bg-purple-400"
                    }`}
                  />
                  {aiStatus.engine_label || aiStatus.active_engine || "Local Salience NLP"}
                </span>
                {(authUser?.is_staff || authUser?.is_superuser) && (
                  <button
                    type="button"
                    onClick={() => navigate("/admin?tab=settings")}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium border border-white/10 bg-white/5 hover:bg-white/10 text-muted-foreground hover:text-foreground transition"
                    title="Configure Ollama & AI Engine in Admin Settings"
                  >
                    <Settings2 className="h-3 w-3" />
                    Engine Setup
                  </button>
                )}
              </div>
            )}
          </div>
          <p className="text-muted-foreground mt-1 text-sm">
            RAG document Q&A, OCR scanning, summarization, semantic search, and duplicate reclamation
          </p>
        </div>

        {/* TABS */}
        <div className="flex items-center gap-1.5 p-1 rounded-2xl bg-white/5 border border-white/10 glass shrink-0 overflow-x-auto">
          <button
            type="button"
            onClick={() => setActiveTab("chat")}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-medium transition whitespace-nowrap ${
              activeTab === "chat"
                ? "bg-primary text-primary-foreground shadow-md"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <MessageSquare className="h-3.5 w-3.5" />
            Doc Q&A Chat
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("tools")}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-medium transition whitespace-nowrap ${
              activeTab === "tools"
                ? "bg-primary text-primary-foreground shadow-md"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <ScanText className="h-3.5 w-3.5" />
            Summarize & OCR
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("search")}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-medium transition whitespace-nowrap ${
              activeTab === "search"
                ? "bg-primary text-primary-foreground shadow-md"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Search className="h-3.5 w-3.5" />
            Semantic Search
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("duplicates")}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-medium transition whitespace-nowrap ${
              activeTab === "duplicates"
                ? "bg-primary text-primary-foreground shadow-md"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Copy className="h-3.5 w-3.5" />
            Space Optimizer
          </button>
        </div>
      </div>

      {/* TAB 1: DOC Q&A CHAT WITH FILE SELECTOR */}
      {activeTab === "chat" && (
        <div className="grid grid-cols-1 lg:grid-cols-[300px_1fr] gap-4">
          {/* SELECT CONTEXT FILES SIDEBAR */}
          <Card
            className={`glass border-white/10 rounded-3xl p-4 flex flex-col space-y-3 ${
              showChatFiles ? "max-h-[340px] lg:max-h-none lg:h-[640px]" : "lg:h-[640px]"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setShowChatFiles((v) => !v)}
                className="flex items-center gap-2 text-left min-w-0 flex-1 lg:cursor-default"
              >
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold">Select Context Files</h3>
                  <p className="text-[11px] text-muted-foreground">
                    {selectedChatIds.length === 0
                      ? "Auto-searching all files"
                      : `${selectedChatIds.length} file${selectedChatIds.length > 1 ? "s" : ""} pinned`}
                  </p>
                </div>
                <span className="lg:hidden text-muted-foreground shrink-0">
                  {showChatFiles ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                </span>
              </button>
              <div className="flex items-center gap-1 shrink-0">
                {selectedChatIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedChatIds([])}
                    className="text-[11px] px-2 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-muted-foreground hover:text-foreground transition"
                  >
                    Clear
                  </button>
                )}
                <button
                  type="button"
                  onClick={fetchAllFilesForAI}
                  className="p-1.5 rounded-lg hover:bg-white/10 text-muted-foreground hover:text-foreground transition"
                  title="Refresh files"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className={`${showChatFiles ? "flex" : "hidden lg:flex"} flex-col flex-1 min-h-0 space-y-3`}>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                value={fileFilter}
                onChange={(e) => setFileFilter(e.target.value)}
                placeholder="Filter files..."
                className="h-9 pl-8 glass bg-white/5 border-white/10 text-xs"
              />
            </div>

            <div className="flex-1 overflow-y-auto space-y-1.5 pr-1">
              {filteredFiles.length === 0 ? (
                <div className="py-10 text-center text-xs text-muted-foreground">
                  No files found in storage.
                </div>
              ) : (
                filteredFiles.map((file) => {
                  const isChecked = selectedChatIds.includes(file.id)
                  const isImg = file.mime_type?.startsWith("image/")
                  return (
                    <button
                      type="button"
                      key={file.id}
                      onClick={() => toggleChatFileSelection(file.id)}
                      className={`w-full flex items-center gap-2.5 p-2.5 rounded-xl border text-left transition ${
                        isChecked
                          ? "bg-primary/15 border-primary/40 text-foreground"
                          : "border-white/5 bg-white/3 hover:bg-white/5 text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      <div
                        className={`h-4 w-4 rounded border flex items-center justify-center shrink-0 ${
                          isChecked
                            ? "bg-primary border-primary text-primary-foreground"
                            : "border-white/25 bg-black/20"
                        }`}
                      >
                        {isChecked && <Check className="h-3 w-3 stroke-[3]" />}
                      </div>
                      {isImg ? (
                        <ImageIcon className="h-4 w-4 text-blue-400 shrink-0" />
                      ) : (
                        <FileText className="h-4 w-4 text-purple-400 shrink-0" />
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-medium truncate">{file.name}</p>
                        <p className="text-[10px] text-muted-foreground">{formatBytes(file.size)}</p>
                      </div>
                    </button>
                  )
                })
              )}
            </div>
            </div>
          </Card>

          {/* CHAT PANEL */}
          <Card className="glass border-white/10 rounded-3xl p-4 md:p-6 flex flex-col min-h-[440px] h-[calc(100dvh-260px)] lg:h-[640px]">
            <div className="flex items-center justify-between pb-3 border-b border-white/10 gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Bot className="h-5 w-5 text-purple-400 shrink-0" />
                <h3 className="font-semibold text-sm truncate">
                  {selectedChatIds.length > 0
                    ? `Chatting with ${selectedChatIds.length} selected document${selectedChatIds.length > 1 ? "s" : ""}`
                    : "Ask questions across your entire storage library"}
                </h3>
              </div>
              {safeMessages.length > 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={clearAiChat}
                  className="text-xs text-muted-foreground hover:text-foreground shrink-0"
                >
                  Clear History
                </Button>
              )}
            </div>

            {selectedChatIds.length > 0 && (
              <div className="flex flex-wrap gap-1.5 py-2 border-b border-white/5">
                {selectedChatIds.map((id) => {
                  const f = allFiles.find((item) => item.id === id)
                  if (!f) return null
                  return (
                    <span
                      key={id}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] bg-primary/15 text-primary border border-primary/25"
                    >
                      <span className="truncate max-w-[140px]">{f.name}</span>
                      <button
                        type="button"
                        onClick={() => toggleChatFileSelection(id)}
                        className="hover:text-red-400"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  )
                })}
              </div>
            )}

            {/* CHAT MESSAGES */}
            <div className="flex-1 overflow-y-auto py-4 space-y-4 pr-1">
              {safeMessages.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center p-6 space-y-4">
                  <div className="h-16 w-16 rounded-3xl bg-purple-500/10 border border-purple-500/20 flex items-center justify-center text-purple-400">
                    <Sparkles className="h-8 w-8" />
                  </div>
                  <div>
                    <h4 className="text-base font-semibold">What would you like to know?</h4>
                    <p className="text-xs text-muted-foreground max-w-md mx-auto mt-1 leading-relaxed">
                      Select specific files on the left to ground answers directly, or ask a question across all indexed documents, PDFs, Word docs, and OCR scans.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2 justify-center pt-2">
                    {[
                      "Summarize my recent invoices",
                      "What documents mention confidential terms?",
                      "What files contain project budgets?",
                    ].map((suggestion) => (
                      <button
                        type="button"
                        key={suggestion}
                        onClick={() => setChatInput(suggestion)}
                        className="text-xs px-3.5 py-1.5 rounded-full border border-white/10 bg-white/5 hover:bg-white/10 transition"
                      >
                        &quot;{suggestion}&quot;
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                safeMessages.map((msg, idx) => {
                  const isUser = msg.role === "user"
                  return (
                    <div
                      key={idx}
                      className={`flex gap-3 ${isUser ? "justify-end" : "justify-start"}`}
                    >
                      {!isUser && (
                        <div className="h-8 w-8 rounded-xl bg-purple-500/20 border border-purple-500/30 flex items-center justify-center shrink-0 text-purple-400 mt-1">
                          <Bot className="h-4 w-4" />
                        </div>
                      )}
                      <div
                        className={`group relative max-w-xl p-4 rounded-2xl text-xs sm:text-sm leading-relaxed ${
                          isUser
                            ? "bg-primary text-primary-foreground rounded-tr-sm"
                            : "glass border border-white/10 bg-white/5 rounded-tl-sm"
                        }`}
                      >
                        <p className="whitespace-pre-wrap">
                          {msg.content || (msg.streaming ? "Analyzing..." : "")}
                        </p>

                        {!isUser && !msg.streaming && (
                          <button
                            type="button"
                            onClick={() => handleCopyMessage(msg.content, idx)}
                            className="absolute top-2 right-2 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 p-1 rounded-md hover:bg-white/10 text-muted-foreground hover:text-foreground transition"
                            title="Copy response"
                          >
                            {copiedIndex === idx ? (
                              <Check className="h-3 w-3 text-emerald-400" />
                            ) : (
                              <Copy className="h-3 w-3" />
                            )}
                          </button>
                        )}

                        {msg.sources && msg.sources.length > 0 && (
                          <div className="mt-3 pt-2.5 border-t border-white/10 space-y-1">
                            <span className="text-[10px] uppercase font-semibold text-purple-400">
                              Referenced Sources:
                            </span>
                            <div className="flex flex-wrap gap-1.5 pt-1">
                              {msg.sources.map((src, sIdx) => (
                                <span
                                  key={sIdx}
                                  className="text-[11px] px-2 py-0.5 rounded-lg bg-purple-500/10 text-purple-300 border border-purple-500/20"
                                >
                                  {src}
                                </span>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                      {isUser && (
                        <div className="h-8 w-8 rounded-xl bg-primary/20 border border-primary/30 flex items-center justify-center shrink-0 text-primary mt-1">
                          <User className="h-4 w-4" />
                        </div>
                      )}
                    </div>
                  )
                })
              )}
              {aiLoading && !safeMessages.some((m) => m.streaming && m.content) && (
                <div className="flex gap-3 items-center text-xs text-muted-foreground pl-2">
                  <Sparkles className="h-4 w-4 text-purple-400 animate-spin" />
                  <span>AI is analyzing stored documents &amp; synthesizing response...</span>
                </div>
              )}
            </div>

            {/* CHAT INPUT */}
            <form onSubmit={handleSendMessage} className="flex gap-2 pt-3 border-t border-white/10">
              <Input
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Ask anything about your files..."
                className="glass bg-white/5 border-white/10 h-11"
                disabled={aiLoading}
              />
              <Button type="submit" disabled={!chatInput.trim() || aiLoading} className="h-11 px-4">
                <Send className="h-4 w-4" />
              </Button>
            </form>
          </Card>
        </div>
      )}

      {/* TAB 2: DOCUMENT ANALYZER, SUMMARIZER & OCR SCANNER */}
      {activeTab === "tools" && (
        <div className="grid grid-cols-1 lg:grid-cols-[320px_1fr] gap-4">
          {/* FILE PICKER */}
          <Card
            className={`glass border-white/10 rounded-3xl p-4 flex flex-col space-y-3 ${
              showToolFiles ? "max-h-[340px] lg:max-h-none lg:h-[640px]" : "lg:h-[640px]"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setShowToolFiles((v) => !v)}
                className="flex items-center gap-2 text-left min-w-0 flex-1 lg:cursor-default"
              >
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold">Select a File</h3>
                  <p className="text-[11px] text-muted-foreground">
                    {selectedToolFile ? `${selectedToolFile.name}` : `${allFiles.length} file${allFiles.length === 1 ? "" : "s"} available`}
                  </p>
                </div>
                <span className="lg:hidden text-muted-foreground shrink-0">
                  {showToolFiles ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                </span>
              </button>
              <button
                type="button"
                onClick={fetchAllFilesForAI}
                className="p-1.5 rounded-lg hover:bg-white/10 text-muted-foreground hover:text-foreground transition shrink-0"
                title="Refresh files"
              >
                <RefreshCw className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className={`${showToolFiles ? "flex" : "hidden lg:flex"} flex-col flex-1 min-h-0 space-y-3`}>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                value={fileFilter}
                onChange={(e) => setFileFilter(e.target.value)}
                placeholder="Search file to analyze..."
                className="h-9 pl-8 glass bg-white/5 border-white/10 text-xs"
              />
            </div>

            <div className="flex-1 overflow-y-auto space-y-1.5 pr-1">
              {filteredFiles.length === 0 ? (
                <div className="py-12 text-center text-xs text-muted-foreground">
                  No matching files found. Upload documents or images in My Drive first.
                </div>
              ) : (
                filteredFiles.map((file) => {
                  const isSelected = selectedToolFile?.id === file.id
                  const isImg =
                    file.mime_type?.startsWith("image/") ||
                    /\.(jpg|jpeg|png|webp|bmp|tiff)$/i.test(file.name || "")
                  return (
                    <button
                      type="button"
                      key={file.id}
                      onClick={() => {
                        setSelectedToolFileId(file.id)
                        setShowToolFiles(false)
                      }}
                      className={`w-full flex items-center gap-2.5 p-2.5 rounded-xl border text-left transition ${
                        isSelected
                          ? "bg-primary/15 border-primary/50 shadow-sm"
                          : "border-white/5 bg-white/3 hover:bg-white/5 text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {isImg ? (
                        <ImageIcon className="h-4 w-4 text-blue-400 shrink-0" />
                      ) : (
                        <FileIcon className="h-4 w-4 text-purple-400 shrink-0" />
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-medium truncate text-foreground">{file.name}</p>
                        <div className="flex items-center gap-1.5 mt-0.5 text-[10px] text-muted-foreground">
                          <span>{formatBytes(file.size)}</span>
                          {file.ai_summary && (
                            <span className="px-1.5 py-0.2 rounded bg-purple-500/20 text-purple-300">
                              Summary
                            </span>
                          )}
                          {file.ocr_text && (
                            <span className="px-1.5 py-0.2 rounded bg-blue-500/20 text-blue-300">
                              OCR
                            </span>
                          )}
                        </div>
                      </div>
                    </button>
                  )
                })
              )}
            </div>
            </div>
          </Card>

          {/* WORKSPACE */}
          <Card className="glass border-white/10 rounded-3xl p-5 md:p-6 min-h-[420px] lg:h-[640px] overflow-y-auto space-y-5">
            {!selectedToolFile ? (
              <div className="h-full flex flex-col items-center justify-center text-center space-y-3 text-muted-foreground">
                <ScanText className="h-10 w-10 text-purple-400/60" />
                <p className="text-sm font-medium text-foreground">No file selected</p>
                <p className="text-xs max-w-sm">
                  Select any document, PDF, or image from the list on the left to summarize, extract OCR text, or generate category tags.
                </p>
              </div>
            ) : (
              <>
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-white/10">
                  <div className="min-w-0">
                    <h3 className="text-lg font-bold truncate">{selectedToolFile.name}</h3>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {formatBytes(selectedToolFile.size)} • {selectedToolFile.mime_type || "Document"}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2 shrink-0">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => openPreview(selectedToolFile)}
                      className="glass border-white/10 text-xs"
                    >
                      <Eye className="h-3.5 w-3.5 mr-1.5" />
                      Preview
                    </Button>
                    <Button
                      size="sm"
                      onClick={() => handleRunToolAction("summarize")}
                      disabled={Boolean(toolActionLoading)}
                      className="text-xs"
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 mr-1.5 ${
                          toolActionLoading === "summarize" ? "animate-spin" : ""
                        }`}
                      />
                      {toolActionLoading === "summarize" ? "Summarizing..." : "Summarize"}
                    </Button>
                    {isOcrEligible(selectedToolFile) && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleRunToolAction("ocr")}
                        disabled={Boolean(toolActionLoading)}
                        className="glass border-blue-500/30 text-blue-400 hover:bg-blue-500/10 text-xs"
                      >
                        <ScanText
                          className={`h-3.5 w-3.5 mr-1.5 ${
                            toolActionLoading === "ocr" ? "animate-spin" : ""
                          }`}
                        />
                        {toolActionLoading === "ocr" ? "Scanning..." : "OCR Scan"}
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => handleRunToolAction("tag")}
                      disabled={Boolean(toolActionLoading)}
                      className="glass border-emerald-500/30 text-emerald-400 hover:bg-emerald-500/10 text-xs"
                    >
                      <Tags className="h-3.5 w-3.5 mr-1.5" />
                      Auto-Tag
                    </Button>
                  </div>
                </div>

                {/* SUMMARY OUTPUT */}
                <div className="p-4 rounded-2xl bg-white/5 border border-white/10 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold uppercase tracking-wider text-purple-400 flex items-center gap-1.5">
                      <FileText className="h-3.5 w-3.5" /> AI Document Summary
                    </span>
                    {selectedToolFile.ai_summary && (
                      <button
                        type="button"
                        onClick={() => handleCopyToolText(selectedToolFile.ai_summary, "summary")}
                        className="text-xs text-muted-foreground hover:text-foreground transition flex items-center gap-1"
                      >
                        {copiedToolField === "summary" ? (
                          <Check className="h-3.5 w-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        Copy
                      </button>
                    )}
                  </div>
                  {toolActionLoading === "summarize" ? (
                    <div className="flex items-center gap-2 py-4 text-xs text-purple-400">
                      <Sparkles className="h-4 w-4 animate-spin" />
                      <span>Extracting clean document text and synthesizing summary...</span>
                    </div>
                  ) : selectedToolFile.ai_summary ? (
                    <div className="text-xs sm:text-sm leading-relaxed whitespace-pre-wrap font-sans">
                      {selectedToolFile.ai_summary}
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground italic">
                      Click &quot;Summarize&quot; above to generate an executive overview and bulleted takeaways.
                    </p>
                  )}
                </div>

                {/* OCR OUTPUT */}
                {(isOcrEligible(selectedToolFile) || selectedToolFile.ocr_text) && (
                  <div className="p-4 rounded-2xl bg-white/5 border border-white/10 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold uppercase tracking-wider text-blue-400 flex items-center gap-1.5">
                        <ScanText className="h-3.5 w-3.5" /> OCR Extracted Text
                      </span>
                      {selectedToolFile.ocr_text && (
                        <button
                          type="button"
                          onClick={() => handleCopyToolText(selectedToolFile.ocr_text, "ocr")}
                          className="text-xs text-muted-foreground hover:text-foreground transition flex items-center gap-1"
                        >
                          {copiedToolField === "ocr" ? (
                            <Check className="h-3.5 w-3.5 text-emerald-400" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                          Copy
                        </button>
                      )}
                    </div>
                    {toolActionLoading === "ocr" ? (
                      <div className="flex items-center gap-2 py-4 text-xs text-blue-400">
                        <RefreshCw className="h-4 w-4 animate-spin" />
                        <span>Running OCR vision scan across document...</span>
                      </div>
                    ) : selectedToolFile.ocr_text ? (
                      <pre className="text-xs font-mono leading-relaxed max-h-60 overflow-y-auto whitespace-pre-wrap bg-black/20 p-3 rounded-xl border border-white/5">
                        {selectedToolFile.ocr_text}
                      </pre>
                    ) : (
                      <p className="text-xs text-muted-foreground italic">
                        Click &quot;OCR Scan&quot; above to extract embedded or visual text from this image/PDF.
                      </p>
                    )}
                  </div>
                )}

                {/* AI TAGS */}
                <div className="p-4 rounded-2xl bg-white/5 border border-white/10 space-y-2">
                  <span className="text-xs font-semibold uppercase tracking-wider text-emerald-400 flex items-center gap-1.5">
                    <Tags className="h-3.5 w-3.5" /> AI Classification Tags
                  </span>
                  {selectedToolFile.ai_tags && selectedToolFile.ai_tags.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {selectedToolFile.ai_tags.map((tag) => (
                        <span
                          key={tag}
                          className="px-2.5 py-0.5 rounded-full text-xs bg-emerald-500/20 text-emerald-300 border border-emerald-500/30"
                        >
                          #{tag}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground italic">
                      No AI tags assigned yet. Click &quot;Auto-Tag&quot; to classify.
                    </p>
                  )}
                </div>
              </>
            )}
          </Card>
        </div>
      )}

      {/* TAB 3: SEMANTIC SEARCH */}
      {activeTab === "search" && (
        <div className="space-y-6">
          <Card className="glass border-white/10 rounded-3xl p-6">
            <form onSubmit={handleSearch} className="flex gap-3">
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by concept (e.g. 'budget spreadsheet', 'photo of mountain at sunset')..."
                className="glass bg-white/5 border-white/10 h-12 text-sm"
              />
              <Button type="submit" disabled={!searchQuery.trim() || aiLoading} className="h-12 px-6">
                {aiLoading ? (
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                ) : (
                  <Search className="h-4 w-4 mr-2" />
                )}
                {aiLoading ? "Searching..." : "Semantic Search"}
              </Button>
            </form>
          </Card>

          {safeSearchResults.length > 0 && (
            <div className="space-y-3">
              <h3 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
                Matches ({safeSearchResults.length})
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {safeSearchResults.map((node) => (
                  <Card
                    key={node.id}
                    onClick={() => openPreview(node)}
                    className="glass border-white/10 p-4 rounded-2xl hover:border-primary/40 hover:bg-white/5 cursor-pointer transition space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <FileText className="h-4 w-4 text-purple-400 shrink-0" />
                        <h4 className="text-sm font-medium truncate">{node.name}</h4>
                      </div>
                      <span className="text-xs text-muted-foreground shrink-0">
                        {formatBytes(node.size)}
                      </span>
                    </div>

                    {node.match_reason && (
                      <p className="text-[11px] text-primary font-medium">
                        {node.match_reason}
                        {node.relevance_score ? ` • Relevance: ${node.relevance_score}` : ""}
                      </p>
                    )}

                    {node.ai_summary && (
                      <p className="text-xs text-muted-foreground line-clamp-2 leading-relaxed">
                        {node.ai_summary}
                      </p>
                    )}

                    {node.ai_tags && node.ai_tags.length > 0 && (
                      <div className="flex flex-wrap gap-1 pt-1">
                        {node.ai_tags.map((t) => (
                          <span
                            key={t}
                            className="px-2 py-0.5 rounded text-[10px] bg-purple-500/20 text-purple-300"
                          >
                            #{t}
                          </span>
                        ))}
                      </div>
                    )}
                  </Card>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: SPACE OPTIMIZER & DUPLICATE SCANNER */}
      {activeTab === "duplicates" && (
        <div className="space-y-6">
          <Card className="glass border-white/10 rounded-3xl p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <h3 className="text-lg font-semibold flex items-center gap-2">
                <ShieldAlert className="h-5 w-5 text-amber-400" />
                Storage Space Reclaim Scanner
              </h3>
              <p className="text-xs text-muted-foreground mt-1">
                Scans cryptographic SHA-256 hashes of all uploaded files to detect identical duplicate copies.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {safeDuplicates.length > 0 && (
                <Button
                  variant="outline"
                  disabled={cleaningAll || aiLoading}
                  onClick={handleCleanAllDuplicates}
                  className="glass border-emerald-500/30 text-emerald-400 hover:text-emerald-300 hover:bg-emerald-500/10"
                >
                  {cleaningAll ? (
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  ) : (
                    <CheckCheck className="h-4 w-4 mr-2" />
                  )}
                  {cleaningAll
                    ? "Cleaning Duplicates..."
                    : `Clean All Duplicates (${formatBytes(totalReclaimableBytes)})`}
                </Button>
              )}
              <Button onClick={handleScanDuplicates} disabled={aiLoading || cleaningAll}>
                {aiLoading ? (
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                ) : (
                  <Copy className="h-4 w-4 mr-2" />
                )}
                {aiLoading ? "Scanning Disks..." : "Scan For Duplicates"}
              </Button>
            </div>
          </Card>

          {safeDuplicates.length > 0 ? (
            <div className="space-y-4">
              <h3 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
                Duplicate Groups Detected ({safeDuplicates.length}) • Total Reclaimable:{" "}
                {formatBytes(totalReclaimableBytes)}
              </h3>
              {safeDuplicates.map((group, gIdx) => (
                <Card key={gIdx} className="glass border-white/10 rounded-2xl p-4 space-y-3">
                  <div className="flex items-center justify-between border-b border-white/10 pb-2">
                    <div className="flex items-center gap-2">
                      <FolderOpen className="h-4 w-4 text-amber-400" />
                      <span className="text-xs font-mono text-muted-foreground">
                        Hash: {group.hash?.slice(0, 16)}... ({group.file_count || (group.nodes || group.files || []).length} copies)
                      </span>
                    </div>
                    <span className="text-xs font-semibold text-emerald-400">
                      Potential Reclaim: {formatBytes(group.wasted_bytes || group.reclaimable_bytes || 0)}
                    </span>
                  </div>

                  <div className="space-y-2">
                    {(group.nodes || group.files || []).map((node, nIdx) => (
                      <div
                        key={node.id}
                        className="flex items-center justify-between p-2.5 rounded-xl bg-black/20 border border-white/5 text-xs"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="font-medium truncate">{node.name}</p>
                          <p className="text-[11px] text-muted-foreground mt-0.5">
                            Uploaded:{" "}
                            {node.created_at
                              ? new Date(node.created_at).toLocaleDateString()
                              : "Unknown"}{" "}
                            • Size: {formatBytes(node.size)}
                          </p>
                        </div>
                        {nIdx > 0 && (
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={deletingDupId === node.id || cleaningAll}
                            onClick={() => handleDeleteDuplicate(node.id)}
                            className="h-7 px-2 text-red-400 hover:text-red-300 hover:bg-red-500/10 text-xs shrink-0"
                          >
                            {deletingDupId === node.id ? (
                              <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" />
                            ) : (
                              <Trash2 className="h-3.5 w-3.5 mr-1" />
                            )}
                            {deletingDupId === node.id ? "Deleting..." : "Delete Duplicate"}
                          </Button>
                        )}
                        {nIdx === 0 && (
                          <span className="text-[10px] uppercase font-bold text-emerald-400 px-2 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/20">
                            Primary Copy
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                </Card>
              ))}
            </div>
          ) : (
            <div className="glass rounded-3xl p-12 text-center text-muted-foreground space-y-2 border border-white/10">
              <p className="text-sm font-medium text-foreground">
                {hasScanned ? "Drive Space Optimized!" : "No duplicate scans performed yet"}
              </p>
              <p className="text-xs">
                {hasScanned
                  ? "No redundant duplicate files were found across your storage."
                  : 'Click "Scan For Duplicates" above to inspect your drive space.'}
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
