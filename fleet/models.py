from django.db import models
from django.contrib.auth.models import User

class DriverProfile(models.Model):
    user = models.OneToOneField(User, on_delete=models.CASCADE, related_name='driver_profile')
    phone = models.CharField(max_length=20, blank=True)
    truck_reg = models.CharField(max_length=50, default='TRK-8842')
    truck_capacity = models.FloatField(default=45000.0)
    default_load = models.FloatField(default=35000.0)
    notification_prefs = models.JSONField(default=dict)
    email_verified = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"{self.user.username} - {self.truck_reg}"

class Trip(models.Model):
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='trips')
    origin = models.CharField(max_length=255)
    destination = models.CharField(max_length=255)
    departure_time = models.DateTimeField()
    truck_load = models.FloatField()
    selected_route_index = models.IntegerField(default=0)
    status = models.CharField(max_length=20, default='PLANNED')
    distance_miles = models.FloatField(null=True, blank=True)
    duration_mins = models.FloatField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    started_at = models.DateTimeField(null=True, blank=True)
    ended_at = models.DateTimeField(null=True, blank=True)

    def __str__(self):
        return f"Trip #{self.id}: {self.origin} to {self.destination}"

class Checkpoint(models.Model):
    trip = models.ForeignKey(Trip, on_delete=models.CASCADE, related_name='checkpoints')
    route_index = models.IntegerField(default=0)
    lat = models.FloatField()
    lng = models.FloatField()
    distance_from_origin = models.FloatField()
    estimated_arrival = models.DateTimeField()
    weather_data = models.JSONField(default=dict)
    base_risk = models.CharField(max_length=50, default='LOW')
    final_risk = models.CharField(max_length=50, default='LOW')

class LocationUpdate(models.Model):
    user = models.ForeignKey(User, on_delete=models.CASCADE)
    trip = models.ForeignKey(Trip, on_delete=models.CASCADE, related_name='locations')
    lat = models.FloatField()
    lng = models.FloatField()
    timestamp = models.DateTimeField(auto_now_add=True)

class Notification(models.Model):
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='notifications')
    trip = models.ForeignKey(Trip, on_delete=models.SET_NULL, null=True, blank=True)
    category = models.CharField(max_length=50)
    severity = models.CharField(max_length=20, default='LOW')
    title = models.CharField(max_length=255)
    description = models.TextField()
    timestamp = models.DateTimeField(auto_now_add=True)
    read = models.BooleanField(default=False)
