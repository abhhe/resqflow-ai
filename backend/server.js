const express = require('express');
const http = require('http');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const dotenv = require('dotenv');
const { Server } = require('socket.io');
const path = require('path');
const fs = require('fs');
const connectDB = require('./src/config/db');
const { errorHandler, notFound } = require('./src/middleware/error');

// Load env vars
dotenv.config();

const app = express();
const server = http.createServer(app);

const frontendUrl = process.env.FRONTEND_URL ? process.env.FRONTEND_URL.replace(/\/$/, '') : 'http://localhost:5173';
const renderExternalUrl = process.env.RENDER_EXTERNAL_URL ? process.env.RENDER_EXTERNAL_URL.replace(/\/$/, '') : null;

const isOriginAllowed = (origin, callback) => {
  // Allow requests with no origin (mobile apps, curl, or same-origin static files)
  if (!origin) return callback(null, true);
  if (
    origin === frontendUrl ||
    (renderExternalUrl && origin === renderExternalUrl) ||
    origin === 'http://localhost:5173' ||
    origin === 'http://127.0.0.1:5173' ||
    origin === 'http://localhost:5000' ||
    origin.endsWith('.vercel.app') ||
    origin.endsWith('.netlify.app') ||
    origin.endsWith('.onrender.com') ||
    process.env.NODE_ENV !== 'production'
  ) {
    return callback(null, true);
  }
  return callback(new Error('Not allowed by CORS'));
};

// Socket.io initialization
const io = new Server(server, {
  cors: {
    origin: isOriginAllowed,
    methods: ['GET', 'POST', 'PATCH'],
    credentials: true
  }
});

// Pass io to request object for use in controllers
app.use((req, res, next) => {
  req.io = io;
  next();
});

// Middleware
app.use(helmet({
  contentSecurityPolicy: false,
  crossOriginResourcePolicy: { policy: 'cross-origin' }
}));
app.use(cors({
  origin: isOriginAllowed,
  credentials: true
}));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Rate limiting
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 1000 // allow seamless rapid hackathon demonstration clicks
});
app.use('/api/', limiter);

// Serve uploads folder statically
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// Routes
const authRoutes = require('./src/routes/authRoutes');
const incidentRoutes = require('./src/routes/incidentRoutes');
const ambulanceRoutes = require('./src/routes/ambulanceRoutes');
const dispatchRoutes = require('./src/routes/dispatchRoutes');
const routeRoutes = require('./src/routes/routeRoutes');
const hospitalRoutes = require('./src/routes/hospitalRoutes');
const analyticsRoutes = require('./src/routes/analyticsRoutes');
const iotRoutes = require('./src/routes/iotRoutes');
const scenarioRoutes = require('./src/routes/scenarioRoutes');
const mutationRoutes = require('./src/routes/mutationRoutes');
const resqflowRoutes = require('./src/routes/resqflowRoutes');
const overrideRoutes = require('./src/routes/overrideRoutes');
const disasterRoutes = require('./src/routes/disasterRoutes');
const messageExtractRoutes = require('./src/routes/messageExtractRoutes');
const priorityQueueRoutes = require('./src/routes/priorityQueueRoutes');
const resourceV1Routes = require('./src/routes/resourceV1Routes');

app.use('/api/auth', authRoutes);
app.use('/api/incidents', incidentRoutes);
app.use('/api/ambulances', ambulanceRoutes);
app.use('/api/dispatch', dispatchRoutes);
app.use('/api/routes', routeRoutes);
app.use('/api/hospitals', hospitalRoutes);
app.use('/api/analytics', analyticsRoutes);
app.use('/api/iot', iotRoutes);
app.use('/api/scenario', scenarioRoutes);
app.use('/api/mutate', mutationRoutes);
app.use('/api/resqflow', resqflowRoutes);
app.use('/api/override', overrideRoutes);
app.use('/api/disaster', disasterRoutes);
app.use('/api/v1/messages', messageExtractRoutes);
app.use('/api/v1/incidents', priorityQueueRoutes);
app.use('/api/v1/resources', resourceV1Routes);
app.use('/api/v1/resource-recommendations', (req, res, next) => { req.url = `/recommendations${req.url}`; resourceV1Routes(req, res, next); });
app.use('/api/v1/resource-assignments', (req, res, next) => { req.url = `/assignments${req.url}`; resourceV1Routes(req, res, next); });

app.get('/api/health', (req, res) => {
  res.status(200).json({ success: true, message: 'API is running' });
});

app.get('/api/v1/health', (req, res) => {
  const mongoose = require('mongoose');
  const { isGeminiConfigured } = require('./src/services/geminiExtractionService');
  const { localPersistenceStore } = require('./src/services/localPersistenceStore');
  const mongoReady = mongoose.connection?.readyState === 1;

  res.status(200).json({
    success: true,
    status: 'ok',
    backend: 'operational',
    database: mongoReady ? 'mongodb' : localPersistenceStore.getStorageMode(),
    mongodb_connected: mongoReady,
    gemini_configured: isGeminiConfigured(),
    timestamp: new Date().toISOString()
  });
});

app.get('/api/alerts', async (req, res) => {
  try {
    const Alert = require('./src/models/Alert');
    const alerts = await Alert.find({});
    res.status(200).json({ success: true, count: alerts.length, data: alerts });
  } catch (err) { res.status(500).json({ success: false }); }
});

app.get('/api/roads', async (req, res) => {
  try {
    const RoadCondition = require('./src/models/RoadCondition');
    const roads = await RoadCondition.find({});
    res.status(200).json({ success: true, count: roads.length, data: roads });
  } catch (err) { res.status(500).json({ success: false }); }
});

app.get('/api/historical', async (req, res) => {
  try {
    const IncidentHistory = require('./src/models/IncidentHistory');
    const history = await IncidentHistory.find({});
    res.status(200).json({ success: true, count: history.length, data: history });
  } catch (err) { res.status(500).json({ success: false }); }
});

// Serve frontend static files if built (unified deployment / production)
const frontendDist = path.join(__dirname, '../frontend/dist');
if (fs.existsSync(frontendDist)) {
  app.use(express.static(frontendDist));
  app.use((req, res, next) => {
    if (req.method === 'GET' && !req.path.startsWith('/api') && !req.path.startsWith('/uploads')) {
      return res.sendFile(path.join(frontendDist, 'index.html'));
    }
    next();
  });
}

// Error handling middleware
app.use(notFound);
app.use(errorHandler);

// Socket connections
io.on('connection', (socket) => {
  console.log('New client connected', socket.id);
  socket.on('disconnect', () => {
    console.log('Client disconnected', socket.id);
  });
});

const PORT = process.env.PORT || 5000;

// Start server immediately and connect to database
(async () => {
  server.listen(PORT, () => {
    console.log(`Server running in ${process.env.NODE_ENV || 'development'} mode on port ${PORT}`);
  });
  await connectDB();
})();
