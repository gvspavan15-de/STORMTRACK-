from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from django.contrib.auth.models import User
from django.contrib.auth import authenticate
from rest_framework_simplejwt.tokens import RefreshToken
from .models import DriverProfile, Trip, Checkpoint, LocationUpdate, Notification
from .serializers import DriverProfileSerializer, TripSerializer, NotificationSerializer

@api_view(['POST'])
@permission_classes([AllowAny])
def register_user(request):
    data = request.data
    email = data.get('email')
    password = data.get('password')
    full_name = data.get('full_name', '')
    if not email or not password:
        return Response({'error': 'Email and password are required'}, status=400)
    
    if User.objects.filter(email=email).exists():
        return Response({'error': 'Email already registered'}, status=400)

    user = User.objects.create_user(username=email, email=email, password=password, first_name=full_name)
    profile = DriverProfile.objects.create(
        user=user,
        phone=data.get('phone', ''),
        truck_reg=data.get('truck_reg', 'TRK-8842'),
        truck_capacity=data.get('truck_capacity', 45000),
        default_load=data.get('default_load', 35000),
        notification_prefs=data.get('notification_prefs', {}),
        email_verified=False
    )
    return Response({'message': 'Registration successful', 'userId': user.id}, status=201)

@api_view(['GET', 'PUT'])
@permission_classes([IsAuthenticated])
def driver_profile(request):
    profile, _ = DriverProfile.objects.get_or_create(user=request.user)
    if request.method == 'PUT':
        data = request.data
        profile.phone = data.get('phone', profile.phone)
        profile.truck_reg = data.get('truck_reg', profile.truck_reg)
        profile.truck_capacity = data.get('truck_capacity', profile.truck_capacity)
        profile.default_load = data.get('default_load', profile.default_load)
        profile.notification_prefs = data.get('notification_prefs', profile.notification_prefs)
        profile.save()
    serializer = DriverProfileSerializer(profile)
    return Response(serializer.data)

@api_view(['GET'])
@permission_classes([IsAuthenticated])
def active_trip(request):
    trip = Trip.objects.filter(user=request.user, status__in=['ACTIVE', 'PAUSED']).order_by('-id').first()
    if not trip:
        return Response({'active_trip': None})
    serializer = TripSerializer(trip)
    return Response({'active_trip': serializer.data})

@api_view(['GET'])
@permission_classes([IsAuthenticated])
def notifications_list(request):
    notifs = Notification.objects.filter(user=request.user).order_by('-id')[:50]
    serializer = NotificationSerializer(notifs, many=True)
    return Response(serializer.data)

@api_view(['GET'])
@permission_classes([AllowAny])
def health_check(request):
    return Response({'status': 'healthy', 'backend': 'django'})
