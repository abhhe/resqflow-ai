const express = require('express');
const router = express.Router();
const { protect, authorize } = require('../middleware/auth');
const {
  getControlRoomState,
  submitSingleReport,
  submitBulkReports,
  verifyReport,
  decideRecommendation,
  startSimulation,
  pauseSimulation,
  resetSimulation,
  stepSimulation,
  runEvaluation,
  getAiLogs
} = require('../controllers/disasterController');

// Public citizen submission & live state read
router.get('/state', getControlRoomState);
router.post('/report', submitSingleReport);
router.get('/evaluation', runEvaluation);

// Operator-protected endpoints
router.post('/bulk', protect, authorize('DISPATCHER', 'ADMIN'), submitBulkReports);
router.post('/verify/:messageId', protect, authorize('DISPATCHER', 'ADMIN'), verifyReport);
router.post('/recommendations/:recommendationId/decision', protect, authorize('DISPATCHER', 'ADMIN'), decideRecommendation);
router.post('/simulation/start', protect, authorize('DISPATCHER', 'ADMIN'), startSimulation);
router.post('/simulation/pause', protect, authorize('DISPATCHER', 'ADMIN'), pauseSimulation);
router.post('/simulation/reset', protect, authorize('DISPATCHER', 'ADMIN'), resetSimulation);
router.post('/simulation/step', protect, authorize('DISPATCHER', 'ADMIN'), stepSimulation);
router.get('/logs', protect, authorize('DISPATCHER', 'ADMIN'), getAiLogs);

module.exports = router;
