"""
URL configuration for nas_backend project.

The `urlpatterns` list routes URLs to views. For more information please see:
    https://docs.djangoproject.com/en/6.0/topics/http/urls/
Examples:
Function views
    1. Add an import:  from my_app import views
    2. Add a URL to urlpatterns:  path('', views.home, name='home')
Class-based views
    1. Add an import:  from other_app.views import Home
    2. Add a URL to urlpatterns:  path('', Home.as_view(), name='home')
Including another URLconf
    1. Import the include() function: from django.urls import include, path
    2. Add a URL to urlpatterns:  path('blog/', include('blog.urls'))
"""
import os
from django.contrib import admin
from django.urls import path, include, re_path
from django.conf import settings
from django.conf.urls.static import static
from django.views.static import serve
from storage.spa import ReactAppView

static_dir = os.path.join(settings.BASE_DIR, 'static')
assets_dir = os.path.join(static_dir, 'assets')

urlpatterns = [
    path('admin/', admin.site.urls),
    path('api/', include('storage.urls')),
    
    # Explicit static & assets handlers for SPA production build
    re_path(r'^assets/(?P<path>.*)$', serve, {'document_root': assets_dir}),
    re_path(r'^static/(?P<path>.*)$', serve, {'document_root': static_dir}),
    
    # Fallback to SPA for all frontend client-side routes (excluding api, admin, assets, static)
    re_path(r'^(?!api/|admin/|static/|assets/).*$', ReactAppView.as_view(), name='react-spa'),
]

if settings.DEBUG:
    urlpatterns += static(settings.STATIC_URL, document_root=static_dir)
