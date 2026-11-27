import { useEffect, useRef, useState } from "react"
import { Share2, Inbox, Send, Loader2 } from "lucide-react"

import FileGrid from "@/components/files/FileGrid"
import FilePreviewModal from "@/components/files/FilePreviewModal"
import Pagination from "@/components/common/Pagination"
import { useFileStore } from "@/store/fileStore"

export default function SharedPage() {
  const {
    sharedNodes,
    sharedByMeNodes,
    fetchSharedNodes,
    fetchSharedByMeNodes,
    fetchDiskStatus,
    sharedPagination,
    sharedByMePagination,
    unshareNode,
  } = useFileStore()

  const [activeTab, setActiveTab] = useState("shared-with-me")
  const [loading, setLoading] = useState(true)
  const initializedRef = useRef(false)

  useEffect(() => {
    if (initializedRef.current) return
    initializedRef.current = true
    Promise.all([fetchDiskStatus(), fetchSharedNodes(1)]).finally(() => setLoading(false))
  }, [fetchDiskStatus, fetchSharedNodes])

  const handleTabChange = async (tab) => {
    setActiveTab(tab)
    setLoading(true)
    try {
      if (tab === "shared-with-me") {
        await fetchSharedNodes(1)
      } else {
        await fetchSharedByMeNodes(1)
      }
    } finally {
      setLoading(false)
    }
  }

  const handlePageChange = async (page) => {
    setLoading(true)
    try {
      if (activeTab === "shared-with-me") {
        await fetchSharedNodes(page)
      } else {
        await fetchSharedByMeNodes(page)
      }
    } finally {
      setLoading(false)
    }
  }

  const nodes = activeTab === "shared-with-me" ? sharedNodes : sharedByMeNodes
  const pagination = activeTab === "shared-with-me" ? sharedPagination : sharedByMePagination
  const pageSize = pagination.pageSize || 50
  const totalPages = pagination.totalPages || Math.max(1, Math.ceil((pagination.count || 0) / pageSize))

  return (
    <div className="space-y-6">
      {/* HEADER */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-3xl md:text-4xl font-bold tracking-tight flex items-center gap-3">
            <Share2 className="h-8 w-8 text-primary" />
            Shared Files
          </h1>
          <p className="text-muted-foreground mt-1 text-sm">
            Collaborate on files shared with you and manage active outgoing shares
          </p>
        </div>

        {/* TABS */}
        <div className="flex items-center gap-1.5 p-1 rounded-2xl bg-white/5 border border-white/10 glass shrink-0">
          <button
            type="button"
            onClick={() => handleTabChange("shared-with-me")}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-medium transition ${
              activeTab === "shared-with-me"
                ? "bg-primary text-primary-foreground shadow-md"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Inbox className="h-3.5 w-3.5" />
            Shared With Me
          </button>

          <button
            type="button"
            onClick={() => handleTabChange("shared-by-me")}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-medium transition ${
              activeTab === "shared-by-me"
                ? "bg-primary text-primary-foreground shadow-md"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Send className="h-3.5 w-3.5" />
            Shared By Me
          </button>
        </div>
      </div>

      {/* FILES */}
      {loading ? (
        <div className="glass rounded-3xl p-12 flex flex-col items-center justify-center gap-3 text-muted-foreground border border-white/10">
          <Loader2 className="h-7 w-7 text-primary animate-spin" />
          <span className="text-sm">Loading shared files...</span>
        </div>
      ) : (
        <FileGrid
          nodes={nodes}
          onUnshare={activeTab === "shared-by-me" ? unshareNode : null}
          showUploadActions={false}
          emptyTitle={
            activeTab === "shared-with-me"
              ? "Nothing shared with you yet"
              : "You haven't shared any files yet"
          }
          emptyDescription={
            activeTab === "shared-with-me"
              ? "Files and folders that teammates share with your account will appear here."
              : "Right-click or open the share menu on any file in My Drive to share it with others."
          }
        />
      )}

      {/* PAGINATION */}
      {pagination.count > 0 && (
        <Pagination
          currentPage={pagination.currentPage || 1}
          totalPages={totalPages}
          totalItems={pagination.count}
          pageSize={pageSize}
          onPageChange={handlePageChange}
        />
      )}

      <FilePreviewModal />
    </div>
  )
}
