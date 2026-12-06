const { duplicateDetectionService } = require('../services/duplicateDetectionService');

const detectDuplicates = (req, res, next) => {
  try {
    const candidates = duplicateDetectionService.detectDuplicates(null, req.body || {});
    if (req.io) {
      req.io.emit('duplicates:update', {
        candidates: duplicateDetectionService.listCandidates(),
        audit: duplicateDetectionService.mergeAuditLog
      });
    }
    res.status(200).json({
      success: true,
      count: candidates.length,
      data: candidates
    });
  } catch (err) {
    next(err);
  }
};

const listDuplicates = (req, res) => {
  const { status } = req.query;
  const list = duplicateDetectionService.listCandidates(status);
  const pendingCount = duplicateDetectionService.listCandidates('PENDING').length;
  res.status(200).json({
    success: true,
    pending_count: pendingCount,
    count: list.length,
    data: list,
    audit_log: duplicateDetectionService.mergeAuditLog
  });
};

const getDuplicateById = (req, res) => {
  const cand = duplicateDetectionService.getCandidate(req.params.candidateId);
  if (!cand) {
    return res.status(404).json({ success: false, message: 'Duplicate candidate not found' });
  }
  res.status(200).json({ success: true, data: cand });
};

const confirmDuplicateMerge = async (req, res, next) => {
  try {
    const result = await duplicateDetectionService.confirmMerge(req.params.candidateId, {
      reason: req.body?.reason,
      operator: {
        id: req.user?._id || 'OPERATOR_1',
        name: req.user?.name || 'Control Room Operator'
      }
    });
    if (!result.success) {
      return res.status(result.statusCode || 400).json({ success: false, message: result.error });
    }
    if (req.io) {
      req.io.emit('duplicates:update', {
        candidates: duplicateDetectionService.listCandidates(),
        audit: duplicateDetectionService.mergeAuditLog
      });
    }
    res.status(200).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
};

const rejectDuplicate = (req, res) => {
  const result = duplicateDetectionService.rejectCandidate(req.params.candidateId, {
    reason: req.body?.reason,
    operator: { name: req.user?.name || 'Control Room Operator' }
  });
  if (!result.success) {
    return res.status(result.statusCode || 400).json({ success: false, message: result.error });
  }
  res.status(200).json({ success: true, data: result });
};

const keepBothIncidents = (req, res) => {
  const result = duplicateDetectionService.keepBoth(req.params.candidateId, {
    reason: req.body?.reason,
    operator: { name: req.user?.name || 'Control Room Operator' }
  });
  if (!result.success) {
    return res.status(result.statusCode || 400).json({ success: false, message: result.error });
  }
  res.status(200).json({ success: true, data: result });
};

const requestMoreInfoForDuplicate = (req, res) => {
  const result = duplicateDetectionService.requestMoreInfo(req.params.candidateId, {
    reason: req.body?.reason,
    operator: { name: req.user?.name || 'Control Room Operator' }
  });
  if (!result.success) {
    return res.status(result.statusCode || 400).json({ success: false, message: result.error });
  }
  res.status(200).json({ success: true, data: result });
};

module.exports = {
  detectDuplicates,
  listDuplicates,
  getDuplicateById,
  confirmDuplicateMerge,
  rejectDuplicate,
  keepBothIncidents,
  requestMoreInfoForDuplicate
};
