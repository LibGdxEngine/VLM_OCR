from django.contrib import admin
from django.urls import path, include
from django.conf import settings
from django.conf.urls.static import static
from django.http import JsonResponse
from drf_spectacular.views import SpectacularAPIView
try:
    from drf_spectacular.views import SpectacularSwaggerUIView
except ImportError:
    from drf_spectacular.views import SpectacularSwaggerView as SpectacularSwaggerUIView  # type: ignore[no-redef]
from config.auth_views import login_view, logout_view, register_view, me_view

def health_check(request):
    return JsonResponse({'status': 'ok'})

urlpatterns = [
    path('admin/', admin.site.urls),
    path('api/health/', health_check, name='health-check'),
    path('api/schema/', SpectacularAPIView.as_view(), name='schema'),
    path('api/docs/', SpectacularSwaggerUIView.as_view(url_name='schema'), name='swagger-ui'),
    path('api/auth/login/', login_view, name='auth-login'),
    path('api/auth/logout/', logout_view, name='auth-logout'),
    path('api/auth/register/', register_view, name='auth-register'),
    path('api/auth/me/', me_view, name='auth-me'),
    path('api/', include('projects.urls')),
    path('api/', include('processing.urls')),
    path('api/', include('documents.urls')),
    path('api/', include('datasets.urls')),
] + static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
