import { useRouteError, useNavigate } from "react-router-dom"
import { AlertOctagon, RotateCcw, Home, Copy, Check, Terminal } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { useState } from "react"
import { toast } from "sonner"
import { copyToClipboard } from "@/utils/clipboard"

export default function ErrorPage() {
  const error = useRouteError()
  const navigate = useNavigate()
  const [copied, setCopied] = useState(false)
  const [showDetails, setShowDetails] = useState(false)

  const errorMessage =
    error?.message ||
    error?.statusText ||
    (typeof error === "string" ? error : "An unexpected error occurred while rendering the interface.")

  const errorStack = error?.stack || JSON.stringify(error, null, 2)

  const handleCopy = async () => {
    const ok = await copyToClipboard(`${errorMessage}\n\n${errorStack}`)
    if (ok) {
      setCopied(true)
      toast.success("Error trace copied to clipboard")
      setTimeout(() => setCopied(false), 2000)
    } else {
      toast.error("Could not access clipboard")
    }
  }

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col items-center justify-center p-4 selection:bg-primary selection:text-primary-foreground">
      <Card className="glass border-white/10 rounded-3xl p-6 md:p-10 max-w-xl w-full bg-card/90 shadow-2xl space-y-6 text-center">
        {/* ICON */}
        <div className="relative mx-auto w-20 h-20 flex items-center justify-center">
          <div className="absolute inset-0 rounded-full bg-red-500/20 blur-xl animate-pulse" />
          <div className="h-16 w-16 rounded-2xl bg-red-500/10 border border-red-500/30 flex items-center justify-center text-red-400 relative">
            <AlertOctagon className="h-8 w-8" />
          </div>
        </div>

        {/* TITLE & DESCRIPTION */}
        <div className="space-y-2">
          <h2 className="text-2xl font-bold tracking-tight text-foreground">
            Workspace Anomaly Detected
          </h2>
          <p className="text-sm text-muted-foreground leading-relaxed">
            The application intercepted an unexpected exception. Your files and data remain secure on physical disks.
          </p>
        </div>

        {/* ERROR SUMMARY CHIP */}
        <div className="p-3.5 rounded-2xl bg-red-500/10 border border-red-500/20 text-xs text-red-300 font-mono text-left break-words">
          {errorMessage}
        </div>

        {/* ACTIONS */}
        <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
          <Button
            onClick={() => window.location.reload()}
            className="w-full sm:w-auto h-11 px-5 flex items-center gap-2"
          >
            <RotateCcw className="h-4 w-4" />
            Reload Workspace
          </Button>

          <Button
            variant="outline"
            onClick={() => navigate("/drive")}
            className="w-full sm:w-auto h-11 px-5 glass border-white/10 flex items-center gap-2"
          >
            <Home className="h-4 w-4" />
            Return to Drive
          </Button>
        </div>

        {/* DIAGNOSTIC DETAILS TOGGLE */}
        <div className="pt-2 border-t border-white/10">
          <button
            onClick={() => setShowDetails(!showDetails)}
            className="text-xs text-muted-foreground hover:text-foreground transition flex items-center gap-1.5 mx-auto"
          >
            <Terminal className="h-3.5 w-3.5" />
            {showDetails ? "Hide Diagnostic Trace" : "Show Diagnostic Trace"}
          </button>

          {showDetails && (
            <div className="mt-3 text-left space-y-2">
              <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                <span>Stack Trace</span>
                <button
                  onClick={handleCopy}
                  className="hover:text-foreground transition flex items-center gap-1"
                >
                  {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                  Copy
                </button>
              </div>
              <pre className="p-3 rounded-xl bg-black/60 border border-white/10 text-[11px] font-mono text-zinc-400 max-h-48 overflow-y-auto overflow-x-auto whitespace-pre-wrap leading-relaxed">
                {errorStack}
              </pre>
            </div>
          )}
        </div>
      </Card>
    </div>
  )
}
