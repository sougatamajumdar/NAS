import { useEffect } from "react"
import { Star } from "lucide-react"
import FileGrid from "@/components/files/FileGrid"
import FilePreviewModal from "@/components/files/FilePreviewModal"
import BatchActionBar from "@/components/files/BatchActionBar"
import Pagination from "@/components/common/Pagination"
import { useFileStore } from "@/store/fileStore"

export default function StarredPage() {
  const starredNodes = useFileStore((state) => state.starredNodes)
  const starredLoading = useFileStore((state) => state.starredLoading)
  const starredPagination = useFileStore((state) => state.starredPagination)
  const fetchStarredNodes = useFileStore((state) => state.fetchStarredNodes)

  useEffect(() => {
    fetchStarredNodes(1)
  }, [fetchStarredNodes])

  const pageSize = starredPagination?.pageSize || 50
  const totalPages =
    starredPagination?.totalPages ||
    Math.max(1, Math.ceil((starredPagination?.count || 0) / pageSize))

  return (
    <div className="space-y-6">
      {/* HEADER */}
      <div>
        <h1 className="text-3xl md:text-4xl font-bold tracking-tight flex items-center gap-3">
          <Star className="h-8 w-8 text-amber-400 fill-amber-400" />
          Starred
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Quick access to your most important files and folders
        </p>
      </div>

      {/* CONTENT */}
      {starredLoading ? (
        <div className="glass rounded-3xl p-12 text-center text-muted-foreground border border-white/10">
          Loading starred files...
        </div>
      ) : starredNodes.length === 0 ? (
        <div className="glass rounded-3xl p-16 text-center space-y-3 max-w-md mx-auto my-12 border border-white/10">
          <div className="h-16 w-16 mx-auto rounded-full bg-white/5 border border-white/10 flex items-center justify-center text-amber-400">
            <Star className="h-8 w-8" />
          </div>
          <h3 className="text-lg font-medium">No starred files yet</h3>
          <p className="text-sm text-muted-foreground">
            Click the star icon or choose &quot;Add Star&quot; in the menu of any file or folder to keep it handy here.
          </p>
        </div>
      ) : (
        <FileGrid nodes={starredNodes} showUploadActions={false} />
      )}

      {starredPagination?.count > 0 && (
        <Pagination
          currentPage={starredPagination.currentPage || 1}
          totalPages={totalPages}
          totalItems={starredPagination.count}
          pageSize={pageSize}
          onPageChange={(page) => fetchStarredNodes(page, pageSize)}
          onPageSizeChange={(newSize) => fetchStarredNodes(1, newSize)}
        />
      )}

      <BatchActionBar />
      <FilePreviewModal />
    </div>
  )
}
