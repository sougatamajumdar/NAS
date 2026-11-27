import { useEffect } from "react"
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
import { motion } from "framer-motion"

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

export default function Sidebar() {
  const location = useLocation()
  const user = useAuthStore((state) => state.user)
  const systemConfig = useAuthStore((state) => state.systemConfig)
  const fetchSystemConfig = useAuthStore((state) => state.fetchSystemConfig)
  const userQuota = useFileStore((state) => state.userQuota)
  const fetchUserQuota = useFileStore((state) => state.fetchUserQuota)

  useEffect(() => {
    fetchSystemConfig?.()
  }, [fetchSystemConfig])

  useEffect(() => {
    if (!userQuota) {
      fetchUserQuota()
    }
  }, [userQuota, fetchUserQuota])

  const usedBytes = userQuota?.used_bytes || 0
  const maxBytes = userQuota?.max_bytes || 53687091200
  const usedPercent = Math.min(
    userQuota?.usage_percentage || (usedBytes / maxBytes) * 100 || 0,
    100
  )

  const items = navItems.filter(
    (item) => !item.adminOnly || (user?.is_staff || user?.is_superuser)
  )

  return (

    <aside
      className="
        hidden
        lg:flex
        w-72
        shrink-0
        flex-col
        glass
        border-r
        border-white/5
      "
    >

      {/* LOGO */}

      <div
        className="
          px-5
          py-6
          border-b
          border-white/5
        "
      >

        <div
          className="
            flex
            items-center
            gap-3
          "
        >

          <div
            className="
              h-12
              w-12
              rounded-2xl
              bg-primary
              text-primary-foreground
              flex
              items-center
              justify-center
              shadow-lg
            "
          >

            <Sparkles
              className="
                h-6
                w-6
              "
            />

          </div>

          <div className="min-w-0">

            <h1
              className="
                font-bold
                text-xl
                truncate
              "
            >
              {systemConfig?.system_name || "CloudNAS"}
            </h1>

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

      </div>

      {/* NAVIGATION */}

      <nav
        className="
          flex-1
          px-4
          py-6
          space-y-2
          overflow-y-auto
        "
      >

        {items.map((item) => {

          const Icon =
            item.icon

          const active =
            location.pathname.startsWith(
              item.path
            )

          return (

            <Link
              key={item.path}
              to={item.path}
            >

              <motion.div

                whileHover={{
                  x: 4,
                }}

                whileTap={{
                  scale: 0.98,
                }}

                transition={{
                  duration: 0.15,
                }}

                className={`
                  flex
                  items-center
                  gap-3
                  rounded-2xl
                  px-4
                  py-3
                  transition-all
                  duration-300

                  ${
                    active
                      ? `
                        bg-primary
                        text-primary-foreground
                        shadow-lg
                      `
                      : `
                        hover:bg-white/5
                      `
                  }
                `}
              >

                <Icon
                  className="
                    h-5
                    w-5
                    shrink-0
                  "
                />

                <span
                  className="
                    font-medium
                  "
                >
                  {item.name}
                </span>

              </motion.div>

            </Link>

          )

        })}

      </nav>

      {/* FOOTER STORAGE WIDGET */}
      <div className="border-t border-white/5 p-4">
        <Link to="/storage" className="block group">
          <div className="rounded-2xl glass border border-white/5 p-4 hover:border-primary/30 transition-all duration-300 bg-white/2">
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-2">
                <HardDrive className="h-4 w-4 text-primary" />
                <span className="text-xs font-semibold text-foreground">Storage Pool</span>
              </div>
              <span className="text-[11px] font-mono text-zinc-400 group-hover:text-primary transition">
                {formatBytes(usedBytes)} / {formatBytes(maxBytes)}
              </span>
            </div>

            {/* PROGRESS BAR */}
            <div className="w-full bg-white/10 rounded-full h-1.5 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-500 ${
                  usedPercent > 90
                    ? "bg-rose-500"
                    : usedPercent > 75
                    ? "bg-amber-500"
                    : "bg-primary"
                }`}
                style={{ width: `${usedPercent}%` }}
              />
            </div>

            <div className="flex justify-between items-center mt-2.5 text-[10px] text-muted-foreground">
              <span>{usedPercent.toFixed(1)}% consumed</span>
              <span className="text-primary group-hover:underline flex items-center gap-0.5 font-medium">
                Manage &rarr;
              </span>
            </div>
          </div>
        </Link>
      </div>

    </aside>

  )

}