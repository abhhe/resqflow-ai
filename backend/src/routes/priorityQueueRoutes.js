const express = require('express');
const router = express.Router();
const { protect, authorize } = require('../middleware/auth');
const { getPriorityQueue, overrideIncidentPriority } = require('../controllers/priorityQueueController');
const { humanVerificationService } = require('../services/humanVerificationService');
const { resourceRecommendationService } = require('../services/resourceRecommendationService');
const { priorityQueueStore } = require('../services/priorityEngine');
const {
  detectDuplicates,
  listDuplicates,
  getDuplicateById,
  confirmDuplicateMerge,
  rejectDuplicate,
  keepBothIncidents,
  requestMoreInfoForDuplicate
} = require('../controllers/duplicateController');

router.get('/priority-queue', getPriorityQueue);
router.patch('/priority-queue/:incidentId/override', protect, authorize('DISPATCHER', 'ADMIN'), overrideIncidentPriority);

router.post('/:incidentId/verify', protect, authorize('DISPATCHER', 'ADMIN'), (req, res) => {
  const { action, reason, editedFields } = req.body;
  const result = humanVerificationService.performAction(req.params.incidentId, {
    action,
    reason,
    editedFields,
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

router.get('/verification/audit', (req, res) => {
  res.status(200).json({
    success: true,
    count: humanVerificationService.auditHistory.length,
    data: humanVerificationService.auditHistory
  });
});

router.get('/:incidentId/resource-recommendations', (req, res) => {
  const recs = resourceRecommendationService.getRecommendationsForIncident(req.params.incidentId);
  res.status(200).json({ success: true, count: recs.length, data: recs });
});

router.post('/:incidentId/resource-recommendations/generate', protect, authorize('DISPATCHER', 'ADMIN'), (req, res) => {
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

router.post('/duplicates/detect', protect, authorize('DISPATCHER', 'ADMIN'), detectDuplicates);
router.get('/duplicates', listDuplicates);
router.get('/duplicates/:candidateId', getDuplicateById);
router.post('/duplicates/:candidateId/confirm', protect, authorize('DISPATCHER', 'ADMIN'), confirmDuplicateMerge);
router.post('/duplicates/:candidateId/reject', protect, authorize('DISPATCHER', 'ADMIN'), rejectDuplicate);
router.post('/duplicates/:candidateId/keep-both', protect, authorize('DISPATCHER', 'ADMIN'), keepBothIncidents);
router.post('/duplicates/:candidateId/request-info', protect, authorize('DISPATCHER', 'ADMIN'), requestMoreInfoForDuplicate);

module.exports = router;
