import { useState } from "react"
import {
  Cpu,
  Download,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  Sliders,
  Server,
  Save,
  Sparkles,
  Terminal,
  Zap,
  Eye,
} from "lucide-react"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { formatBytes } from "@/utils/formatters"

const DEFAULT_FORM = {
  system_name: "CloudNAS",
  ai_engine: "ollama",
  ollama_base_url: "http://127.0.0.1:11434",
  ollama_model: "llama3.2:1b",
  ollama_vision_model: "moondream",
  ollama_timeout: 60,
  ai_auto_fallback: true,
  default_quota_gb: 50,
  max_upload_size_mb: 2048,
  trash_retention_days: 30,
  allow_public_shares: true,
}

const GUIDE_COMMANDS = {
  linux: {
    label: "Linux Server",
    install: "curl -fsSL https://ollama.com/install.sh | sh",
    start: "systemctl start ollama && ollama pull llama3.2:1b",
    note: "To connect from Docker/LAN, set OLLAMA_HOST=0.0.0.0 in systemd override.",
  },
  windows: {
    label: "Windows Server",
    install: "winget install Ollama.Ollama",
    start: "ollama serve  # then in a second terminal: ollama pull llama3.2:1b",
    note: "Runs natively as a Windows tray service listening on http://127.0.0.1:11434.",
  },
  macos: {
    label: "macOS",
    install: "brew install ollama",
    start: "ollama serve & ollama pull llama3.2:1b",
    note: "Uses Apple Silicon Metal acceleration automatically.",
  },
  docker: {
    label: "Docker Compose",
    install: "docker run -d -p 11434:11434 -v ollama:/root/.ollama --name ollama ollama/ollama",
    start: "docker exec -it ollama ollama pull llama3.2:1b",
    note: "Point Ollama Server URL to http://host.docker.internal:11434 or http://ollama:11434.",
  },
}

export default function AdminSettingsPanel({
  systemSettings,
  hostPlatform,
  recommendedModels = [],
  ollamaStatus,
  settingsSaving,
  ollamaLoading,
  pullingModel,
  testingOllama,
  onSaveSettings,
  onCheckOllama,
  onPullModel,
  onTestOllama,
}) {
  const [draft, setDraft] = useState(null)
  const [setupOsTab, setSetupOsTab] = useState("linux")
  const [customPullName, setCustomPullName] = useState("")

  const form = {
    ...DEFAULT_FORM,
    ...(systemSettings || {}),
    ...(draft || {}),
  }

  const updateField = (key, value) => {
    setDraft((prev) => ({ ...(prev || {}), [key]: value }))
  }

  const installedNames = ollamaStatus?.model_names || []

  const isModelInstalled = (modelName) =>
    installedNames.some((n) => n === modelName || n.startsWith(`${modelName}:`))

  const handleSave = async (e) => {
    e.preventDefault()
    const res = await onSaveSettings?.(form)
    if (res?.success) {
      setDraft(null)
    }
  }

  const handlePullAndSelect = async (model) => {
    const res = await onPullModel?.(model.name, form.ollama_base_url)
    if (res?.success) {
      if (model.kind === "vision") {
        updateField("ollama_vision_model", model.name)
      } else {
        updateField("ollama_model", model.name)
      }
    }
  }

  return (
    <form onSubmit={handleSave} className="space-y-6">
      {/* SECTION 1: AI ENGINE SELECTION */}
      <Card className="glass border-white/10 rounded-3xl p-6 space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="h-12 w-12 rounded-2xl bg-purple-500/15 border border-purple-500/25 flex items-center justify-center">
              <Sparkles className="h-6 w-6 text-purple-300" />
            </div>
            <div>
              <h2 className="text-xl font-bold">AI Engine Configuration (100% Local)</h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                Zero cloud API keys or rate limits — powered by your own Ollama instance or built-in Salience NLP
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border ${
                ollamaStatus?.connected
                  ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/30"
                  : "bg-amber-500/10 text-amber-300 border-amber-500/30"
              }`}
            >
              {ollamaStatus?.connected ? (
                <CheckCircle2 className="h-3.5 w-3.5" />
              ) : (
                <AlertTriangle className="h-3.5 w-3.5" />
              )}
              {ollamaStatus?.connected
                ? `Ollama Online (${installedNames.length} models)`
                : "Ollama Not Detected"}
            </span>
          </div>
        </div>

        {/* Engine Mode Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <button
            type="button"
            onClick={() => updateField("ai_engine", "ollama")}
            className={`text-left p-4 rounded-2xl border transition ${
              form.ai_engine === "ollama"
                ? "border-primary bg-primary/10 shadow-sm"
                : "border-white/10 bg-white/[0.02] hover:bg-white/[0.04]"
            }`}
          >
            <div className="flex items-center justify-between mb-1.5">
              <span className="font-semibold flex items-center gap-2">
                <Cpu className="h-4 w-4 text-primary" />
                Ollama Local LLM
              </span>
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-primary/20 text-primary font-semibold">
                Recommended
              </span>
            </div>
            <p className="text-xs text-muted-foreground">
              Run small local models (`llama3.2:1b`, `qwen2.5:1.5b`, `moondream`) on your Linux, Windows, or macOS NAS host with unlimited privacy.
            </p>
          </button>

          <button
            type="button"
            onClick={() => updateField("ai_engine", "local_nlp")}
            className={`text-left p-4 rounded-2xl border transition ${
              form.ai_engine === "local_nlp"
                ? "border-primary bg-primary/10 shadow-sm"
                : "border-white/10 bg-white/[0.02] hover:bg-white/[0.04]"
            }`}
          >
            <div className="flex items-center justify-between mb-1.5">
              <span className="font-semibold flex items-center gap-2">
                <Zap className="h-4 w-4 text-purple-300" />
                Built-in Salience NLP
              </span>
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-white/10 text-muted-foreground font-medium">
                Zero RAM Overhead
              </span>
            </div>
            <p className="text-xs text-muted-foreground">
              Pure-Python TF-IDF and extractive salience summarization. Works instantaneously without any external daemon.
            </p>
          </button>
        </div>

        {/* Ollama Endpoint & Model Controls */}
        <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-5 space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-[1fr_auto_auto] gap-3 items-end">
            <div>
              <label className="text-xs font-medium text-muted-foreground block mb-1.5">
                Ollama Server URL
              </label>
              <input
                type="text"
                value={form.ollama_base_url}
                onChange={(e) => updateField("ollama_base_url", e.target.value)}
                placeholder="http://127.0.0.1:11434"
                className="w-full h-11 rounded-xl bg-white/5 border border-white/10 px-3.5 text-sm font-mono outline-none focus:border-primary/40"
              />
            </div>

            <Button
              type="button"
              variant="outline"
              disabled={ollamaLoading}
              onClick={() => onCheckOllama?.(form.ollama_base_url)}
              className="h-11 rounded-xl"
            >
              <RefreshCw className={`h-4 w-4 mr-2 ${ollamaLoading ? "animate-spin" : ""}`} />
              Refresh Models
            </Button>

            <Button
              type="button"
              disabled={testingOllama}
              onClick={() => onTestOllama?.(form.ollama_base_url, form.ollama_model)}
              className="h-11 rounded-xl"
            >
              <CheckCircle2 className="h-4 w-4 mr-2" />
              {testingOllama ? "Testing..." : "Test Connection"}
            </Button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="text-xs font-medium text-muted-foreground block mb-1.5">
                Chat & Summarization Model
              </label>
              {installedNames.length > 0 ? (
                <select
                  value={form.ollama_model}
                  onChange={(e) => updateField("ollama_model", e.target.value)}
                  className="w-full h-11 rounded-xl bg-background border border-white/15 px-3 text-sm outline-none focus:border-primary/40 mb-2"
                >
                  {!installedNames.includes(form.ollama_model) && (
                    <option value={form.ollama_model}>{form.ollama_model} (not pulled)</option>
                  )}
                  {ollamaStatus.models.map((m) => (
                    <option key={m.name} value={m.name}>
                      {m.name} {m.size ? `(${formatBytes(m.size)})` : ""}
                    </option>
                  ))}
                </select>
              ) : null}
              <input
                type="text"
                value={form.ollama_model}
                onChange={(e) => updateField("ollama_model", e.target.value)}
                placeholder="e.g. llama3.2:1b"
                className="w-full h-10 rounded-xl bg-white/5 border border-white/10 px-3 text-xs font-mono outline-none focus:border-primary/40"
              />
            </div>

            <div>
              <label className="text-xs font-medium text-muted-foreground flex items-center gap-1.5 mb-1.5">
                <Eye className="h-3.5 w-3.5 text-primary" />
                Vision OCR Model (Images & Scanned PDFs)
              </label>
              <input
                type="text"
                value={form.ollama_vision_model || ""}
                onChange={(e) => updateField("ollama_vision_model", e.target.value)}
                placeholder="e.g. moondream (or blank for Tesseract)"
                className="w-full h-11 rounded-xl bg-white/5 border border-white/10 px-3 text-sm font-mono outline-none focus:border-primary/40"
              />
              <p className="text-[11px] text-muted-foreground mt-1">
                Used automatically alongside Tesseract for cross-platform OCR.
              </p>
            </div>

            <div>
              <label className="text-xs font-medium text-muted-foreground block mb-1.5">
                Inference Timeout (Seconds)
              </label>
              <input
                type="number"
                min="5"
                max="600"
                value={form.ollama_timeout}
                onChange={(e) => updateField("ollama_timeout", Number(e.target.value))}
                className="w-full h-11 rounded-xl bg-white/5 border border-white/10 px-3 text-sm outline-none focus:border-primary/40"
              />
              <label className="flex items-center gap-2 text-xs text-muted-foreground mt-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(form.ai_auto_fallback)}
                  onChange={(e) => updateField("ai_auto_fallback", e.target.checked)}
                />
                Auto-fallback to Salience NLP if Ollama offline
              </label>
            </div>
          </div>

          {ollamaStatus?.error && (
            <div className="rounded-xl border border-amber-500/25 bg-amber-500/10 px-4 py-3 text-xs text-amber-200 flex items-center justify-between gap-3">
              <span>Ollama check: {ollamaStatus.error}</span>
            </div>
          )}
        </div>

        {/* Recommended Lightweight Models Catalog */}
        <div className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold">Small Local Models Catalog (1-Click Setup)</h3>
              <p className="text-xs text-muted-foreground">
                Optimized small models for self-hosted NAS hardware — pull directly into Ollama
              </p>
            </div>

            <div className="flex items-center gap-2">
              <input
                type="text"
                value={customPullName}
                onChange={(e) => setCustomPullName(e.target.value)}
                placeholder="Custom model e.g. mistral:7b"
                className="h-9 px-3 rounded-xl bg-white/5 border border-white/10 text-xs font-mono outline-none focus:border-primary/40"
              />
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={!customPullName.trim() || Boolean(pullingModel)}
                onClick={() => onPullModel?.(customPullName.trim(), form.ollama_base_url)}
                className="h-9 rounded-xl text-xs"
              >
                <Download className="h-3.5 w-3.5 mr-1.5" />
                {pullingModel === customPullName.trim() ? "Pulling..." : "Pull Custom"}
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
            {recommendedModels.map((model) => {
              const installed = isModelInstalled(model.name)
              const isActive =
                model.kind === "vision"
                  ? form.ollama_vision_model === model.name
                  : form.ollama_model === model.name
              const isPullingThis = pullingModel === model.name

              return (
                <div
                  key={model.name}
                  className={`rounded-2xl border p-4 flex flex-col justify-between gap-3 transition ${
                    isActive
                      ? "border-primary/50 bg-primary/10"
                      : "border-white/10 bg-white/[0.02]"
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-semibold text-sm">{model.label}</p>
                        <p className="text-[11px] font-mono text-muted-foreground">{model.name}</p>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-medium ${
                          model.kind === "vision"
                            ? "bg-cyan-500/15 text-cyan-300"
                            : "bg-purple-500/15 text-purple-300"
                        }`}
                      >
                        {model.kind === "vision" ? "Vision OCR" : "Chat/RAG"}
                      </span>
                    </div>

                    <p className="text-xs text-muted-foreground mt-2 leading-relaxed">
                      {model.description}
                    </p>
                  </div>

                  <div className="space-y-2.5 pt-2 border-t border-white/5">
                    <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                      <span>{model.size_hint}</span>
                      <span>{model.ram_hint}</span>
                    </div>

                    <div className="flex gap-2">
                      {!installed ? (
                        <button
                          type="button"
                          disabled={Boolean(pullingModel)}
                          onClick={() => handlePullAndSelect(model)}
                          className="flex-1 h-8 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-medium flex items-center justify-center gap-1.5 disabled:opacity-50 transition"
                        >
                          <Download size={12} />
                          {isPullingThis ? "Pulling..." : "Pull Model"}
                        </button>
                      ) : (
                        <span className="px-2.5 h-8 rounded-xl bg-emerald-500/15 text-emerald-300 text-[11px] font-medium flex items-center gap-1">
                          <CheckCircle2 size={12} />
                          Installed
                        </span>
                      )}

                      <button
                        type="button"
                        onClick={() =>
                          updateField(
                            model.kind === "vision" ? "ollama_vision_model" : "ollama_model",
                            model.name
                          )
                        }
                        className={`flex-1 h-8 rounded-xl text-xs font-medium transition ${
                          isActive
                            ? "bg-primary text-primary-foreground"
                            : "bg-white/5 hover:bg-white/10 border border-white/10"
                        }`}
                      >
                        {isActive ? "Selected" : "Select"}
                      </button>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        </div>

        {/* Cross-Platform Setup Guide */}
        <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold">
              <Terminal className="h-4 w-4 text-primary" />
              Cross-Platform Host Setup Guide
            </div>
            <div className="flex gap-1 bg-white/5 p-1 rounded-xl">
              {Object.entries(GUIDE_COMMANDS).map(([key, item]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setSetupOsTab(key)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition ${
                    setupOsTab === key
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs font-mono">
            <div className="rounded-xl bg-black/30 border border-white/10 p-3">
              <span className="text-[10px] uppercase text-muted-foreground block mb-1">1. Install</span>
              <code className="break-all text-emerald-300">{GUIDE_COMMANDS[setupOsTab].install}</code>
            </div>
            <div className="rounded-xl bg-black/30 border border-white/10 p-3">
              <span className="text-[10px] uppercase text-muted-foreground block mb-1">2. Start & Pull Model</span>
              <code className="break-all text-cyan-300">{GUIDE_COMMANDS[setupOsTab].start}</code>
            </div>
          </div>
          <p className="text-[11px] text-muted-foreground">{GUIDE_COMMANDS[setupOsTab].note}</p>
        </div>
      </Card>

      {/* SECTION 2: GENERAL SYSTEM & STORAGE POLICIES */}
      <Card className="glass border-white/10 rounded-3xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="h-11 w-11 rounded-2xl bg-primary/10 border border-primary/20 flex items-center justify-center">
              <Sliders className="h-5 w-5 text-primary" />
            </div>
            <div>
              <h2 className="text-xl font-bold">NAS Platform & Storage Policies</h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                Server defaults applied across uploads, sharing, and user provisioning
              </p>
            </div>
          </div>

          {hostPlatform && (
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white/5 border border-white/10 text-xs text-muted-foreground">
              <Server className="h-3.5 w-3.5 text-primary" />
              <span>
                {hostPlatform.os} ({hostPlatform.machine || "host"}) • Python {hostPlatform.python_version}
              </span>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label className="text-xs font-medium text-muted-foreground block mb-1.5">
              NAS Instance Name
            </label>
            <input
              type="text"
              value={form.system_name}
              onChange={(e) => updateField("system_name", e.target.value)}
              className="w-full h-11 rounded-xl bg-white/5 border border-white/10 px-3 text-sm outline-none focus:border-primary/40"
            />
          </div>

          <div>
            <label className="text-xs font-medium text-muted-foreground block mb-1.5">
              Default User Quota (GB)
            </label>
            <input
              type="number"
              min="1"
              max="100000"
              value={form.default_quota_gb}
              onChange={(e) => updateField("default_quota_gb", Number(e.target.value))}
              className="w-full h-11 rounded-xl bg-white/5 border border-white/10 px-3 text-sm outline-none focus:border-primary/40"
            />
          </div>

          <div>
            <label className="text-xs font-medium text-muted-foreground block mb-1.5">
              Max Upload Size (MB)
            </label>
            <input
              type="number"
              min="10"
              max="102400"
              value={form.max_upload_size_mb}
              onChange={(e) => updateField("max_upload_size_mb", Number(e.target.value))}
              className="w-full h-11 rounded-xl bg-white/5 border border-white/10 px-3 text-sm outline-none focus:border-primary/40"
            />
          </div>

          <div>
            <label className="text-xs font-medium text-muted-foreground block mb-1.5">
              Trash Retention (Days)
            </label>
            <input
              type="number"
              min="1"
              max="3650"
              value={form.trash_retention_days}
              onChange={(e) => updateField("trash_retention_days", Number(e.target.value))}
              className="w-full h-11 rounded-xl bg-white/5 border border-white/10 px-3 text-sm outline-none focus:border-primary/40"
            />
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-3 border-t border-white/10">
          <label className="flex items-center gap-2.5 text-sm text-muted-foreground cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(form.allow_public_shares)}
              onChange={(e) => updateField("allow_public_shares", e.target.checked)}
            />
            Allow users to generate external Public Share Links
          </label>

          <Button type="submit" disabled={settingsSaving} className="h-11 px-6 rounded-2xl">
            <Save className="h-4 w-4 mr-2" />
            {settingsSaving ? "Saving Settings..." : "Save System & AI Settings"}
          </Button>
        </div>
      </Card>
    </form>
  )
}
