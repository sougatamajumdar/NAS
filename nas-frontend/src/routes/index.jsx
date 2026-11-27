import { createBrowserRouter, Navigate } from "react-router-dom"

import LoginPage from "@/pages/auth/LoginPage"

import DashboardPage from "@/pages/dashboard/DashboardPage"
import SharedPage from "@/pages/shared/SharedPage"
import StoragePage from "@/pages/storage/StoragePage"
import StarredPage from "@/pages/starred/StarredPage"
import TrashPage from "@/pages/trash/TrashPage"
import AIAssistantPage from "@/pages/ai/AIAssistantPage"
import PublicShareAccessPage from "@/pages/public/PublicShareAccessPage"
import AdminDashboard from "@/pages/admin/AdminDashboard"
import AppLayout from "@/layout/AppLayout.jsx"

import ProtectedRoute from "@/components/routes/ProtectedRoute.jsx"
import AdminRoute from "@/components/routes/AdminRoute.jsx"
import ErrorPage from "@/pages/error/ErrorPage"

const router = createBrowserRouter([
  {
    path: "/login",
    element: <LoginPage />,
    errorElement: <ErrorPage />,
  },
  {
    path: "/public/share/:token",
    element: <PublicShareAccessPage />,
    errorElement: <ErrorPage />,
  },
  {
    path: "/",
    element: (
      <ProtectedRoute>
        <AppLayout />
      </ProtectedRoute>
    ),
    errorElement: <ErrorPage />,

    children: [
      {
        index: true,
        element: <Navigate to="/drive" replace />,
      },

      {
        path: "drive",
        element: <DashboardPage />,
      },

      {
        path: "starred",
        element: <StarredPage />,
      },

      {
        path: "shared",
        element: <SharedPage />,
      },

      {
        path: "trash",
        element: <TrashPage />,
      },

      {
        path: "storage",
        element: <StoragePage />,
      },

      {
        path: "ai",
        element: <AIAssistantPage />,
      },

      {
        path: "admin",
        element: (
          <AdminRoute>
            <AdminDashboard />
          </AdminRoute>
        ),
      },
    ],
  },
])

export default router