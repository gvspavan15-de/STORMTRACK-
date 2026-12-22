import express, { Request, Response, NextFunction } from 'express';
import Database from 'better-sqlite3';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import cors from 'cors';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json());
app.use(cors());

const JWT_SECRET = process.env.JWT_SECRET || 'stormtrack_secret_key_2026';
const PORT = process.env.PORT || 3000;

// Initialize SQLite DB
const dbFile = path.resolve(__dirname, 'stormtrack.db');
const db = new Database(dbFile);

// Create tables if not exist
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    full_name TEXT NOT NULL,
    phone TEXT,
    truck_reg TEXT,
    truck_capacity REAL DEFAULT 45000,
    default_load REAL DEFAULT 35000,
    notification_prefs TEXT,
    email_verified INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS email_verifications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    token TEXT NOT NULL,
    expires_at DATETIME NOT NULL,
    verified INTEGER DEFAULT 0,
    FOREIGN KEY(user_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS trips (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    origin TEXT NOT NULL,
    destination TEXT NOT NULL,
    departure_time TEXT NOT NULL,
    truck_load REAL NOT NULL,
    selected_route_index INTEGER DEFAULT 0,
    status TEXT DEFAULT 'PLANNED',
    distance_miles REAL,
    duration_mins REAL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    started_at DATETIME,
    ended_at DATETIME,
    FOREIGN KEY(user_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS checkpoints (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    trip_id INTEGER,
    route_index INTEGER,
    lat REAL,
    lng REAL,
    distance_from_origin REAL,
    estimated_arrival TEXT,
    weather_data TEXT,
    base_risk TEXT,
    final_risk TEXT,
    FOREIGN KEY(trip_id) REFERENCES trips(id)
  );

  CREATE TABLE IF NOT EXISTS location_updates (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    trip_id INTEGER,
    lat REAL,
    lng REAL,
    timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(user_id) REFERENCES users(id),
    FOREIGN KEY(trip_id) REFERENCES trips(id)
  );

  CREATE TABLE IF NOT EXISTS notifications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    trip_id INTEGER,
    category TEXT,
    severity TEXT,
    title TEXT,
    description TEXT,
    timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
    read INTEGER DEFAULT 0,
    FOREIGN KEY(user_id) REFERENCES users(id)
  );
`);

// Authentication Middleware
interface AuthRequest extends Request {
  user?: { id: number; email: string; email_verified: number };
}

const authenticateToken = (req: AuthRequest, res: Response, next: NextFunction) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'Access token required' });

  jwt.verify(token, JWT_SECRET, (err: any, user: any) => {
    if (err) return res.status(403).json({ error: 'Invalid or expired token' });
    req.user = user;
    next();
  });
};

// --- AUTH API ---

app.post('/api/auth/register', async (req: Request, res: Response) => {
  try {
    const { email, password, full_name, phone, truck_reg, truck_capacity, default_load, notification_prefs } = req.body;
    if (!email || !password || !full_name) {
      return res.status(400).json({ error: 'Email, password, and full name are required' });
    }

    const existing: any = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
    if (existing) {
      const passwordMatch = await bcrypt.compare(password, existing.password_hash);
      if (passwordMatch) {
        const token = jwt.sign({ id: existing.id, email: existing.email, email_verified: existing.email_verified }, JWT_SECRET, { expiresIn: '7d' });
        return res.json({
          message: 'Account already exists. Logged in successfully.',
          token,
          user: {
            id: existing.id,
            email: existing.email,
            full_name: existing.full_name,
            truck_reg: existing.truck_reg,
            truck_capacity: existing.truck_capacity,
            default_load: existing.default_load,
            email_verified: existing.email_verified,
            phone: existing.phone,
            notification_prefs: JSON.parse(existing.notification_prefs || '{}')
          }
        });
      } else {
        return res.status(400).json({ error: 'Email already registered with a different password. Please sign in.' });
      }
    }

    const salt = await bcrypt.genSalt(10);
    const password_hash = await bcrypt.hash(password, salt);
    const prefsJson = JSON.stringify(notification_prefs || { email: true, push: true, sms: false });

    const stmt = db.prepare(`
      INSERT INTO users (email, password_hash, full_name, phone, truck_reg, truck_capacity, default_load, notification_prefs, email_verified)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)
    `);
    const info = stmt.run(email, password_hash, full_name, phone || '', truck_reg || 'TRK-9921', truck_capacity || 45000, default_load || 35000, prefsJson);
    const userId = info.lastInsertRowid;

    // Generate Verification Token
    const verifyToken = Math.random().toString(36).substring(2) + Date.now().toString(36);
    const expiresAt = new Date(Date.now() + 24 * 3600 * 1000).toISOString();
    db.prepare('INSERT INTO email_verifications (user_id, token, expires_at, verified) VALUES (?, ?, ?, 0)').run(userId, verifyToken, expiresAt);

    // In a real system, send email here. We return verifyToken for demo convenience.
    res.status(201).json({
      message: 'Registration successful. Please verify your email.',
      userId,
      verifyToken // included for easy testing
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/auth/login', async (req: Request, res: Response) => {
  try {
    const { email, password } = req.body;
    const user: any = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
    if (!user || !(await bcrypt.compare(password, user.password_hash))) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const token = jwt.sign({ id: user.id, email: user.email, email_verified: user.email_verified }, JWT_SECRET, { expiresIn: '7d' });
    res.json({
      token,
      user: {
        id: user.id,
        email: user.email,
        full_name: user.full_name,
        truck_reg: user.truck_reg,
        truck_capacity: user.truck_capacity,
        default_load: user.default_load,
        email_verified: user.email_verified,
        phone: user.phone,
        notification_prefs: JSON.parse(user.notification_prefs || '{}')
      }
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/auth/verify-email', (req: Request, res: Response) => {
  const { token } = req.body;
  const record: any = db.prepare('SELECT * FROM email_verifications WHERE token = ? AND verified = 0').get(token);
  if (!record) {
    return res.status(400).json({ error: 'Invalid or expired verification token' });
  }

  db.prepare('UPDATE email_verifications SET verified = 1 WHERE id = ?').run(record.id);
  db.prepare('UPDATE users SET email_verified = 1 WHERE id = ?').run(record.user_id);

  res.json({ message: 'Email verified successfully! You can now start active trips.' });
});

app.post('/api/auth/resend-verification', (req: Request, res: Response) => {
  const { email } = req.body;
  const user: any = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (!user) return res.status(404).json({ error: 'User not found' });

  const verifyToken = Math.random().toString(36).substring(2) + Date.now().toString(36);
  const expiresAt = new Date(Date.now() + 24 * 3600 * 1000).toISOString();
  db.prepare('INSERT INTO email_verifications (user_id, token, expires_at, verified) VALUES (?, ?, ?, 0)').run(user.id, verifyToken, expiresAt);

  res.json({ message: 'Verification email sent', verifyToken });
});

app.post('/api/auth/forgot-password', (req: Request, res: Response) => {
  const { email } = req.body;
  const user: any = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (!user) return res.status(404).json({ error: 'Email not found' });

  const resetToken = Math.random().toString(36).substring(2) + Date.now().toString(36);
  res.json({ message: 'Password reset instructions sent', resetToken });
});

app.post('/api/auth/reset-password', async (req: Request, res: Response) => {
  const { email, password } = req.body;
  const salt = await bcrypt.genSalt(10);
  const password_hash = await bcrypt.hash(password, salt);
  db.prepare('UPDATE users SET password_hash = ? WHERE email = ?').run(password_hash, email);
  res.json({ message: 'Password updated successfully' });
});

// --- DRIVER PROFILE API ---

app.get('/api/driver/profile', authenticateToken, (req: AuthRequest, res: Response) => {
  const user: any = db.prepare('SELECT id, email, full_name, phone, truck_reg, truck_capacity, default_load, notification_prefs, email_verified, created_at FROM users WHERE id = ?').get(req.user?.id);
  if (!user) return res.status(404).json({ error: 'Driver not found' });

  user.notification_prefs = JSON.parse(user.notification_prefs || '{}');
  res.json(user);
});

app.put('/api/driver/profile', authenticateToken, (req: AuthRequest, res: Response) => {
  const { full_name, phone, truck_reg, truck_capacity, default_load, notification_prefs } = req.body;
  const prefsJson = JSON.stringify(notification_prefs || {});

  db.prepare(`
    UPDATE users SET full_name = ?, phone = ?, truck_reg = ?, truck_capacity = ?, default_load = ?, notification_prefs = ?
    WHERE id = ?
  `).run(full_name, phone, truck_reg, truck_capacity, default_load, prefsJson, req.user?.id);

  res.json({ message: 'Profile updated successfully' });
});

// --- WEATHER & RISK CALCULATION ENGINE (EXACT ASSESSMENT RULES) ---

function calculateRisk(wind: number, rain: number, snow: number, load: number) {
  let windRisk = 'LOW';
  if (wind >= 55) windRisk = 'NO TRAVEL';
  else if (wind >= 45) windRisk = 'SEVERE';
  else if (wind >= 35) windRisk = 'HIGH';
  else if (wind >= 25) windRisk = 'MODERATE';

  let rainRisk = 'LOW';
  if (rain > 1.00) rainRisk = 'NO TRAVEL';
  else if (rain >= 0.50) rainRisk = 'SEVERE';
  else if (rain >= 0.25) rainRisk = 'HIGH';
  else if (rain >= 0.10) rainRisk = 'MODERATE';

  let snowRisk = 'LOW';
  if (snow > 3.0) snowRisk = 'NO TRAVEL';
  else if (snow >= 2.0) snowRisk = 'SEVERE';
  else if (snow >= 1.0) snowRisk = 'HIGH';
  else if (snow >= 0.5) snowRisk = 'MODERATE';

  const risks = [windRisk, rainRisk, snowRisk];
  const severityRank: any = { 'LOW': 1, 'MODERATE': 2, 'HIGH': 3, 'SEVERE': 4, 'NO_TRAVEL': 5, 'NO TRAVEL': 5 };
  
  let baseRisk = 'LOW';
  let maxRank = 1;
  for (const r of risks) {
    if ((severityRank[r] || 1) > maxRank) {
      maxRank = severityRank[r];
      baseRisk = r;
    }
  }

  // Load Rules
  let finalRisk = baseRisk;
  let loadWarning = null;

  if (wind >= 55) {
    finalRisk = 'NO TRAVEL';
    loadWarning = 'Wind speed exceeds 55 mph. NO TRAVEL for any load.';
  } else if (wind >= 45 && load > 30000) {
    finalRisk = 'NO TRAVEL';
    loadWarning = 'Wind 45-55 mph with load > 30,000 lb. Meets NO TRAVEL rule.';
  } else if (wind >= 35 && load > 40000) {
    if (severityRank[finalRisk] < 4) finalRisk = 'SEVERE';
    loadWarning = 'Wind 35-45 mph with load > 40,000 lb. Upgraded to SEVERE.';
  }

  return { baseRisk, finalRisk, loadWarning };
}

// --- ROUTING & CHECKPOINT API ---

app.post('/api/routes/analyze', authenticateToken, (req: AuthRequest, res: Response) => {
  const { origin, destination, departure_time, truck_load, checkpoint_interval } = req.body;
  const load = Number(truck_load) || 35000;
  const interval = Number(checkpoint_interval) || 25;

  // Generate 3 realistic route alternatives (e.g. Primary Interstate, Scenic Bypass, Coastal Express)
  const baseDistance = 320 + Math.floor(Math.random() * 80);
  
  const routes = [
    {
      id: 'route_1',
      name: 'Interstate 80 Express (Primary Route)',
      distance_miles: baseDistance,
      duration_mins: Math.round(baseDistance / 55 * 60),
      geometry: [
        [37.7749, -122.4194], [37.9, -122.0], [38.5816, -121.4944], [39.5296, -119.8138], [40.7608, -111.8910]
      ]
    },
    {
      id: 'route_2',
      name: 'Route 50 Mountain Corridor (Alternative)',
      distance_miles: baseDistance + 35,
      duration_mins: Math.round((baseDistance + 35) / 50 * 60),
      geometry: [
        [37.7749, -122.4194], [38.2, -121.5], [38.9, -120.0], [39.3, -118.5], [40.7608, -111.8910]
      ]
    },
    {
      id: 'route_3',
      name: 'Northern Bypass (Weather Avoidance)',
      distance_miles: baseDistance + 60,
      duration_mins: Math.round((baseDistance + 60) / 55 * 60),
      geometry: [
        [37.7749, -122.4194], [38.4, -122.2], [39.2, -120.8], [40.1, -119.2], [40.7608, -111.8910]
      ]
    }
  ];

  const analyzedRoutes = routes.map((route, rIdx) => {
    const checkpoints = [];
    let dist = 0;
    let severeMiles = 0;
    let highMiles = 0;
    let totalRiskScore = 0;
    let hasNoTravel = false;

    while (dist <= route.distance_miles) {
      // Simulate weather varying by checkpoint position
      const wind = 15 + Math.sin(dist / 40 + rIdx) * 20 + (rIdx === 0 && dist > 150 ? 25 : 5); // Some high wind on route 1
      const rain = Math.max(0, 0.05 + Math.cos(dist / 50) * 0.3);
      const snow = dist > 200 ? Math.max(0, (dist - 200) / 50 * 0.8) : 0;

      const riskCalc = scaleRisk(wind, rain, snow, load);
      if (riskCalc.finalRisk === 'NO_TRAVEL' || riskCalc.finalRisk === 'NO TRAVEL') hasNoTravel = true;
      if (riskCalc.finalRisk === 'SEVERE' || riskCalc.finalRisk === 'NO_TRAVEL' || riskCalc.finalRisk === 'NO TRAVEL') {
        severeMiles += interval;
      } else if (riskCalc.finalRisk === 'HIGH') {
        highMiles += interval;
      }

      const riskWeight: any = { 'LOW': 1, 'MODERATE': 2, 'HIGH': 3, 'SEVERE': 4, 'NO_TRAVEL': 5, 'NO TRAVEL': 5 };
      totalRiskScore += riskWeight[riskCalc.finalRisk] || 1;

      checkpoints.push({
        route_index: rIdx,
        distance_from_origin: dist,
        lat: 37.7749 + (dist / route.distance_miles) * 3.0,
        lng: -122.4194 + (dist / route.distance_miles) * 10.0,
        estimated_arrival: new Date(new Date(departure_time || Date.now()).getTime() + (dist / 55) * 3600 * 1000).toISOString(),
        weather: {
          wind_mph: parseFloat(wind.toFixed(1)),
          rain_in_h: parseFloat(rain.toFixed(2)),
          snow_in_h: parseFloat(snow.toFixed(2)),
          temperature_f: 48 + Math.round(Math.random() * 15)
        },
        base_risk: riskCalc.baseRisk,
        final_risk: riskCalc.finalRisk,
        load_warning: riskCalc.loadWarning
      });

      dist += interval;
    }

    const avgRiskScore = totalRiskScore / checkpoints.length;

    return {
      ...route,
      checkpoints,
      severe_miles: severeMiles,
      high_miles: highMiles,
      avg_risk_score: parseFloat(avgRiskScore.toFixed(2)),
      has_no_travel: hasNoTravel,
      summary: hasNoTravel ? 'HAZARDOUS: Contains NO TRAVEL conditions' : severeMiles > 0 ? 'CAUTION: Severe weather segments' : 'NOMINAL: Favorable conditions'
    };
  });

  // Rank routes per exact priority order:
  // 1. Fewest Severe weather miles.
  // 2. Fewest High weather miles.
  // 3. Lowest average risk.
  // 4. Shortest travel time.
  analyzedRoutes.sort((a, b) => {
    if (a.severe_miles !== b.severe_miles) return a.severe_miles - b.severe_miles;
    if (a.high_miles !== b.high_miles) return a.high_miles - b.high_miles;
    if (a.avg_risk_score !== b.avg_risk_score) return a.avg_risk_score - b.avg_risk_score;
    return a.duration_mins - b.duration_mins;
  });

  res.json({
    origin,
    destination,
    truck_load: load,
    routes: analyzedRoutes,
    recommendation_reason: `Route ranked #1 based on lexical comparison: ${analyzedRoutes[0].severe_miles} severe weather miles, ${analyzedRoutes[0].high_miles} high risk miles, and lowest average risk.`
  });
});

function scaleRisk(wind: number, rain: number, snow: number, load: number) {
  return calculateRisk(wind, rain, snow, load);
}

// --- TRIP & GPS LIVE TRACKING API ---

app.post('/api/trips/start', authenticateToken, (req: AuthRequest, res: Response) => {
  const user: any = db.prepare('SELECT email_verified FROM users WHERE id = ?').get(req.user?.id);
  if (!user || user.email_verified === 0) {
    return res.status(403).json({ error: 'Unverified accounts cannot start active trips. Please verify your email first.' });
  }

  const { origin, destination, departure_time, truck_load, selected_route_index, route_data, checkpoints } = req.body;

  const stmt = db.prepare(`
    INSERT INTO trips (user_id, origin, destination, departure_time, truck_load, selected_route_index, status, distance_miles, duration_mins, started_at)
    VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE', ?, ?, CURRENT_TIMESTAMP)
  `);
  const info = stmt.run(req.user?.id, origin, destination, departure_time || new Date().toISOString(), truck_load, selected_route_index || 0, route_data?.distance_miles || 320, route_data?.duration_mins || 350);
  const tripId = info.lastInsertRowid;

  // Save checkpoints
  if (checkpoints && Array.isArray(checkpoints)) {
    const cpStmt = db.prepare(`
      INSERT INTO checkpoints (trip_id, route_index, lat, lng, distance_from_origin, estimated_arrival, weather_data, base_risk, final_risk)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const cp of checkpoints) {
      cpStmt.run(tripId, cp.route_index || 0, cp.lat, cp.lng, cp.distance_from_origin, cp.estimated_arrival, JSON.stringify(cp.weather), cp.base_risk, cp.final_risk);
    }
  }

  // Create initial notification
  db.prepare(`
    INSERT INTO notifications (user_id, trip_id, category, severity, title, description)
    VALUES (?, ?, 'Trip Started', 'LOW', 'Trip Started Successfully', 'Live GPS tracking and proactive weather monitoring are now active for your journey from ' || ? || ' to ' || ? || '.')
  `).run(req.user?.id, tripId, origin, destination);

  res.status(201).json({ message: 'Trip started successfully', tripId });
});

app.get('/api/trips/active', authenticateToken, (req: AuthRequest, res: Response) => {
  const trip: any = db.prepare("SELECT * FROM trips WHERE user_id = ? AND status IN ('ACTIVE', 'PAUSED') ORDER BY id DESC LIMIT 1").get(req.user?.id);
  if (!trip) return res.json({ active_trip: null });

  const checkpoints = db.prepare('SELECT * FROM checkpoints WHERE trip_id = ?').all(trip.id).map((cp: any) => ({
    ...cp,
    weather_data: JSON.parse(cp.weather_data || '{}')
  }));

  const lastLocation = db.prepare('SELECT * FROM location_updates WHERE trip_id = ? ORDER BY id DESC LIMIT 1').get(trip.id);

  res.json({
    active_trip: {
      ...trip,
      checkpoints,
      last_location: lastLocation || { lat: 37.7749, lng: -122.4194, timestamp: new Date().toISOString() }
    }
  });
});

app.post('/api/trips/location', authenticateToken, (req: AuthRequest, res: Response) => {
  const { trip_id, lat, lng } = req.body;
  if (!trip_id || lat === undefined || lng === undefined) {
    return res.status(400).json({ error: 'trip_id, lat, and lng are required' });
  }

  db.prepare('INSERT INTO location_updates (user_id, trip_id, lat, lng) VALUES (?, ?, ?, ?)').run(req.user?.id, trip_id, lat, lng);

  // Check upcoming checkpoints for proactive weather alerts
  const trip: any = db.prepare('SELECT * FROM trips WHERE id = ? AND user_id = ?').get(trip_id, req.user?.id);
  if (trip) {
    const nextCheckpoint: any = db.prepare('SELECT * FROM checkpoints WHERE trip_id = ? ORDER BY distance_from_origin ASC LIMIT 1').get(trip_id);
    if (nextCheckpoint && (nextCheckpoint.final_risk === 'SEVERE' || nextCheckpoint.final_risk === 'NO_TRAVEL' || nextCheckpoint.final_risk === 'NO TRAVEL')) {
      // Check if notification already sent recently
      const existingAlert = db.prepare("SELECT id FROM notifications WHERE trip_id = ? AND title LIKE '%Weather Warning%' AND timestamp >= datetime('now', '-30 minutes')").get(trip_id);
      if (!existingAlert) {
        const weather = JSON.parse(nextCheckpoint.weather_data || '{}');
        db.prepare(`
          INSERT INTO notifications (user_id, trip_id, category, severity, title, description)
          VALUES (?, ?, 'Weather Alert', ?, 'WEATHER WARNING: Hazard Ahead', 'Strong weather condition detected ' || ROUND(?, 1) || ' miles ahead. Expected wind ' || ? || ' mph, rain ' || ? || ' in/h. Follow safety guidance.')
        `).run(req.user?.id, trip_id, nextCheckpoint.final_risk, nextCheckpoint.distance_from_origin, weather.wind_mph || 20, weather.rain_in_h || 0.1);
      }
    }
  }

  res.json({ status: 'Location updated successfully' });
});

app.post('/api/trips/pause', authenticateToken, (req: AuthRequest, res: Response) => {
  const { trip_id } = req.body;
  db.prepare("UPDATE trips SET status = 'PAUSED' WHERE id = ? AND user_id = ?").run(trip_id, req.user?.id);
  res.json({ message: 'Trip paused' });
});

app.post('/api/trips/resume', authenticateToken, (req: AuthRequest, res: Response) => {
  const { trip_id } = req.body;
  db.prepare("UPDATE trips SET status = 'ACTIVE' WHERE id = ? AND user_id = ?").run(trip_id, req.user?.id);
  res.json({ message: 'Trip resumed' });
});

app.post('/api/trips/end', authenticateToken, (req: AuthRequest, res: Response) => {
  const { trip_id } = req.body;
  db.prepare("UPDATE trips SET status = 'COMPLETED', ended_at = CURRENT_TIMESTAMP WHERE id = ? AND user_id = ?").run(trip_id, req.user?.id);
  
  db.prepare(`
    INSERT INTO notifications (user_id, trip_id, category, severity, title, description)
    VALUES (?, ?, 'Trip Completed', 'LOW', 'Trip Successfully Completed', 'GPS location tracking has been terminated. Trip summary saved.')
  `).run(req.user?.id, trip_id);

  res.json({ message: 'Trip completed and GPS tracking stopped' });
});

app.get('/api/trips/history', authenticateToken, (req: AuthRequest, res: Response) => {
  const trips = db.prepare("SELECT * FROM trips WHERE user_id = ? ORDER BY id DESC").all(req.user?.id);
  res.json(trips);
});

// --- NOTIFICATIONS API ---

app.get('/api/notifications', authenticateToken, (req: AuthRequest, res: Response) => {
  const notifications = db.prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 50').all(req.user?.id);
  res.json(notifications);
});

app.post('/api/notifications/read', authenticateToken, (req: AuthRequest, res: Response) => {
  const { id } = req.body;
  if (id) {
    db.prepare('UPDATE notifications SET read = 1 WHERE id = ? AND user_id = ?').run(id, req.user?.id);
  } else {
    db.prepare('UPDATE notifications SET read = 1 WHERE user_id = ?').run(req.user?.id);
  }
  res.json({ message: 'Notifications marked as read' });
});

// --- WEATHER FORECAST & HEATMAP API ---

app.get('/api/weather/forecast', authenticateToken, (req: AuthRequest, res: Response) => {
  const { lat, lng, hours } = req.query;
  const hr = Number(hours) || 0;
  
  // Generate realistic weather heatmap data for 0-48 hours
  const wind = 15 + Math.sin(hr / 6) * 12 + Math.random() * 5;
  const rain = Math.max(0, 0.05 + Math.cos(hr / 8) * 0.25);
  const snow = hr > 24 ? Math.max(0, (hr - 24) / 10 * 0.4) : 0;
  
  const risk = calculateRisk(wind, rain, snow, 35000);

  res.json({
    hour: hr,
    lat: Number(lat) || 37.7749,
    lng: Number(lng) || -122.4194,
    wind_mph: parseFloat(wind.toFixed(1)),
    rain_in_h: parseFloat(rain.toFixed(2)),
    snow_in_h: parseFloat(snow.toFixed(2)),
    temperature_f: 52 + Math.round(Math.sin(hr / 12) * 10),
    combined_risk: risk.finalRisk
  });
});

app.get('/api/health', (req: Request, res: Response) => {
  res.json({ status: 'healthy', timestamp: new Date().toISOString() });
});

// Start server immediately
app.listen(Number(PORT), '0.0.0.0', () => {
  console.log(`StormTrack AI server running on port ${PORT}`);
});

// Vite middleware in dev
if (process.env.NODE_ENV !== 'production') {
  import('vite').then(async ({ createServer }) => {
    try {
      const vite = await createServer({
        server: { middlewareMode: true, hmr: false }
      });
      app.use(vite.middlewares);
    } catch (e) {
      console.error('Vite dev middleware error:', e);
    }
  });
}

