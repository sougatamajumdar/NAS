import { useState, useMemo } from "react"
import {
  Trash2,
  Shield,
  User as UserIcon,
  Search,
  HardDrive,
  Check,
  X,
  UserCheck,
  UserX,
  Loader2,
  Database,
} from "lucide-react"
import { Card } from "@/components/ui/card"
import Pagination from "../common/Pagination.jsx"
import { formatBytes } from "@/utils/formatters"

export default function UsersTable({
  users,
  count,
  pageSize = 50,
  totalPages,
  currentPage,
  onPageChange,
  onDelete,
  onToggleAdmin,
  onToggleActive,
  userQuotas = {},
  onUpdateQuota,
  onInspectDatabase,
  currentUserId,
}) {
  const [search, setSearch] = useState("")
  const [editingQuotaUserId, setEditingQuotaUserId] = useState(null)
  const [quotaGbInput, setQuotaGbInput] = useState("50")
  const [busyUserId, setBusyUserId] = useState(null)
  const [busyAction, setBusyAction] = useState(null) // 'admin' | 'active' | 'delete' | 'quota'

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return users
    return users.filter(
      (u) =>
        u.username?.toLowerCase().includes(q) ||
        u.email?.toLowerCase().includes(q)
    )
  }, [users, search])

  const openQuotaEditor = (user) => {
    const quota = userQuotas[user.id]
    const currentGb = quota?.max_bytes
      ? Math.max(1, Math.round(quota.max_bytes / (1024 * 1024 * 1024)))
      : 50
    setQuotaGbInput(String(currentGb))
    setEditingQuotaUserId(user.id)
  }

  const saveQuota = async (userId) => {
    const gb = Number(quotaGbInput)
    if (!Number.isFinite(gb) || gb < 1) return
    setBusyUserId(userId)
    setBusyAction("quota")
    try {
      const bytes = Math.round(gb * 1024 * 1024 * 1024)
      await onUpdateQuota?.(userId, bytes)
      setEditingQuotaUserId(null)
    } finally {
      setBusyUserId(null)
      setBusyAction(null)
    }
  }

  const runUserAction = async (userId, action, fn) => {
    setBusyUserId(userId)
    setBusyAction(action)
    try {
      await fn?.()
    } finally {
      setBusyUserId(null)
      setBusyAction(null)
    }
  }

  return (
    <Card className="glass border-white/10 p-6 rounded-3xl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
        <div>
          <h2 className="text-xl font-semibold">User Accounts & Quotas</h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            {count ?? users.length} registered accounts
          </p>
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Filter username or email..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full h-9 pl-9 pr-3 rounded-xl bg-white/5 border border-white/10 text-xs outline-none focus:border-primary/40"
          />
        </div>
      </div>

      {/* MOBILE CARD LIST */}
      <div className="md:hidden space-y-3">
        {filteredUsers.length === 0 ? (
          <div className="py-10 text-center text-sm text-muted-foreground">
            No matching users found
          </div>
        ) : (
          filteredUsers.map((user) => {
            const quota = userQuotas[user.id]
            const isSelf = currentUserId && currentUserId === user.id
            const isEditingQuota = editingQuotaUserId === user.id

            return (
              <div
                key={user.id}
                className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-medium flex items-center gap-2">
                      <span className="truncate">{user.username}</span>
                      {isSelf && (
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-primary/15 text-primary border border-primary/20 shrink-0">
                          You
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground truncate">{user.email}</p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {user.is_staff ? (
                      <span className="inline-flex items-center gap-1 text-amber-400 text-[11px] font-medium bg-amber-500/10 border border-amber-500/20 px-2 py-0.5 rounded-full">
                        <Shield size={11} />
                        Admin
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-muted-foreground text-[11px] bg-white/5 border border-white/10 px-2 py-0.5 rounded-full">
                        <UserIcon size={11} />
                        User
                      </span>
                    )}
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${
                        user.is_active
                          ? "bg-emerald-500/15 text-emerald-400"
                          : "bg-red-500/15 text-red-400"
                      }`}
                    >
                      {user.is_active ? "Active" : "Disabled"}
                    </span>
                  </div>
                </div>

                <div>
                  {isEditingQuota ? (
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        min="1"
                        max="100000"
                        value={quotaGbInput}
                        onChange={(e) => setQuotaGbInput(e.target.value)}
                        className="w-24 h-8 px-2 rounded-lg bg-white/10 border border-white/20 text-xs outline-none"
                      />
                      <span className="text-xs text-muted-foreground">GB</span>
                      <button
                        type="button"
                        onClick={() => saveQuota(user.id)}
                        className="h-7 w-7 rounded-lg bg-emerald-500/20 text-emerald-300 flex items-center justify-center hover:bg-emerald-500/30"
                      >
                        <Check size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingQuotaUserId(null)}
                        className="h-7 w-7 rounded-lg bg-white/10 text-muted-foreground flex items-center justify-center hover:bg-white/20"
                      >
                        <X size={13} />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => openQuotaEditor(user)}
                      className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground bg-white/5 hover:bg-white/10 border border-white/10 px-2.5 py-1.5 rounded-lg transition"
                    >
                      <HardDrive size={12} className="text-primary" />
                      {quota ? (
                        <span>
                          {formatBytes(quota.used_bytes)} / {formatBytes(quota.max_bytes)}
                        </span>
                      ) : (
                        <span>Edit Quota</span>
                      )}
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-white/5">
                  {onInspectDatabase && (
                    <button
                      type="button"
                      onClick={() => onInspectDatabase(user)}
                      className="px-3 py-1.5 rounded-xl text-xs bg-primary/15 text-primary border border-primary/25 hover:bg-primary/25 transition inline-flex items-center justify-center gap-1.5"
                    >
                      <Database size={12} />
                      View Data
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={isSelf || busyUserId === user.id}
                    onClick={() => runUserAction(user.id, "admin", () => onToggleAdmin?.(user))}
                    className="flex-1 min-w-[110px] px-3 py-1.5 rounded-xl text-xs bg-white/5 border border-white/10 hover:bg-white/10 disabled:opacity-40 disabled:cursor-not-allowed transition inline-flex items-center justify-center gap-1.5"
                  >
                    {busyUserId === user.id && busyAction === "admin" && (
                      <Loader2 size={12} className="animate-spin" />
                    )}
                    {user.is_staff ? "Revoke Admin" : "Make Admin"}
                  </button>

                  {onToggleActive && (
                    <button
                      type="button"
                      disabled={isSelf || busyUserId === user.id}
                      title={user.is_active ? "Disable user" : "Activate user"}
                      onClick={() => runUserAction(user.id, "active", () => onToggleActive(user))}
                      className="h-8 w-8 rounded-xl bg-white/5 border border-white/10 hover:bg-white/10 disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center transition"
                    >
                      {busyUserId === user.id && busyAction === "active" ? (
                        <Loader2 size={14} className="animate-spin" />
                      ) : user.is_active ? (
                        <UserX size={14} className="text-amber-300" />
                      ) : (
                        <UserCheck size={14} className="text-emerald-400" />
                      )}
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={isSelf || busyUserId === user.id}
                    title={isSelf ? "Cannot delete active admin" : "Delete user"}
                    onClick={() => {
                      if (!window.confirm(`Delete user "${user.username}" and all their NAS files?`))
                        return
                      runUserAction(user.id, "delete", () => onDelete?.(user.id))
                    }}
                    className="h-8 w-8 rounded-xl bg-red-500/15 text-red-400 hover:bg-red-500/25 disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center transition"
                  >
                    {busyUserId === user.id && busyAction === "delete" ? (
                      <Loader2 size={14} className="animate-spin" />
                    ) : (
                      <Trash2 size={14} />
                    )}
                  </button>
                </div>
              </div>
            )
          })
        )}
      </div>

      {/* DESKTOP TABLE */}
      <div className="hidden md:block overflow-x-auto">
        <table className="w-full min-w-[780px] text-sm">
          <thead>
            <tr className="border-b border-white/10 text-xs text-muted-foreground">
              <th className="text-left py-3 font-medium">User</th>
              <th className="text-left py-3 font-medium">Role</th>
              <th className="text-left py-3 font-medium">Status</th>
              <th className="text-left py-3 font-medium">Storage Quota</th>
              <th className="text-right py-3 font-medium">Actions</th>
            </tr>
          </thead>

          <tbody>
            {filteredUsers.length === 0 && (
              <tr>
                <td colSpan={5} className="py-10 text-center text-muted-foreground">
                  No matching users found
                </td>
              </tr>
            )}

            {filteredUsers.map((user) => {
              const quota = userQuotas[user.id]
              const isSelf = currentUserId && currentUserId === user.id
              const isEditingQuota = editingQuotaUserId === user.id

              return (
                <tr
                  key={user.id}
                  className="border-b border-white/5 hover:bg-white/[0.02] transition"
                >
                  <td className="py-3.5 pr-4">
                    <div className="font-medium flex items-center gap-2">
                      <span>{user.username}</span>
                      {isSelf && (
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-primary/15 text-primary border border-primary/20">
                          You
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-muted-foreground">{user.email}</div>
                  </td>

                  <td className="py-3.5">
                    {user.is_staff ? (
                      <div className="inline-flex items-center gap-1.5 text-amber-300 text-xs font-medium bg-amber-500/10 border border-amber-500/20 px-2.5 py-1 rounded-full">
                        <Shield size={12} />
                        Admin
                      </div>
                    ) : (
                      <div className="inline-flex items-center gap-1.5 text-muted-foreground text-xs bg-white/5 border border-white/10 px-2.5 py-1 rounded-full">
                        <UserIcon size={12} />
                        User
                      </div>
                    )}
                  </td>

                  <td className="py-3.5">
                    <span
                      className={`px-2.5 py-1 rounded-full text-xs font-medium ${
                        user.is_active
                          ? "bg-emerald-500/15 text-emerald-400"
                          : "bg-red-500/15 text-red-400"
                      }`}
                    >
                      {user.is_active ? "Active" : "Disabled"}
                    </span>
                  </td>

                  <td className="py-3.5">
                    {isEditingQuota ? (
                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          min="1"
                          max="100000"
                          value={quotaGbInput}
                          onChange={(e) => setQuotaGbInput(e.target.value)}
                          className="w-20 h-8 px-2 rounded-lg bg-white/10 border border-white/20 text-xs outline-none"
                        />
                        <span className="text-xs text-muted-foreground">GB</span>
                        <button
                          type="button"
                          disabled={busyUserId === user.id}
                          onClick={() => saveQuota(user.id)}
                          className="h-7 w-7 rounded-lg bg-emerald-500/20 text-emerald-300 flex items-center justify-center hover:bg-emerald-500/30 disabled:opacity-50"
                        >
                          {busyUserId === user.id && busyAction === "quota" ? (
                            <Loader2 size={13} className="animate-spin" />
                          ) : (
                            <Check size={13} />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingQuotaUserId(null)}
                          className="h-7 w-7 rounded-lg bg-white/10 text-muted-foreground flex items-center justify-center hover:bg-white/20"
                        >
                          <X size={13} />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => openQuotaEditor(user)}
                        className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground bg-white/5 hover:bg-white/10 border border-white/10 px-2.5 py-1 rounded-lg transition"
                        title="Click to adjust quota limit"
                      >
                        <HardDrive size={12} className="text-primary" />
                        {quota ? (
                          <span>
                            {formatBytes(quota.used_bytes)} / {formatBytes(quota.max_bytes)}
                          </span>
                        ) : (
                          <span>Edit Quota</span>
                        )}
                      </button>
                    )}
                  </td>

                  <td className="py-3.5">
                    <div className="flex justify-end gap-2">
                      {onInspectDatabase && (
                        <button
                          type="button"
                          onClick={() => onInspectDatabase(user)}
                          className="px-3 py-1.5 rounded-xl text-xs bg-primary/15 text-primary border border-primary/25 hover:bg-primary/25 transition inline-flex items-center gap-1.5"
                          title="Inspect user database, files & folders"
                        >
                          <Database size={12} />
                          View Data
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={isSelf || busyUserId === user.id}
                        onClick={() => runUserAction(user.id, "admin", () => onToggleAdmin?.(user))}
                        className="px-3 py-1.5 rounded-xl text-xs bg-white/5 border border-white/10 hover:bg-white/10 disabled:opacity-40 disabled:cursor-not-allowed transition inline-flex items-center gap-1.5"
                      >
                        {busyUserId === user.id && busyAction === "admin" && (
                          <Loader2 size={12} className="animate-spin" />
                        )}
                        {user.is_staff ? "Revoke Admin" : "Make Admin"}
                      </button>

                      {onToggleActive && (
                        <button
                          type="button"
                          disabled={isSelf || busyUserId === user.id}
                          title={user.is_active ? "Disable user" : "Activate user"}
                          onClick={() => runUserAction(user.id, "active", () => onToggleActive(user))}
                          className="h-8 w-8 rounded-xl bg-white/5 border border-white/10 hover:bg-white/10 disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center transition"
                        >
                          {busyUserId === user.id && busyAction === "active" ? (
                            <Loader2 size={14} className="animate-spin" />
                          ) : user.is_active ? (
                            <UserX size={14} className="text-amber-300" />
                          ) : (
                            <UserCheck size={14} className="text-emerald-400" />
                          )}
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={isSelf || busyUserId === user.id}
                        title={isSelf ? "Cannot delete active admin" : "Delete user"}
                        onClick={() => {
                          if (!window.confirm(`Delete user "${user.username}" and all their NAS files?`))
                            return
                          runUserAction(user.id, "delete", () => onDelete?.(user.id))
                        }}
                        className="h-8 w-8 rounded-xl bg-red-500/15 text-red-400 hover:bg-red-500/25 disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center transition"
                      >
                        {busyUserId === user.id && busyAction === "delete" ? (
                          <Loader2 size={14} className="animate-spin" />
                        ) : (
                          <Trash2 size={14} />
                        )}
                      </button>
                    </div>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      <Pagination
        currentPage={currentPage}
        totalPages={totalPages || Math.max(1, Math.ceil((count || 0) / pageSize))}
        totalItems={count}
        pageSize={pageSize}
        onPageChange={onPageChange}
      />
    </Card>
  )
}
