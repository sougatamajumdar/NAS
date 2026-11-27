export const formatBytes = (bytes = 0) => {

  if (bytes === 0) {
    return "0 Bytes"
  }

  const k = 1024

  const sizes = [
    "Bytes",
    "KB",
    "MB",
    "GB",
    "TB"
  ]

  const i = Math.floor(
    Math.log(bytes) / Math.log(k)
  )

  return parseFloat(
    (bytes / Math.pow(k, i)).toFixed(2)
  ) + " " + sizes[i]
}

export const formatDate = (value) => {
  if (!value) return "-"
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return String(value)
  return d.toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  })
}