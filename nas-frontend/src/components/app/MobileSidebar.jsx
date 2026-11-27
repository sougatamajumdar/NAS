import { Link, useLocation } from "react-router-dom"

import {
  Folder,
  Share2,
  HardDrive,
  Shield,
  Sparkles,
  Star,
  Trash2,
} from "lucide-react"

import {
  Sheet,
  SheetContent,
} from "@/components/ui/sheet"

import { useUIStore } from "@/store/uiStore"
import { useAuthStore } from "@/store/authStore"
import { useFileStore } from "@/store/fileStore"
import { formatBytes } from "@/utils/formatters"

const navItems = [
  {
    name: "My Drive",
    icon: Folder,
    path: "/drive",
  },
  {
    name: "Starred",
    icon: Star,
    path: "/starred",
  },
  {
    name: "Shared",
    icon: Share2,
    path: "/shared",
  },
  {
    name: "Recycle Bin",
    icon: Trash2,
    path: "/trash",
  },
  {
    name: "Storage",
    icon: HardDrive,
    path: "/storage",
  },
  {
    name: "AI Suite",
    icon: Sparkles,
    path: "/ai",
  },
  {
    name: "Admin",
    icon: Shield,
    path: "/admin",
    adminOnly: true,
  },
]

export default function MobileSidebar() {
  const location = useLocation()
  const user = useAuthStore((state) => state.user)
  const systemConfig = useAuthStore((state) => state.systemConfig)
  const userQuota = useFileStore((state) => state.userQuota)

  const usedBytes = userQuota?.used_bytes || 0
  const maxBytes = userQuota?.max_bytes || 53687091200
  const usedPercent = Math.min(
    userQuota?.usage_percentage || (usedBytes / maxBytes) * 100 || 0,
    100
  )

  const items = navItems.filter(
    (item) => !item.adminOnly || (user?.is_staff || user?.is_superuser)
  )

  const {
    sidebarOpen,
    closeSidebar,
  } = useUIStore()

  return (

    <Sheet
      open={sidebarOpen}
      onOpenChange={(open) => {

        if (!open) {

          closeSidebar()

        }

      }}
    >

      <SheetContent
        side="left"
        className="
          w-72
          p-0
          glass
          border-r
          border-white/10
        "
      >

        <div
          className="
            flex
            items-center
            gap-3
            px-6
            py-6
            border-b
            border-white/10
          "
        >

          <div
            className="
              h-12
              w-12
              rounded-2xl
              bg-primary
              flex
              items-center
              justify-center
              text-white
            "
          >

            <Sparkles />

          </div>

          <div className="min-w-0">

            <h2
              className="
                font-bold
                text-lg
                truncate
              "
            >
              {systemConfig?.system_name || "CloudNAS"}
            </h2>

            <p
              className="
                text-xs
                text-muted-foreground
              "
            >
              Private Storage OS
            </p>

          </div>

        </div>

        <nav
          className="
            p-4
            space-y-2
          "
        >

          {items.map((item) => {

            const Icon = item.icon

            const active =
              location.pathname.startsWith(
                item.path
              )

            return (

              <Link
                key={item.path}
                to={item.path}
                onClick={closeSidebar}
              >

                <div
                  className={`
                    flex
                    items-center
                    gap-3
                    rounded-2xl
                    px-4
                    py-3
                    transition-all

                    ${
                      active

                        ? `
                          bg-primary
                          text-primary-foreground
                        `

                        : `
                          hover:bg-white/5
                        `
                    }
                  `}
                >

                  <Icon className="h-5 w-5" />

                  <span>

                    {item.name}

                  </span>

                </div>

              </Link>

            )

          })}

        </nav>

        {/* STORAGE WIDGET */}
        <div className="p-4 border-t border-white/10 mt-auto">
          <Link to="/storage" onClick={closeSidebar} className="block group">
            <div className="rounded-2xl glass border border-white/5 p-4 hover:border-primary/30 transition">
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2">
                  <HardDrive className="h-4 w-4 text-primary" />
                  <span className="text-xs font-semibold text-foreground">Storage</span>
                </div>
                <span className="text-[11px] font-mono text-zinc-400">
                  {formatBytes(usedBytes)} / {formatBytes(maxBytes)}
                </span>
              </div>
              <div className="w-full bg-white/10 rounded-full h-1.5 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${
                    usedPercent > 90 ? "bg-rose-500" : usedPercent > 75 ? "bg-amber-500" : "bg-primary"
                  }`}
                  style={{ width: `${usedPercent}%` }}
                />
              </div>
              <div className="flex justify-between items-center mt-2 text-[10px] text-muted-foreground">
                <span>{usedPercent.toFixed(1)}% consumed</span>
                <span className="text-primary font-medium">Manage &rarr;</span>
              </div>
            </div>
          </Link>
        </div>
      </SheetContent>

    </Sheet>

  )

}