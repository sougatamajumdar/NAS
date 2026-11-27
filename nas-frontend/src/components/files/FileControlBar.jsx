import {
  LayoutGrid,
  List,
  ArrowUpDown,
  Folder,
  Image as ImageIcon,
  Video,
  Music,
  FileText,
  Archive,
  Layers,
} from "lucide-react"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { useFileStore } from "@/store/fileStore"

export default function FileControlBar({ totalCount = 0 }) {
  const {
    viewMode,
    setViewMode,
    sortBy,
    setSortBy,
    sortOrder,
    setSortOrder,
    filterType,
    setFilterType,
  } = useFileStore()

  const filterTabs = [
    { id: "all", label: "All", icon: Layers },
    { id: "folder", label: "Folders", icon: Folder },
    { id: "image", label: "Images", icon: ImageIcon },
    { id: "video", label: "Videos", icon: Video },
    { id: "audio", label: "Audio", icon: Music },
    { id: "document", label: "Docs", icon: FileText },
    { id: "archive", label: "Archives", icon: Archive },
  ]

  const sortOptions = [
    { label: "Name (A → Z)", by: "name", order: "asc" },
    { label: "Name (Z → A)", by: "name", order: "desc" },
    { label: "Date (Newest first)", by: "date", order: "desc" },
    { label: "Date (Oldest first)", by: "date", order: "asc" },
    { label: "Size (Largest first)", by: "size", order: "desc" },
    { label: "Size (Smallest first)", by: "size", order: "asc" },
  ]

  const currentSortLabel =
    sortOptions.find((opt) => opt.by === sortBy && opt.order === sortOrder)?.label || "Sort"

  return (
    <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 py-2 border-b border-white/5 select-none">
      {/* FILTER PILLS */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-1">
        {filterTabs.map((tab) => {
          const Icon = tab.icon
          const isActive = filterType === tab.id
          return (
            <button
              key={tab.id}
              onClick={() => setFilterType(tab.id)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium transition shrink-0 ${
                isActive
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "bg-white/5 text-muted-foreground hover:text-white hover:bg-white/10"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{tab.label}</span>
            </button>
          )
        })}
      </div>

      {/* RIGHT CONTROLS: SORT + VIEW TOGGLE */}
      <div className="flex items-center gap-2 shrink-0 self-end md:self-auto">
        <span className="text-[11px] text-muted-foreground mr-1 hidden sm:inline">
          {totalCount} {totalCount === 1 ? "item" : "items"}
        </span>

        {/* SORT DROPDOWN */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl glass border border-white/10 text-xs text-zinc-300 hover:text-white hover:bg-white/10 transition"
              title="Change sort order"
            >
              <ArrowUpDown className="h-3.5 w-3.5 text-primary" />
              <span className="hidden sm:inline">{currentSortLabel}</span>
              <span className="sm:hidden">Sort</span>
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="glass bg-zinc-950/95 border-white/10 text-white min-w-44 p-1">
            {sortOptions.map((opt) => (
              <DropdownMenuItem
                key={`${opt.by}-${opt.order}`}
                onClick={() => {
                  setSortBy(opt.by)
                  setSortOrder(opt.order)
                }}
                className={`text-xs rounded-lg cursor-pointer ${
                  sortBy === opt.by && sortOrder === opt.order ? "bg-primary text-white font-medium" : "text-zinc-300"
                }`}
              >
                {opt.label}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>

        {/* VIEW MODE TOGGLE */}
        <div className="flex items-center p-0.5 rounded-xl glass border border-white/10 bg-white/5">
          <button
            onClick={() => setViewMode("grid")}
            className={`p-1.5 rounded-lg transition ${
              viewMode === "grid"
                ? "bg-primary text-primary-foreground shadow-sm"
                : "text-muted-foreground hover:text-white"
            }`}
            title="Grid View"
          >
            <LayoutGrid className="h-4 w-4" />
          </button>
          <button
            onClick={() => setViewMode("list")}
            className={`p-1.5 rounded-lg transition ${
              viewMode === "list"
                ? "bg-primary text-primary-foreground shadow-sm"
                : "text-muted-foreground hover:text-white"
            }`}
            title="List / Table View"
          >
            <List className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  )
}
