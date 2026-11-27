/**
 * Cross-origin & HTTP-LAN safe clipboard helper.
 * Uses navigator.clipboard when in a secure context and falls back to
 * hidden textarea + document.execCommand("copy") on plain HTTP LAN IPs.
 */
export async function copyToClipboard(text) {
  const value = String(text ?? "")
  if (!value) return false

  if (typeof navigator !== "undefined" && navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(value)
      return true
    } catch {
      // fall through to legacy textarea copy
    }
  }

  try {
    const textarea = document.createElement("textarea")
    textarea.value = value
    textarea.setAttribute("readonly", "")
    textarea.style.position = "fixed"
    textarea.style.top = "-9999px"
    textarea.style.left = "-9999px"
    document.body.appendChild(textarea)
    textarea.select()
    textarea.setSelectionRange(0, value.length)
    const ok = document.execCommand("copy")
    textarea.remove()
    return Boolean(ok)
  } catch {
    return false
  }
}
