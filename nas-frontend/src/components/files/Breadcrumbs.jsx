import { ChevronRight, Home } from "lucide-react"
import { useFileStore } from "@/store/fileStore"

export default function Breadcrumbs() {
  const { folderStack, fetchNodes } = useFileStore()

  const handleRoot = () => {
    useFileStore.setState({ folderStack: [] })
    fetchNodes(null, 1)
  }

  const handleClick = (index, folder) => {
    const newStack = folderStack.slice(0, index + 1)
    useFileStore.setState({ folderStack: newStack })
    fetchNodes(folder.id, 1)
  }

  const isRoot = folderStack.length === 0

  return (
    <div className="flex items-center flex-wrap gap-1.5 glass border border-white/10 rounded-2xl px-3.5 py-2.5 text-sm">
      <button
        type="button"
        onClick={handleRoot}
        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl transition text-xs font-medium ${
          isRoot
            ? "bg-primary/15 text-primary border border-primary/25"
            : "text-muted-foreground hover:text-foreground hover:bg-white/5"
        }`}
      >
        <Home className="h-3.5 w-3.5" />
        My Drive
      </button>

      {folderStack.map((folder, index) => {
        const isLast = index === folderStack.length - 1
        return (
          <div key={folder.id} className="flex items-center gap-1.5">
            <ChevronRight className="h-3.5 w-3.5 text-muted-foreground/60" />
            <button
              type="button"
              onClick={() => handleClick(index, folder)}
              className={`px-2.5 py-1 rounded-xl transition text-xs font-medium truncate max-w-[180px] ${
                isLast
                  ? "bg-primary/15 text-primary border border-primary/25"
                  : "text-muted-foreground hover:text-foreground hover:bg-white/5"
              }`}
              title={folder.name}
            >
              {folder.name}
            </button>
          </div>
        )
      })}
    </div>
  )
}
