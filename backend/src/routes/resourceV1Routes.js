const express = require('express');
const router = express.Router();
const { protect, authorize } = require('../middleware/auth');
const { resourceRecommendationService } = require('../services/resourceRecommendationService');
const { priorityQueueStore } = require('../services/priorityEngine');

router.get('/', (req, res) => {
  res.status(200).json({
    success: true,
    data: resourceRecommendationService.getInventory()
  });
});

router.get('/recommendations', (req, res) => {
  res.status(200).json({
    success: true,
    data: resourceRecommendationService.recommendations,
    audit_log: resourceRecommendationService.assignmentAuditLog
  });
});

router.post('/recommend/:incidentId', protect, authorize('DISPATCHER', 'ADMIN'), (req, res) => {
  const incident = priorityQueueStore.items.find(
    i => i.incident_id === req.params.incidentId || i.message_id === req.params.incidentId
  );
  if (!incident) {
    return res.status(404).json({ success: false, message: 'Incident not found' });
  }
  const result = resourceRecommendationService.generateRecommendation(incident);
  if (!result.success) {
    return res.status(400).json({ success: false, message: result.error });
  }
  res.status(201).json({ success: true, data: result.recommendation });
});

router.post('/recommendations/:recommendationId/approve', protect, authorize('DISPATCHER', 'ADMIN'), (req, res) => {
  const result = resourceRecommendationService.approveRecommendation(req.params.recommendationId, {
    note: req.body?.note,
    operator: {
      id: req.user?._id || 'OPERATOR_1',
      name: req.user?.name || 'Control Room Operator'
    }
  });
  if (!result.success) {
    return res.status(result.statusCode || 400).json({ success: false, message: result.error });
  }
  res.status(200).json({ success: true, data: result });
});

router.post('/recommendations/:recommendationId/reject', protect, authorize('DISPATCHER', 'ADMIN'), (req, res) => {
  const result = resourceRecommendationService.rejectRecommendation(req.params.recommendationId, {
    note: req.body?.note,
    operator: {
      id: req.user?._id || 'OPERATOR_1',
      name: req.user?.name || 'Control Room Operator'
    }
  });
  if (!result.success) {
    return res.status(result.statusCode || 400).json({ success: false, message: result.error });
  }
  res.status(200).json({ success: true, data: result });
});

router.patch('/recommendations/:recommendationId/quantity', protect, authorize('DISPATCHER', 'ADMIN'), (req, res) => {
  const { category, quantity } = req.body;
  const result = resourceRecommendationService.editRecommendationQuantity(
    req.params.recommendationId,
    category,
    quantity,
    { id: req.user?._id || 'OPERATOR_1', name: req.user?.name || 'Control Room Operator' }
  );
  if (!result.success) {
    return res.status(result.statusCode || 400).json({ success: false, message: result.error });
  }
  res.status(200).json({ success: true, data: result.recommendation });
});

router.post('/assignments', protect, authorize('DISPATCHER', 'ADMIN'), (req, res) => {
  const { recommendation_id, note } = req.body;
  const result = resourceRecommendationService.approveRecommendation(recommendation_id, {
    note,
    operator: { id: req.user?._id || 'OPERATOR_1', name: req.user?.name || 'Control Room Operator' }
  });
  if (!result.success) {
    return res.status(result.statusCode || 400).json({ success: false, message: result.error });
  }
  res.status(201).json({ success: true, data: result });
});

router.post('/assignments/:assignmentId/cancel', protect, authorize('DISPATCHER', 'ADMIN'), (req, res) => {
  const result = resourceRecommendationService.cancelAssignment(req.params.assignmentId, {
    id: req.user?._id || 'OPERATOR_1',
    name: req.user?.name || 'Control Room Operator'
  });
  if (!result.success) {
    return res.status(result.statusCode || 400).json({ success: false, message: result.error });
  }
  res.status(200).json({ success: true, data: result });
});

module.exports = router;
