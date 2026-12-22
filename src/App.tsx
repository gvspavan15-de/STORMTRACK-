import React, { useState, useEffect, useRef } from 'react';
import { 
  Truck, ShieldAlert, CloudRain, Wind, Snowflake, MapPin, Navigation, 
  Bell, User, History, LogOut, CheckCircle2, AlertTriangle, Play, Pause, 
  Square, RefreshCw, Lock, Mail, Phone, Calendar, Clock, ArrowRight, Check,
  Sliders, Activity, Eye, EyeOff, Compass, AlertCircle
} from 'lucide-react';
import { MapContainer, TileLayer, Marker, Popup, Polyline, useMap } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';

// Fix Leaflet marker icons
delete (L.Icon.Default.prototype as any)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon-2x.png',
  iconUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-shadow.png',
});

// Custom truck icon
const truckIcon = L.divIcon({
  className: 'custom-truck-marker',
  html: `<div style="background-color: #00f2fe; width: 36px; height: 36px; border-radius: 50%; display: flex; align-items: center; justify-content: center; box-shadow: 0 0 15px rgba(0,242,254,0.6); border: 2px solid #ffffff;">
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#0a0f1d" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10"/><path d="M15 18H9"/><path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14v10h5z"/><circle cx="7" cy="18" r="2"/><circle cx="17" cy="18" r="2"/></svg>
  </div>`,
  iconSize: [36, 36],
  iconAnchor: [18, 18]
});

export default function App() {
  const [token, setToken] = useState<string | null>(localStorage.getItem('stormtrack_token'));
  const [user, setUser] = useState<any>(JSON.parse(localStorage.getItem('stormtrack_user') || 'null'));
  const [activeTab, setActiveTab] = useState<'dashboard' | 'planner' | 'trip' | 'heatmap' | 'history' | 'profile'>('dashboard');

  // Auth States
  const [authMode, setAuthMode] = useState<'login' | 'register' | 'verify' | 'forgot'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [truckReg, setTruckReg] = useState('TRK-8842');
  const [truckCapacity, setTruckCapacity] = useState(45000);
  const [defaultLoad, setDefaultLoad] = useState(35000);
  const [verifyTokenInput, setVerifyTokenInput] = useState('');
  const [authError, setAuthError] = useState('');
  const [authSuccess, setAuthSuccess] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // App Data States
  const [activeTrip, setActiveTrip] = useState<any>(null);
  const [notifications, setNotifications] = useState<any[]>([]);
  const [tripHistory, setTripHistory] = useState<any[]>([]);
  const [gpsConsent, setGpsConsent] = useState<boolean>(false);
  const [gpsStatus, setGpsStatus] = useState<'inactive' | 'active' | 'denied' | 'error'>('inactive');
  const [currentLocation, setCurrentLocation] = useState<{ lat: number; lng: number }>({ lat: 37.7749, lng: -122.4194 });

  // Route Planner States
  const [origin, setOrigin] = useState('San Francisco, CA');
  const [destination, setDestination] = useState('Salt Lake City, UT');
  const [departureTime, setDepartureTime] = useState(new Date().toISOString().slice(0, 16));
  const [cargoWeight, setCargoWeight] = useState(user?.default_load || 35000);
  const [checkpointInterval, setCheckpointInterval] = useState(25);
  const [analyzedRoutesData, setAnalyzedRoutesData] = useState<any>(null);
  const [selectedRouteIndex, setSelectedRouteIndex] = useState(0);
  const [isAnalyzing, setIsAnalyzing] = useState(false);

  // Heatmap States
  const [forecastHour, setForecastHour] = useState(0);
  const [heatmapLayer, setHeatmapLayer] = useState<'risk' | 'wind' | 'rain' | 'snow'>('risk');
  const [forecastData, setForecastData] = useState<any>(null);

  // Watch position reference
  const watchIdRef = useRef<number | null>(null);

  useEffect(() => {
    if (token) {
      fetchProfile();
      fetchActiveTrip();
      fetchNotifications();
      fetchTripHistory();
    }
  }, [token]);

  // GPS Tracking effect during active trip
  useEffect(() => {
    if (activeTrip && activeTrip.status === 'ACTIVE' && gpsConsent && gpsStatus === 'active') {
      if ('geolocation' in navigator) {
        watchIdRef.current = navigator.geolocation.watchPosition(
          (position) => {
            const lat = position.coords.latitude;
            const lng = position.coords.longitude;
            setCurrentLocation({ lat, lng });
            // Send location update to backend
            fetch('/api/trips/location', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
              body: JSON.stringify({ trip_id: activeTrip.id, lat, lng })
            }).catch(console.error);
          },
          (error) => {
            console.error('Geolocation error:', error);
            setGpsStatus('error');
          },
          { enableHighAccuracy: true, maximumAge: 10000, timeout: 20000 }
        );
      } else {
        setGpsStatus('denied');
      }
    } else {
      if (watchIdRef.current !== null && 'geolocation' in navigator) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
    }
    return () => {
      if (watchIdRef.current !== null && 'geolocation' in navigator) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
    };
  }, [activeTrip, gpsConsent, gpsStatus, token]);

  const apiCall = async (url: string, options?: RequestInit) => {
    const res = await fetch(url, options);
    const contentType = res.headers.get("content-type");
    let data;
    if (contentType && contentType.includes("application/json")) {
      data = await res.json();
    } else {
      const text = await res.text();
      throw new Error(text.includes('<!DOCTYPE') || text.includes('<html') ? 'Server endpoint response invalid (HTML fallback)' : (text.slice(0, 120) || `Server error (${res.status})`));
    }
    if (!res.ok) {
      throw new Error(data.error || 'Request failed');
    }
    return data;
  };

  const fetchProfile = async () => {
    try {
      const data = await apiCall('/api/driver/profile', { headers: { 'Authorization': `Bearer ${token}` } });
      setUser(data);
      localStorage.setItem('stormtrack_user', JSON.stringify(data));
    } catch (e) {
      console.error(e);
    }
  };

  const fetchActiveTrip = async () => {
    try {
      const data = await apiCall('/api/trips/active', { headers: { 'Authorization': `Bearer ${token}` } });
      setActiveTrip(data.active_trip);
      if (data.active_trip && data.active_trip.status === 'ACTIVE') {
        setGpsStatus('active');
        setGpsConsent(true);
      }
    } catch (e) {
      console.error(e);
    }
  };

  const fetchNotifications = async () => {
    try {
      const data = await apiCall('/api/notifications', { headers: { 'Authorization': `Bearer ${token}` } });
      setNotifications(data);
    } catch (e) {
      console.error(e);
    }
  };

  const fetchTripHistory = async () => {
    try {
      const data = await apiCall('/api/trips/history', { headers: { 'Authorization': `Bearer ${token}` } });
      setTripHistory(data);
    } catch (e) {
      console.error(e);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    try {
      const data = await apiCall('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password })
      });

      setToken(data.token);
      setUser(data.user);
      localStorage.setItem('stormtrack_token', data.token);
      localStorage.setItem('stormtrack_user', JSON.stringify(data.user));
    } catch (err: any) {
      setAuthError(err.message);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthSuccess('');
    try {
      const data = await apiCall('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email, password, full_name: fullName, phone, truck_reg: truckReg, truck_capacity: truckCapacity, default_load: defaultLoad
        })
      });

      if (data.token && data.user) {
        setToken(data.token);
        setUser(data.user);
        localStorage.setItem('stormtrack_token', data.token);
        localStorage.setItem('stormtrack_user', JSON.stringify(data.user));
      } else {
        setAuthSuccess(`Registration successful! Verification Token (demo): ${data.verifyToken}`);
        setVerifyTokenInput(data.verifyToken || '');
        setAuthMode('verify');
      }
    } catch (err: any) {
      setAuthError(err.message);
    }
  };

  const handleVerifyEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    try {
      const data = await apiCall('/api/auth/verify-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: verifyTokenInput })
      });
      setAuthSuccess(data.message);
      setTimeout(() => setAuthMode('login'), 2000);
    } catch (err: any) {
      setAuthError(err.message);
    }
  };

  const handleLogout = () => {
    setToken(null);
    setUser(null);
    setActiveTrip(null);
    localStorage.removeItem('stormtrack_token');
    localStorage.removeItem('stormtrack_user');
  };

  const analyzeRoutes = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsAnalyzing(true);
    try {
      const res = await fetch('/api/routes/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({
          origin,
          destination,
          departure_time: departureTime,
          truck_load: cargoWeight,
          checkpoint_interval: checkpointInterval
        })
      });
      const data = await res.json();
      if (res.ok) {
        setAnalyzedRoutesData(data);
        setSelectedRouteIndex(0);
        setActiveTab('planner');
      }
    } catch (e) {
      console.error(e);
    } finally {
      setIsAnalyzing(false);
    }
  };

  const startTrip = async () => {
    if (!analyzedRoutesData || !analyzedRoutesData.routes[selectedRouteIndex]) return;
    const selectedRoute = analyzedRoutesData.routes[selectedRouteIndex];

    try {
      const res = await fetch('/api/trips/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({
          origin: analyzedRoutesData.origin,
          destination: analyzedRoutesData.destination,
          departure_time: departureTime,
          truck_load: cargoWeight,
          selected_route_index: selectedRouteIndex,
          route_data: selectedRoute,
          checkpoints: selectedRoute.checkpoints
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to start trip');

      await fetchActiveTrip();
      await fetchNotifications();
      setActiveTab('trip');
      setGpsConsent(true);
      setGpsStatus('active');
    } catch (err: any) {
      alert(err.message);
    }
  };

  const pauseTrip = async () => {
    if (!activeTrip) return;
    await fetch('/api/trips/pause', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
      body: JSON.stringify({ trip_id: activeTrip.id })
    });
    fetchActiveTrip();
  };

  const resumeTrip = async () => {
    if (!activeTrip) return;
    await fetch('/api/trips/resume', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
      body: JSON.stringify({ trip_id: activeTrip.id })
    });
    fetchActiveTrip();
  };

  const endTrip = async () => {
    if (!activeTrip) return;
    await fetch('/api/trips/end', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
      body: JSON.stringify({ trip_id: activeTrip.id })
    });
    setActiveTrip(null);
    setGpsStatus('inactive');
    fetchTripHistory();
    fetchNotifications();
    setActiveTab('dashboard');
  };

  // If not logged in, show Auth Screen
  if (!token || !user) {
    return (
      <div className="min-h-screen bg-[#0a0f1d] text-slate-100 flex flex-col justify-center items-center p-4 font-sans relative overflow-hidden">
        {/* Background glow effects */}
        <div className="absolute top-1/4 left-1/4 w-96 h-96 bg-[#00f2fe]/10 rounded-full blur-3xl pointer-events-none"></div>
        <div className="absolute bottom-1/4 right-1/4 w-96 h-96 bg-blue-600/10 rounded-full blur-3xl pointer-events-none"></div>

        <div className="max-w-md w-full bg-slate-900/80 backdrop-blur-xl border border-slate-800 rounded-2xl p-8 shadow-2xl relative z-10">
          <div className="flex items-center justify-center gap-3 mb-6">
            <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-[#00f2fe] to-blue-600 flex items-center justify-center shadow-lg shadow-[#00f2fe]/20">
              <Truck className="w-7 h-7 text-[#0a0f1d]" />
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-white">STORMTRACK AI</h1>
              <p className="text-xs text-[#00f2fe] font-medium tracking-wide">Smart Routes. Real-Time Awareness.</p>
            </div>
          </div>

          {authError && (
            <div className="mb-4 p-3 bg-red-950/60 border border-red-800/80 rounded-xl text-red-200 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-red-400" />
              <span>{authError}</span>
            </div>
          )}

          {authSuccess && (
            <div className="mb-4 p-3 bg-emerald-950/60 border border-emerald-800/80 rounded-xl text-emerald-200 text-xs flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
              <span>{authSuccess}</span>
            </div>
          )}

          {authMode === 'login' && (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Email Address</label>
                <div className="relative">
                  <Mail className="absolute left-3 top-3 w-4 h-4 text-slate-500" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 pl-10 text-sm text-slate-100 focus:outline-none focus:border-[#00f2fe] transition-colors"
                    placeholder="driver@logistics.com"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Password</label>
                <div className="relative">
                  <Lock className="absolute left-3 top-3 w-4 h-4 text-slate-500" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 pl-10 pr-10 text-sm text-slate-100 focus:outline-none focus:border-[#00f2fe] transition-colors"
                    placeholder="••••••••"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-3 text-slate-500 hover:text-slate-300"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
              <button
                type="submit"
                className="w-full py-3 bg-gradient-to-r from-[#00f2fe] to-blue-600 hover:from-[#00d8e4] hover:to-blue-500 text-[#0a0f1d] font-semibold rounded-xl text-sm transition-all shadow-lg shadow-[#00f2fe]/20"
              >
                Sign In to Driver Portal
              </button>
              <div className="flex items-center justify-between text-xs pt-2 text-slate-400">
                <button type="button" onClick={() => setAuthMode('register')} className="hover:text-[#00f2fe] transition-colors">
                  Create Driver Account
                </button>
                <button type="button" onClick={() => setAuthMode('forgot')} className="hover:text-slate-300 transition-colors">
                  Forgot Password?
                </button>
              </div>
            </form>
          )}

          {authMode === 'register' && (
            <form onSubmit={handleRegister} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-[#00f2fe]"
                  placeholder="John Miller"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Email Address</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-[#00f2fe]"
                  placeholder="driver@logistics.com"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Password</label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-[#00f2fe]"
                  placeholder="••••••••"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Truck Reg Number</label>
                  <input
                    type="text"
                    required
                    value={truckReg}
                    onChange={(e) => setTruckReg(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-[#00f2fe]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Capacity (lbs)</label>
                  <input
                    type="number"
                    required
                    value={truckCapacity}
                    onChange={(e) => setTruckCapacity(Number(e.target.value))}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-[#00f2fe]"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Default Cargo Weight (lbs)</label>
                <input
                  type="number"
                  required
                  value={defaultLoad}
                  onChange={(e) => setDefaultLoad(Number(e.target.value))}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-[#00f2fe]"
                />
              </div>
              <button
                type="submit"
                className="w-full py-3 bg-gradient-to-r from-[#00f2fe] to-blue-600 text-[#0a0f1d] font-semibold rounded-xl text-sm transition-all shadow-lg shadow-[#00f2fe]/20 mt-2"
              >
                Register Driver Profile
              </button>
              <div className="text-center pt-2">
                <button type="button" onClick={() => setAuthMode('login')} className="text-xs text-slate-400 hover:text-[#00f2fe]">
                  Already have an account? Sign In
                </button>
              </div>
            </form>
          )}

          {authMode === 'verify' && (
            <form onSubmit={handleVerifyEmail} className="space-y-4">
              <p className="text-xs text-slate-400">
                Please enter your email verification token below to activate your driver account and unlock active trip safety features.
              </p>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Verification Token</label>
                <input
                  type="text"
                  required
                  value={verifyTokenInput}
                  onChange={(e) => setVerifyTokenInput(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-sm text-slate-100 focus:outline-none focus:border-[#00f2fe]"
                />
              </div>
              <button
                type="submit"
                className="w-full py-3 bg-gradient-to-r from-[#00f2fe] to-blue-600 text-[#0a0f1d] font-semibold rounded-xl text-sm transition-all"
              >
                Verify Email Address
              </button>
              <div className="text-center">
                <button type="button" onClick={() => setAuthMode('login')} className="text-xs text-slate-400 hover:text-[#00f2fe]">
                  Back to Sign In
                </button>
              </div>
            </form>
          )}

          {authMode === 'forgot' && (
            <div className="space-y-4">
              <p className="text-xs text-slate-400">Enter your email address to receive password reset instructions.</p>
              <input
                type="email"
                placeholder="driver@logistics.com"
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-sm text-slate-100 focus:outline-none focus:border-[#00f2fe]"
              />
              <button
                onClick={() => { alert('Password reset link simulated.'); setAuthMode('login'); }}
                className="w-full py-3 bg-gradient-to-r from-[#00f2fe] to-blue-600 text-[#0a0f1d] font-semibold rounded-xl text-sm"
              >
                Send Reset Instructions
              </button>
              <div className="text-center">
                <button type="button" onClick={() => setAuthMode('login')} className="text-xs text-slate-400 hover:text-[#00f2fe]">
                  Back to Sign In
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0a0f1d] text-slate-100 flex flex-col font-sans">
      {/* Top Bar Contract */}
      <header className="flex items-center justify-between gap-8 px-6 py-4 border-b border-slate-800 bg-slate-950/60 backdrop-blur-md sticky top-0 z-50">
        {/* Zone 1: Wordmark */}
        <div className="flex items-center gap-3 whitespace-nowrap shrink-0">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#00f2fe] to-blue-600 flex items-center justify-center shadow-md shadow-[#00f2fe]/20">
            <Truck className="w-5 h-5 text-[#0a0f1d]" />
          </div>
          <div>
            <span className="text-base font-bold tracking-tight text-white">STORMTRACK AI</span>
            <span className="hidden sm:inline-block ml-2 text-xs text-[#00f2fe] font-medium">Enterprise Fleet Safety</span>
          </div>
        </div>

        {/* Zone 2: 4-5 Navigation Links */}
        <nav className="hidden lg:flex items-center gap-6 text-sm font-medium text-slate-400">
          <button onClick={() => setActiveTab('dashboard')} className={`hover:text-slate-100 transition-colors whitespace-nowrap shrink-0 ${activeTab === 'dashboard' ? 'text-[#00f2fe] font-semibold' : ''}`}>
            Dashboard
          </button>
          <button onClick={() => setActiveTab('planner')} className={`hover:text-slate-100 transition-colors whitespace-nowrap shrink-0 ${activeTab === 'planner' ? 'text-[#00f2fe] font-semibold' : ''}`}>
            Route Planner
          </button>
          <button onClick={() => setActiveTab('trip')} className={`hover:text-slate-100 transition-colors whitespace-nowrap shrink-0 ${activeTab === 'trip' ? 'text-[#00f2fe] font-semibold' : ''}`}>
            Active Trip
            {activeTrip && <span className="ml-1.5 inline-block w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>}
          </button>
          <button onClick={() => setActiveTab('heatmap')} className={`hover:text-slate-100 transition-colors whitespace-nowrap shrink-0 ${activeTab === 'heatmap' ? 'text-[#00f2fe] font-semibold' : ''}`}>
            Weather Heatmap
          </button>
          <button onClick={() => setActiveTab('history')} className={`hover:text-slate-100 transition-colors whitespace-nowrap shrink-0 ${activeTab === 'history' ? 'text-[#00f2fe] font-semibold' : ''}`}>
            Trip History
          </button>
        </nav>

        {/* Zone 3: 1 Primary Action / User Profile & Logout */}
        <div className="flex items-center gap-4 shrink-0">
          <div className="flex items-center gap-2 bg-slate-900 border border-slate-800 rounded-xl px-3 py-1.5">
            <div className="w-7 h-7 rounded-lg bg-blue-600/30 text-[#00f2fe] flex items-center justify-center font-bold text-xs">
              {user.full_name?.charAt(0) || 'D'}
            </div>
            <div className="hidden sm:block text-left">
              <div className="text-xs font-semibold text-white truncate max-w-[120px]">{user.full_name}</div>
              <div className="text-[10px] text-slate-400">{user.truck_reg || 'Truck'}</div>
            </div>
          </div>
          <button
            onClick={() => setActiveTab('profile')}
            className={`p-2 rounded-xl border border-slate-800 hover:border-slate-700 transition-colors ${activeTab === 'profile' ? 'bg-slate-800 text-[#00f2fe]' : 'bg-slate-900 text-slate-400 hover:text-slate-200'}`}
            title="Driver Profile"
          >
            <User className="w-4 h-4" />
          </button>
          <button
            onClick={handleLogout}
            className="p-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-400 hover:text-red-400 hover:border-red-900/50 transition-colors"
            title="Sign Out"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Mobile Nav Bar */}
      <div className="flex lg:hidden overflow-x-auto bg-slate-950/80 border-b border-slate-800 px-4 py-2 gap-4 text-xs font-medium">
        <button onClick={() => setActiveTab('dashboard')} className={activeTab === 'dashboard' ? 'text-[#00f2fe]' : 'text-slate-400'}>Dashboard</button>
        <button onClick={() => setActiveTab('planner')} className={activeTab === 'planner' ? 'text-[#00f2fe]' : 'text-slate-400'}>Planner</button>
        <button onClick={() => setActiveTab('trip')} className={activeTab === 'trip' ? 'text-[#00f2fe]' : 'text-slate-400'}>Active Trip</button>
        <button onClick={() => setActiveTab('heatmap')} className={activeTab === 'heatmap' ? 'text-[#00f2fe]' : 'text-slate-400'}>Heatmap</button>
        <button onClick={() => setActiveTab('history')} className={activeTab === 'history' ? 'text-[#00f2fe]' : 'text-slate-400'}>History</button>
        <button onClick={() => setActiveTab('profile')} className={activeTab === 'profile' ? 'text-[#00f2fe]' : 'text-slate-400'}>Profile</button>
      </div>

      {/* Main Content Viewport */}
      <main className="flex-1 p-6 max-w-7xl w-full mx-auto space-y-6">

        {/* Unverified Email Warning Banner */}
        {user.email_verified === 0 && (
          <div className="bg-amber-950/50 border border-amber-800/80 rounded-2xl p-4 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <ShieldAlert className="w-6 h-6 text-amber-400 shrink-0" />
              <div>
                <h4 className="text-sm font-semibold text-amber-200">Email Verification Pending</h4>
                <p className="text-xs text-amber-300/80">Your driver account is unverified. Verified email status is mandatory to start active trips and safety tracking.</p>
              </div>
            </div>
            <button
              onClick={() => {
                fetch('/api/auth/resend-verification', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ email: user.email })
                }).then(res => res.json()).then(d => alert(d.verifyToken ? `Verification Token (demo): ${d.verifyToken}` : d.message));
              }}
              className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold rounded-xl text-xs whitespace-nowrap transition-colors"
            >
              Resend Verification
            </button>
          </div>
        )}

        {/* DASHBOARD TAB */}
        {activeTab === 'dashboard' && (
          <div className="space-y-6">
            <div>
              <h2 className="text-2xl font-bold tracking-tight text-white">Welcome back, {user.full_name}</h2>
              <p className="text-sm text-slate-400">Monitor your current route risk, upcoming weather hazards, and GPS tracking status.</p>
            </div>

            {/* KPI Cards Grid */}
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5">
                <div className="flex items-center justify-between text-slate-400 mb-2">
                  <span className="text-xs font-medium">Active Trip Status</span>
                  <Activity className="w-4 h-4 text-[#00f2fe]" />
                </div>
                <div className="text-xl font-bold text-white mb-1">
                  {activeTrip ? (activeTrip.status === 'ACTIVE' ? 'Trip in Progress' : 'Trip Paused') : 'No Active Trip'}
                </div>
                <div className="text-xs text-slate-400">
                  {activeTrip ? `${activeTrip.origin} → ${activeTrip.destination}` : 'Ready for dispatch'}
                </div>
              </div>

              <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5">
                <div className="flex items-center justify-between text-slate-400 mb-2">
                  <span className="text-xs font-medium">GPS Tracking Connection</span>
                  <Navigation className="w-4 h-4 text-emerald-400" />
                </div>
                <div className="text-xl font-bold text-white mb-1">
                  {gpsStatus === 'active' ? 'Active & Connected' : 'Standby'}
                </div>
                <div className="text-xs text-slate-400">
                  {gpsStatus === 'active' ? 'High precision watchPosition' : 'Location permission ready'}
                </div>
              </div>

              <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5">
                <div className="flex items-center justify-between text-slate-400 mb-2">
                  <span className="text-xs font-medium">Current Cargo Load</span>
                  <Truck className="w-4 h-4 text-blue-400" />
                </div>
                <div className="text-xl font-bold text-white mb-1 font-mono tabular-nums">
                  {cargoWeight.toLocaleString()} lbs
                </div>
                <div className="text-xs text-slate-400">
                  Capacity: {user.truck_capacity?.toLocaleString()} lbs ({Math.round((cargoWeight / user.truck_capacity) * 100)}%)
                </div>
              </div>

              <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5">
                <div className="flex items-center justify-between text-slate-400 mb-2">
                  <span className="text-xs font-medium">Unread Safety Alerts</span>
                  <Bell className="w-4 h-4 text-amber-400" />
                </div>
                <div className="text-xl font-bold text-white mb-1 font-mono tabular-nums">
                  {notifications.filter(n => !n.read).length}
                </div>
                <div className="text-xs text-slate-400">
                  Proactive hazard warnings
                </div>
              </div>
            </div>

            {/* Main Action & Quick Planner Panel */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Quick Route Planner Widget */}
              <div className="lg:col-span-2 bg-slate-900/80 border border-slate-800 rounded-2xl p-6 flex flex-col justify-between">
                <div>
                  <h3 className="text-lg font-bold text-white mb-1">Intelligent Route Planner</h3>
                  <p className="text-xs text-slate-400 mb-4">Plan a safe truck journey with automated checkpoint weather sampling and truck-load risk rules.</p>

                  <form onSubmit={analyzeRoutes} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1">Origin Hub</label>
                      <input
                        type="text"
                        required
                        value={origin}
                        onChange={(e) => setOrigin(e.target.value)}
                        className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-slate-100"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1">Destination Hub</label>
                      <input
                        type="text"
                        required
                        value={destination}
                        onChange={(e) => setDestination(e.target.value)}
                        className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-slate-100"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1">Departure Date & Time</label>
                      <input
                        type="datetime-local"
                        required
                        value={departureTime}
                        onChange={(e) => setDepartureTime(e.target.value)}
                        className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-slate-100"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1">Current Cargo Weight (lbs)</label>
                      <input
                        type="number"
                        required
                        value={cargoWeight}
                        onChange={(e) => setCargoWeight(Number(e.target.value))}
                        className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-slate-100 font-mono tabular-nums"
                      />
                    </div>
                  </form>
                </div>

                <div className="pt-6 mt-6 border-t border-slate-800 flex items-center justify-between">
                  <div className="text-xs text-slate-400">
                    Checkpoint Sampling Interval: <span className="text-[#00f2fe] font-semibold">{checkpointInterval} miles</span>
                  </div>
                  <button
                    onClick={analyzeRoutes}
                    disabled={isAnalyzing}
                    className="px-6 py-3 bg-gradient-to-r from-[#00f2fe] to-blue-600 text-[#0a0f1d] font-semibold rounded-xl text-sm transition-all shadow-lg shadow-[#00f2fe]/20 flex items-center gap-2"
                  >
                    {isAnalyzing ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Navigation className="w-4 h-4" />}
                    {isAnalyzing ? 'Analyzing Weather & Routes...' : 'Generate Route Alternatives'}
                  </button>
                </div>
              </div>

              {/* Notification Center Widget */}
              <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-6 flex flex-col">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-base font-bold text-white">Recent Safety Alerts</h3>
                  <span className="text-xs text-slate-400 font-mono">{notifications.length} total</span>
                </div>
                <div className="flex-1 overflow-y-auto space-y-3 max-h-[320px]">
                  {notifications.length === 0 ? (
                    <div className="text-center py-8 text-slate-500 text-xs">No notifications yet. Start a trip to receive weather warnings.</div>
                  ) : (
                    notifications.map((n) => (
                      <div key={n.id} className={`p-3 rounded-xl border text-xs ${n.severity === 'SEVERE' || n.severity === 'NO_TRAVEL' ? 'bg-red-950/30 border-red-900/60' : 'bg-slate-950/60 border-slate-800'}`}>
                        <div className="flex items-center justify-between mb-1">
                          <span className="font-semibold text-white">{n.title}</span>
                          <span className="text-[10px] text-slate-400 font-mono">{new Date(n.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                        </div>
                        <p className="text-slate-300 leading-relaxed">{n.description}</p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ROUTE PLANNER & ALTERNATIVES TAB */}
        {activeTab === 'planner' && (
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-2xl font-bold tracking-tight text-white">Route Alternatives & Risk Analysis</h2>
                <p className="text-sm text-slate-400">Showing OSRM route alternatives ranked by severe weather miles, high-risk miles, and average risk score.</p>
              </div>
              <button
                onClick={() => setActiveTab('dashboard')}
                className="px-4 py-2 bg-slate-900 border border-slate-800 rounded-xl text-xs font-medium text-slate-300 hover:text-white"
              >
                Modify Search Parameters
              </button>
            </div>

            {!analyzedRoutesData ? (
              <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-12 text-center">
                <p className="text-slate-400 text-sm mb-4">No routes analyzed yet. Please use the Route Planner on the dashboard.</p>
                <button
                  onClick={() => setActiveTab('dashboard')}
                  className="px-6 py-3 bg-[#00f2fe] text-[#0a0f1d] font-semibold rounded-xl text-sm"
                >
                  Go to Route Planner
                </button>
              </div>
            ) : (
              <div className="space-y-6">
                <div className="p-4 bg-blue-950/30 border border-blue-800/60 rounded-2xl text-xs text-blue-200">
                  <span className="font-semibold">Recommendation Engine: </span> {analyzedRoutesData.recommendation_reason}
                </div>

                {/* Routes Grid */}
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                  {analyzedRoutesData.routes.map((route: any, idx: number) => (
                    <div
                      key={route.id}
                      onClick={() => setSelectedRouteIndex(idx)}
                      className={`bg-slate-900/80 border rounded-2xl p-6 cursor-pointer transition-all flex flex-col justify-between ${selectedRouteIndex === idx ? 'border-[#00f2fe] shadow-lg shadow-[#00f2fe]/10 bg-slate-900' : 'border-slate-800 hover:border-slate-700'}`}
                    >
                      <div>
                        <div className="flex items-center justify-between mb-3">
                          <span className={`text-xs px-2.5 py-1 rounded-lg font-semibold ${idx === 0 ? 'bg-[#00f2fe]/20 text-[#00f2fe]' : 'bg-slate-800 text-slate-300'}`}>
                            Rank #{idx + 1} {idx === 0 ? '(Recommended)' : ''}
                          </span>
                          <span className="text-xs font-mono text-slate-400">{route.distance_miles} miles</span>
                        </div>

                        <h3 className="text-lg font-bold text-white mb-2">{route.name}</h3>
                        <p className="text-xs text-slate-400 mb-4">{route.summary}</p>

                        <div className="space-y-2 text-xs border-t border-slate-800 pt-4">
                          <div className="flex justify-between">
                            <span className="text-slate-400">Estimated Duration:</span>
                            <span className="font-mono text-white">{Math.floor(route.duration_mins / 60)}h {route.duration_mins % 60}m</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-slate-400">Severe Weather Miles:</span>
                            <span className={`font-mono font-semibold ${route.severe_miles > 0 ? 'text-red-400' : 'text-emerald-400'}`}>{route.severe_miles} mi</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-slate-400">High Risk Miles:</span>
                            <span className={`font-mono font-semibold ${route.high_miles > 0 ? 'text-amber-400' : 'text-emerald-400'}`}>{route.high_miles} mi</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-slate-400">Average Risk Score:</span>
                            <span className="font-mono text-white">{route.avg_risk_score} / 5.0</span>
                          </div>
                        </div>
                      </div>

                      <div className="pt-6 mt-6 border-t border-slate-800 flex items-center justify-between">
                        <span className="text-xs text-slate-400 font-mono">{route.checkpoints.length} Checkpoints</span>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedRouteIndex(idx);
                            startTrip();
                          }}
                          disabled={route.has_no_travel}
                          className={`px-4 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all ${route.has_no_travel ? 'bg-slate-800 text-slate-500 cursor-not-allowed' : 'bg-gradient-to-r from-[#00f2fe] to-blue-600 text-[#0a0f1d] shadow-md shadow-[#00f2fe]/20 hover:from-[#00d8e4]'}`}
                        >
                          <Play className="w-3.5 h-3.5" />
                          {route.has_no_travel ? 'No Travel Condition' : 'Start This Trip'}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Selected Route Checkpoints Table */}
                <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-6">
                  <h3 className="text-base font-bold text-white mb-4">Route Checkpoints & Weather Analysis ({analyzedRoutesData.routes[selectedRouteIndex]?.name})</h3>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-800 text-slate-400">
                          <th className="pb-3 font-semibold">Distance</th>
                          <th className="pb-3 font-semibold">Est. Arrival</th>
                          <th className="pb-3 font-semibold">Wind</th>
                          <th className="pb-3 font-semibold">Rain</th>
                          <th className="pb-3 font-semibold">Snow</th>
                          <th className="pb-3 font-semibold">Base Risk</th>
                          <th className="pb-3 font-semibold">Final Risk (Load-Adjusted)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/60 font-mono">
                        {analyzedRoutesData.routes[selectedRouteIndex]?.checkpoints.map((cp: any, cIdx: number) => (
                          <tr key={cIdx} className="hover:bg-slate-800/30">
                            <td className="py-3 text-white font-semibold">{cp.distance_from_origin} mi</td>
                            <td className="py-3 text-slate-300">{new Date(cp.estimated_arrival).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</td>
                            <td className="py-3 text-slate-300">{cp.weather.wind_mph} mph</td>
                            <td className="py-3 text-slate-300">{cp.weather.rain_in_h} in/h</td>
                            <td className="py-3 text-slate-300">{cp.weather.snow_in_h} in/h</td>
                            <td className="py-3">
                              <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${cp.base_risk === 'SEVERE' || cp.base_risk.includes('NO') ? 'bg-red-950 text-red-300' : cp.base_risk === 'HIGH' ? 'bg-amber-950 text-amber-300' : 'bg-emerald-950 text-emerald-300'}`}>
                                {cp.base_risk}
                              </span>
                            </td>
                            <td className="py-3">
                              <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${cp.final_risk === 'SEVERE' || cp.final_risk.includes('NO') ? 'bg-red-950 text-red-300' : cp.final_risk === 'HIGH' ? 'bg-amber-950 text-amber-300' : 'bg-emerald-950 text-emerald-300'}`}>
                                {cp.final_risk}
                              </span>
                              {cp.load_warning && <span className="ml-2 text-[10px] text-amber-400 block">{cp.load_warning}</span>}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ACTIVE TRIP & LIVE GPS TRACKING TAB */}
        {activeTab === 'trip' && (
          <div className="space-y-6">
            {!activeTrip ? (
              <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-12 text-center space-y-4">
                <Truck className="w-12 h-12 text-slate-600 mx-auto" />
                <h3 className="text-xl font-bold text-white">No Active Trip Found</h3>
                <p className="text-sm text-slate-400 max-w-md mx-auto">Plan a route and start a trip to enable live GPS tracking, weather hazard monitoring, and proactive safety alerts.</p>
                <button
                  onClick={() => setActiveTab('planner')}
                  className="px-6 py-3 bg-[#00f2fe] text-[#0a0f1d] font-semibold rounded-xl text-sm"
                >
                  Go to Route Planner
                </button>
              </div>
            ) : (
              <div className="space-y-6">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-slate-900/80 border border-slate-800 rounded-2xl p-6">
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse"></span>
                      <span className="text-xs font-semibold text-emerald-400 uppercase tracking-wider">Live Trip Monitoring Active</span>
                    </div>
                    <h2 className="text-2xl font-bold text-white">{activeTrip.origin} → {activeTrip.destination}</h2>
                    <p className="text-xs text-slate-400">Truck Load: <span className="text-white font-mono">{activeTrip.truck_load.toLocaleString()} lbs</span> | Started: {new Date(activeTrip.started_at).toLocaleTimeString()}</p>
                  </div>

                  <div className="flex items-center gap-3">
                    {activeTrip.status === 'ACTIVE' ? (
                      <button
                        onClick={pauseTrip}
                        className="px-4 py-2.5 bg-amber-600/20 border border-amber-600 text-amber-300 hover:bg-amber-600/30 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors"
                      >
                        <Pause className="w-4 h-4" /> Pause Trip
                      </button>
                    ) : (
                      <button
                        onClick={resumeTrip}
                        className="px-4 py-2.5 bg-emerald-600/20 border border-emerald-600 text-emerald-300 hover:bg-emerald-600/30 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors"
                      >
                        <Play className="w-4 h-4" /> Resume Trip
                      </button>
                    )}
                    <button
                      onClick={endTrip}
                      className="px-4 py-2.5 bg-red-600/20 border border-red-600 text-red-300 hover:bg-red-600/30 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors"
                    >
                      <Square className="w-4 h-4" /> End Trip
                    </button>
                  </div>
                </div>

                {/* Map & Live Tracking Viewport */}
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                  <div className="lg:col-span-2 bg-slate-900/80 border border-slate-800 rounded-2xl overflow-hidden h-[450px] relative">
                    <MapContainer
                      center={[currentLocation.lat, currentLocation.lng]}
                      zoom={7}
                      style={{ width: '100%', height: '100%', background: '#0a0f1d' }}
                    >
                      <TileLayer
                        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                      />
                      <Marker position={[currentLocation.lat, currentLocation.lng]} icon={truckIcon}>
                        <Popup>
                          <div className="text-slate-900 font-sans">
                            <strong>Current Truck Position</strong><br />
                            Lat: {currentLocation.lat.toFixed(4)}, Lng: {currentLocation.lng.toFixed(4)}<br />
                            Status: {activeTrip.status}
                          </div>
                        </Popup>
                      </Marker>
                      {activeTrip.checkpoints && activeTrip.checkpoints.map((cp: any, idx: number) => (
                        <Marker key={idx} position={[cp.lat, cp.lng]}>
                          <Popup>
                            <div className="text-slate-950 font-sans text-xs">
                              <strong>Checkpoint {idx + 1}</strong> ({cp.distance_from_origin} mi)<br />
                              Wind: {cp.weather_data?.wind_mph || 15} mph<br />
                              Risk: <strong>{cp.final_risk}</strong>
                            </div>
                          </Popup>
                        </Marker>
                      ))}
                    </MapContainer>
                  </div>

                  {/* Active Trip Telemetry & Weather Hazards */}
                  <div className="space-y-4">
                    <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5">
                      <h3 className="text-sm font-bold text-white mb-3">GPS Telemetry & Status</h3>
                      <div className="space-y-3 text-xs font-mono">
                        <div className="flex justify-between">
                          <span className="text-slate-400">Connection Status:</span>
                          <span className="text-emerald-400 font-semibold">{gpsStatus.toUpperCase()}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-400">Current Latitude:</span>
                          <span className="text-white">{currentLocation.lat.toFixed(5)}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-400">Current Longitude:</span>
                          <span className="text-white">{currentLocation.lng.toFixed(5)}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-400">Last Fix Update:</span>
                          <span className="text-white">{new Date().toLocaleTimeString()}</span>
                        </div>
                      </div>
                    </div>

                    <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5">
                      <h3 className="text-sm font-bold text-white mb-3">Upcoming Checkpoint Hazards</h3>
                      <div className="space-y-3 max-h-[220px] overflow-y-auto">
                        {activeTrip.checkpoints?.slice(0, 3).map((cp: any, idx: number) => (
                          <div key={idx} className="p-3 bg-slate-950/60 border border-slate-800 rounded-xl text-xs space-y-1">
                            <div className="flex justify-between">
                              <span className="font-semibold text-white">Checkpoint @ {cp.distance_from_origin} mi</span>
                              <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${cp.final_risk === 'SEVERE' || cp.final_risk.includes('NO') ? 'bg-red-950 text-red-300' : 'bg-emerald-950 text-emerald-300'}`}>
                                {cp.final_risk}
                              </span>
                            </div>
                            <div className="text-slate-400 text-[11px]">
                              Wind: {cp.weather_data?.wind_mph} mph | Rain: {cp.weather_data?.rain_in_h} in/h
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* WEATHER HEATMAP & FORECAST SLIDER TAB */}
        {activeTab === 'heatmap' && (
          <div className="space-y-6">
            <div>
              <h2 className="text-2xl font-bold tracking-tight text-white">Weather Heatmap & 48-Hour Forecast Slider</h2>
              <p className="text-sm text-slate-400">Explore forecasted wind, rainfall, snowfall, and combined risk across the trip corridor over the next 48 hours.</p>
            </div>

            <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-6 space-y-6">
              {/* Forecast Slider & Controls */}
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="flex items-center gap-2">
                  <Sliders className="w-5 h-5 text-[#00f2fe]" />
                  <span className="text-sm font-semibold text-white">Forecast Hour: +{forecastHour} Hours</span>
                </div>

                <div className="flex items-center gap-2">
                  <button onClick={() => setHeatmapLayer('risk')} className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors ${heatmapLayer === 'risk' ? 'bg-[#00f2fe] text-[#0a0f1d]' : 'bg-slate-800 text-slate-300'}`}>Combined Risk</button>
                  <button onClick={() => setHeatmapLayer('wind')} className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors ${heatmapLayer === 'wind' ? 'bg-[#00f2fe] text-[#0a0f1d]' : 'bg-slate-800 text-slate-300'}`}>Wind Speed</button>
                  <button onClick={() => setHeatmapLayer('rain')} className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors ${heatmapLayer === 'rain' ? 'bg-[#00f2fe] text-[#0a0f1d]' : 'bg-slate-800 text-slate-300'}`}>Rainfall</button>
                  <button onClick={() => setHeatmapLayer('snow')} className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors ${heatmapLayer === 'snow' ? 'bg-[#00f2fe] text-[#0a0f1d]' : 'bg-slate-800 text-slate-300'}`}>Snowfall</button>
                </div>
              </div>

              <input
                type="range"
                min="0"
                max="48"
                step="1"
                value={forecastHour}
                onChange={(e) => setForecastHour(Number(e.target.value))}
                className="w-full accent-[#00f2fe] cursor-pointer"
              />

              <div className="flex justify-between text-xs text-slate-400 font-mono">
                <span>Now (+0h)</span>
                <span>+12h</span>
                <span>+24h</span>
                <span>+36h</span>
                <span>+48h</span>
              </div>

              {/* Heatmap Map / Visualizer */}
              <div className="h-[400px] rounded-2xl overflow-hidden border border-slate-800 relative">
                <MapContainer
                  center={[38.5816, -121.4944]}
                  zoom={6}
                  style={{ width: '100%', height: '100%', background: '#0a0f1d' }}
                >
                  <TileLayer
                    attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                    url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                  />
                  {/* Sample heatmap coordinate markers */}
                  {[
                    { lat: 37.7749, lng: -122.4194, name: 'San Francisco (Origin)' },
                    { lat: 38.5816, lng: -121.4944, name: 'Sacramento Checkpoint' },
                    { lat: 39.5296, lng: -119.8138, name: 'Reno Checkpoint' },
                    { lat: 40.7608, lng: -111.8910, name: 'Salt Lake City (Destination)' }
                  ].map((pt, idx) => (
                    <Marker key={idx} position={[pt.lat, pt.lng]}>
                      <Popup>
                        <div className="text-slate-950 font-sans text-xs">
                          <strong>{pt.name}</strong><br />
                          Forecast Hour: +{forecastHour}h<br />
                          Layer: {heatmapLayer.toUpperCase()}
                        </div>
                      </Popup>
                    </Marker>
                  ))}
                </MapContainer>
              </div>
            </div>
          </div>
        )}

        {/* TRIP HISTORY TAB */}
        {activeTab === 'history' && (
          <div className="space-y-6">
            <div>
              <h2 className="text-2xl font-bold tracking-tight text-white">Completed & Historical Trips</h2>
              <p className="text-sm text-slate-400">Review your past journeys, total distance, weather risk summaries, and alert counts.</p>
            </div>

            <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-6">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400">
                      <th className="pb-3 font-semibold">ID</th>
                      <th className="pb-3 font-semibold">Route</th>
                      <th className="pb-3 font-semibold">Truck Load</th>
                      <th className="pb-3 font-semibold">Distance</th>
                      <th className="pb-3 font-semibold">Status</th>
                      <th className="pb-3 font-semibold">Started</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60 font-mono">
                    {tripHistory.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="text-center py-8 text-slate-500">No trip history recorded yet.</td>
                      </tr>
                    ) : (
                      tripHistory.map((trip) => (
                        <tr key={trip.id} className="hover:bg-slate-800/30">
                          <td className="py-3 text-white">#{trip.id}</td>
                          <td className="py-3 text-slate-300 font-sans font-semibold">{trip.origin} → {trip.destination}</td>
                          <td className="py-3 text-slate-300">{trip.truck_load?.toLocaleString()} lbs</td>
                          <td className="py-3 text-slate-300">{trip.distance_miles || 320} mi</td>
                          <td className="py-3">
                            <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${trip.status === 'COMPLETED' ? 'bg-emerald-950 text-emerald-300' : 'bg-slate-800 text-slate-300'}`}>
                              {trip.status}
                            </span>
                          </td>
                          <td className="py-3 text-slate-400">{new Date(trip.created_at).toLocaleDateString()}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* DRIVER PROFILE TAB */}
        {activeTab === 'profile' && (
          <div className="space-y-6 max-w-2xl mx-auto">
            <div>
              <h2 className="text-2xl font-bold tracking-tight text-white">Driver Profile & Truck Information</h2>
              <p className="text-sm text-slate-400">Manage your credentials, truck registration, capacity, and default cargo weight.</p>
            </div>

            <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-6 space-y-4">
              <form onSubmit={async (e) => {
                e.preventDefault();
                try {
                  const res = await fetch('/api/driver/profile', {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
                    body: JSON.stringify({
                      full_name: user.full_name,
                      phone: user.phone,
                      truck_reg: user.truck_reg,
                      truck_capacity: user.truck_capacity,
                      default_load: user.default_load,
                      notification_prefs: user.notification_prefs
                    })
                  });
                  if (res.ok) alert('Profile updated successfully!');
                } catch (err) {
                  console.error(err);
                }
              }} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Full Name</label>
                  <input
                    type="text"
                    value={user.full_name || ''}
                    onChange={(e) => setUser({ ...user, full_name: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Email Address (Verified: {user.email_verified ? 'Yes' : 'No'})</label>
                  <input
                    type="email"
                    disabled
                    value={user.email || ''}
                    className="w-full bg-slate-950/50 border border-slate-800 rounded-xl px-3 py-2 text-sm text-slate-500 cursor-not-allowed"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Phone Number</label>
                  <input
                    type="text"
                    value={user.phone || ''}
                    onChange={(e) => setUser({ ...user, phone: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-slate-100"
                  />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">Truck Registration Number</label>
                    <input
                      type="text"
                      value={user.truck_reg || ''}
                      onChange={(e) => setUser({ ...user, truck_reg: e.target.value })}
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">Truck Capacity (lbs)</label>
                    <input
                      type="number"
                      value={user.truck_capacity || 45000}
                      onChange={(e) => setUser({ ...user, truck_capacity: Number(e.target.value) })}
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-slate-100 font-mono"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Default Cargo Weight (lbs)</label>
                  <input
                    type="number"
                    value={user.default_load || 35000}
                    onChange={(e) => setUser({ ...user, default_load: Number(e.target.value) })}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-slate-100 font-mono"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full py-3 bg-gradient-to-r from-[#00f2fe] to-blue-600 text-[#0a0f1d] font-semibold rounded-xl text-sm transition-all shadow-lg shadow-[#00f2fe]/20"
                >
                  Save Profile Changes
                </button>
              </form>
            </div>
          </div>
        )}

      </main>
    </div>
  );
}
