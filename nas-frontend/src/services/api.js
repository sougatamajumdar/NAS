import axios from "axios"

const api = axios.create({
  baseURL: import.meta.env.DEV ? "http://localhost:8000/api" : "/api",
  withCredentials: true,
})

function getCSRFToken() {
  const cookies = document.cookie.split(";")
  for (let cookie of cookies) {
    cookie = cookie.trim()
    if (cookie.startsWith("csrftoken=")) {
      return cookie.substring("csrftoken=".length)
    }
  }
  return null
}

api.interceptors.request.use((config) => {
  const csrfToken = getCSRFToken()
  if (csrfToken) {
    config.headers["X-CSRFToken"] = csrfToken
  }
  return config
})

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error?.response?.status
    const url = error?.config?.url || ""
    const isAuthOrPublic = url.includes("/auth/") || url.includes("/public/")
    if (status === 401 && !isAuthOrPublic && typeof window !== "undefined") {
      if (!window.location.pathname.startsWith("/login") && !window.location.pathname.startsWith("/public/")) {
        window.dispatchEvent(new CustomEvent("nas-session-expired"))
      }
    }
    return Promise.reject(error)
  }
)

export default api
