const { priorityQueueStore } = require('../services/priorityEngine');
const { sanitizeText } = require('../services/securityService');

const getPriorityQueue = (req, res, next) => {
  try {
    const result = priorityQueueStore.queryQueue(req.query);
    res.status(200).json({
      success: true,
      data: result
    });
  } catch (err) {
    next(err);
  }
};

const overrideIncidentPriority = (req, res, next) => {
  try {
    const { incidentId } = req.params;
    const { new_priority, reason } = req.body;

    const result = priorityQueueStore.overridePriority(incidentId, {
      new_priority: typeof new_priority === 'string' ? new_priority.toUpperCase() : new_priority,
      reason: sanitizeText(reason || ''),
      operator: {
        id: req.user?._id || 'OPERATOR_1',
        name: req.user?.name || 'Control Room Operator'
      }
    });

    if (!result.success) {
      return res.status(result.error.includes('not found') ? 404 : 400).json({
        success: false,
        message: result.error
      });
    }

    if (req.io) {
      req.io.emit('priorityQueue:update', priorityQueueStore.queryQueue());
    }

    res.status(200).json({
      success: true,
      data: result
    });
  } catch (err) {
    next(err);
  }
};

module.exports = {
  getPriorityQueue,
  overrideIncidentPriority
};
