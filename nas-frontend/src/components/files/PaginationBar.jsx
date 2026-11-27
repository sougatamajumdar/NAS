import { useFileStore } from "@/store/fileStore"
import Pagination from "@/components/common/Pagination"

export default function PaginationBar() {
  const {
    pagination,
    currentFolder,
    searchMode,
    searchQuery,
    fetchNodes,
    searchNodes,
  } = useFileStore()

  const { currentPage = 1, count = 0, pageSize = 24, totalPages: storeTotalPages } = pagination

  if (!count) {
    return null
  }

  const totalPages = storeTotalPages || Math.max(1, Math.ceil(count / pageSize))

  const handlePageChange = (page) => {
    if (searchMode) {
      searchNodes(searchQuery, page, pageSize)
    } else {
      fetchNodes(currentFolder, page, pageSize)
    }
  }

  const handlePageSizeChange = (newSize) => {
    if (searchMode) {
      searchNodes(searchQuery, 1, newSize)
    } else {
      fetchNodes(currentFolder, 1, newSize)
    }
  }

  return (
    <Pagination
      currentPage={currentPage}
      totalPages={totalPages}
      totalItems={count}
      pageSize={pageSize}
      onPageChange={handlePageChange}
      onPageSizeChange={handlePageSizeChange}
    />
  )
}
