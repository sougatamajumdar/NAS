import React from "react"
import ReactDOM from "react-dom/client"

import "./index.css"

import router from "@/routes"

import {
  RouterProvider,
} from "react-router-dom"

import {
  useAuthStore,
} from "@/store/authStore"

import {
  useFileStore,
} from "@/store/fileStore"

import {
  Toaster,
} from "@/components/ui/sonner"

import {
  PhotoProvider,
} from "react-photo-view"

import ThemeProvider
  from "@/components/providers/ThemeProvider"

import "react-photo-view/dist/react-photo-view.css"

import {
  useThemeStore,
} from "@/store/themeStore"

const savedTheme =
  useThemeStore
    .getState()
    .theme

document.documentElement.setAttribute(
  "data-theme",
  savedTheme
)

useAuthStore
  .getState()
  .checkAuth()

if (typeof window !== "undefined") {
  window.addEventListener("nas-session-expired", () => {
    useFileStore.getState().resetStore()
    useAuthStore.setState({ user: null, initialized: true, loading: false })
  })
}

ReactDOM.createRoot(
  document.getElementById("root")
).render(

  <React.StrictMode>

    <ThemeProvider>

      <PhotoProvider>

        <RouterProvider
          router={router}
        />

        <Toaster
          richColors
          position={
            window.innerWidth < 640
              ? "bottom-center"
              : "top-right"
          }
        />

      </PhotoProvider>

    </ThemeProvider>

  </React.StrictMode>
)