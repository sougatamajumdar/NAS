import { Outlet } from "react-router-dom"

import Sidebar from "@/components/app/Sidebar"

import MobileSidebar from "@/components/app/MobileSidebar"

import Topbar from "@/components/app/Topbar"

import AppBackground from "@/components/app/layout/AppBackground"

export default function AppLayout() {

  return (

    <div
      className="
        flex
        h-screen
        overflow-hidden
        bg-background
        text-foreground
      "
    >

      <AppBackground />

      {/* Desktop Sidebar */}

      <Sidebar />

      {/* Mobile Drawer */}

      <MobileSidebar />

      <div
        className="
          flex-1
          flex
          flex-col
          min-w-0
          overflow-hidden
        "
      >

        <Topbar />

        <main
          className="
            flex-1
            overflow-y-auto
            overflow-x-hidden
            p-4
            sm:p-6
            lg:p-8
          "
        >
          <div className="max-w-[1600px] mx-auto">
            <Outlet />
          </div>
        </main>

      </div>

    </div>

  )

}