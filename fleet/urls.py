from django.urls import path
from rest_framework_simplejwt.views import TokenObtainPairView, TokenRefreshView
from . import views

urlpatterns = [
    path('auth/register/', views.register_user, name='register'),
    path('auth/login/', TokenObtainPairView.as_view(), name='login'),
    path('auth/token/refresh/', TokenRefreshView.as_view(), name='token_refresh'),
    path('driver/profile/', views.driver_profile, name='driver_profile'),
    path('trips/active/', views.active_trip, name='active_trip'),
    path('notifications/', views.notifications_list, name='notifications'),
    path('health/', views.health_check, name='health'),
]
