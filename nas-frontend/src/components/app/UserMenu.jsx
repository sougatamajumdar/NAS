import { useState } from "react"
import {

  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,

} from "@/components/ui/dropdown-menu"

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"

import {

  Avatar,
  AvatarFallback

} from "@/components/ui/avatar"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"

import {

  Moon,
  Sun,
  LogOut,
  Monitor,
  Sparkles,
  User as UserIcon,
  KeyRound,

} from "lucide-react"

import api from "@/services/api"
import { formatBytes } from "@/utils/formatters"
import { toast } from "sonner"

import {

  useAuthStore

} from "@/store/authStore"

import {

  useThemeStore

} from "@/store/themeStore"

const themes = [

  {
    label: "Light",
    value: "light",
    icon: Sun,
  },

  {
    label: "Midnight",
    value: "midnight",
    icon: Moon,
  },

  {
    label: "Cyberpunk",
    value: "cyberpunk",
    icon: Sparkles,
  },

  {
    label: "Ocean",
    value: "ocean",
    icon: Monitor,
  },

  {
    label: "Emerald",
    value: "emerald",
    icon: Monitor,
  },

  {
    label: "AMOLED",
    value: "amoled",
    icon: Moon,
  },
]

export default function UserMenu() {

  const {
    user,
    logout,
    checkAuth,
  } = useAuthStore()

  const {
    theme,
    setTheme
  } = useThemeStore()

  const [accountOpen, setAccountOpen] = useState(false)
  const [profileLoading, setProfileLoading] = useState(false)
  const [profileData, setProfileData] = useState(null)
  const [emailInput, setEmailInput] = useState("")
  const [emailSaving, setEmailSaving] = useState(false)

  const [oldPassword, setOldPassword] = useState("")
  const [newPassword, setNewPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const [passwordSaving, setPasswordSaving] = useState(false)

  const openAccountModal = async () => {
    setAccountOpen(true)
    setProfileLoading(true)
    setEmailInput(user?.email || "")
    try {
      const res = await api.get("/auth/profile/")
      const data = res.data?.data || res.data
      setProfileData(data)
      if (data?.email !== undefined) {
        setEmailInput(data.email || "")
      }
    } catch {
      // Fallback gracefully if profile fetch fails
    } finally {
      setProfileLoading(false)
    }
  }

  const handleSaveEmail = async (e) => {
    e.preventDefault()
    if (!emailInput.trim()) {
      toast.error("Email address is required")
      return
    }
    setEmailSaving(true)
    try {
      await api.patch("/auth/profile/", { email: emailInput.trim() })
      toast.success("Email updated")
      await checkAuth()
    } catch (err) {
      toast.error(err?.response?.data?.error || "Failed to update email")
    } finally {
      setEmailSaving(false)
    }
  }

  const handleChangePassword = async (e) => {
    e.preventDefault()
    if (!oldPassword || !newPassword) {
      toast.error("Fill in both current and new password")
      return
    }
    if (newPassword.length < 8) {
      toast.error("New password must be at least 8 characters")
      return
    }
    if (newPassword !== confirmPassword) {
      toast.error("New passwords do not match")
      return
    }
    setPasswordSaving(true)
    try {
      await api.post("/auth/change-password/", {
        old_password: oldPassword,
        new_password: newPassword,
      })
      toast.success("Password updated successfully")
      setOldPassword("")
      setNewPassword("")
      setConfirmPassword("")
    } catch (err) {
      toast.error(
        err?.response?.data?.error ||
          err?.response?.data?.new_password?.[0] ||
          "Failed to change password"
      )
    } finally {
      setPasswordSaving(false)
    }
  }

  return (
    <>
    <DropdownMenu>

      <DropdownMenuTrigger asChild>

        <button
          className="
            h-11
            w-11
            rounded-2xl
            glass
            border
            flex
            items-center
            justify-center
            hover:scale-105
            transition
          "
        >

          <Avatar
            className="
              h-9
              w-9
            "
          >

            <AvatarFallback
              className="
                bg-primary
                text-white
                font-semibold
              "
            >

              {user?.username
                ?.charAt(0)
                ?.toUpperCase()}

            </AvatarFallback>

          </Avatar>

        </button>

      </DropdownMenuTrigger>

      <DropdownMenuContent
        align="end"
        className="
          w-64
          glass
          border
          rounded-2xl
          p-2
        "
      >

        <DropdownMenuLabel
          className="
            flex
            flex-col
            gap-1
          "
        >

          <span className="font-medium">
            {user?.username}
          </span>

          <span
            className="
              text-xs
              opacity-60
            "
          >
            {user?.email || "Personal NAS"}
          </span>

        </DropdownMenuLabel>

        <DropdownMenuSeparator />

        <DropdownMenuItem
          onClick={openAccountModal}
          className="rounded-xl cursor-pointer"
        >
          <UserIcon className="mr-2 h-4 w-4 text-primary" />
          Account &amp; Security
        </DropdownMenuItem>

        <DropdownMenuSeparator />

        <div className="px-2 py-1">

          <p
            className="
              text-xs
              mb-2
              opacity-60
            "
          >
            Themes
          </p>

          <div
            className="
              grid
              grid-cols-2
              gap-2
            "
          >

            {themes.map((item) => {

              const Icon =
                item.icon

              return (

                <button
                  key={item.value}
                  onClick={() =>
                    setTheme(
                      item.value
                    )
                  }
                  className={`
                    rounded-xl
                    border
                    p-2
                    flex
                    items-center
                    gap-2
                    text-sm
                    transition
                    hover:bg-white/5

                    ${
                      theme === item.value
                        ? "bg-primary text-white"
                        : ""
                    }
                  `}
                >

                  <Icon className="h-4 w-4" />

                  {item.label}

                </button>
              )
            })}

          </div>

        </div>

        <DropdownMenuSeparator />

        <DropdownMenuItem
          onClick={logout}
          className="
            text-red-400
            rounded-xl
            cursor-pointer
          "
        >

          <LogOut
            className="
              mr-2
              h-4
              w-4
            "
          />

          Logout

        </DropdownMenuItem>

      </DropdownMenuContent>

    </DropdownMenu>

    <Dialog open={accountOpen} onOpenChange={setAccountOpen}>
      <DialogContent className="glass border-white/10 max-w-md max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <UserIcon className="h-5 w-5 text-primary" />
            Account &amp; Security
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-6 pt-2">
          {/* PROFILE + QUOTA SUMMARY */}
          <div className="rounded-2xl border border-white/10 bg-white/5 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-semibold">{user?.username}</p>
                <p className="text-xs text-muted-foreground">
                  {user?.is_staff ? "Administrator" : "Standard User"}
                </p>
              </div>
              {profileData?.quota && (
                <div className="text-right text-xs text-muted-foreground">
                  <p className="font-medium text-foreground">
                    {formatBytes(profileData.quota.used_bytes)} / {formatBytes(profileData.quota.max_bytes)}
                  </p>
                  <p>{profileData.quota.usage_percentage}% quota used</p>
                </div>
              )}
            </div>

            {profileLoading ? (
              <p className="text-xs text-muted-foreground">Loading account details...</p>
            ) : (
              <form onSubmit={handleSaveEmail} className="space-y-2 pt-1">
                <label className="text-xs text-muted-foreground block">Email Address</label>
                <div className="flex gap-2">
                  <Input
                    type="email"
                    value={emailInput}
                    onChange={(e) => setEmailInput(e.target.value)}
                    placeholder="user@example.com"
                    className="h-9 glass bg-white/5 border-white/10 text-sm"
                  />
                  <Button type="submit" size="sm" disabled={emailSaving} className="h-9 px-3 shrink-0">
                    {emailSaving ? "Saving..." : "Save"}
                  </Button>
                </div>
              </form>
            )}
          </div>

          {/* CHANGE PASSWORD */}
          <form
            onSubmit={handleChangePassword}
            className="rounded-2xl border border-white/10 bg-white/5 p-4 space-y-3"
          >
            <h4 className="text-sm font-semibold flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-primary" />
              Change Password
            </h4>

            <div className="space-y-2.5">
              <Input
                type="password"
                value={oldPassword}
                onChange={(e) => setOldPassword(e.target.value)}
                placeholder="Current password"
                className="h-9 glass bg-white/5 border-white/10 text-sm"
              />
              <Input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="New password (min 8 chars)"
                className="h-9 glass bg-white/5 border-white/10 text-sm"
              />
              <Input
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Confirm new password"
                className="h-9 glass bg-white/5 border-white/10 text-sm"
              />
            </div>

            <Button type="submit" disabled={passwordSaving} className="w-full h-9 text-xs font-semibold">
              {passwordSaving ? "Updating Password..." : "Update Password"}
            </Button>
          </form>
        </div>
      </DialogContent>
    </Dialog>
    </>
  )
}