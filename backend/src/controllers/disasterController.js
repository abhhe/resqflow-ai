const { disasterPipelineService } = require('../services/disasterPipelineService');

const getControlRoomState = (req, res) => {
  const state = disasterPipelineService.getControlRoomState();
  res.status(200).json({ success: true, data: state });
};

const submitSingleReport = async (req, res, next) => {
  try {
    const { message, description, reporter_name, reporterName, reporter_phone, reporterPhone, source } = req.body;
    const text = message || description;
    if (!text || typeof text !== 'string' || !text.trim()) {
      return res.status(400).json({ success: false, message: 'Message text is required' });
    }

    const result = await disasterPipelineService.processSingleReport({
      message: text,
      reporter_name: reporter_name || reporterName,
      reporter_phone: reporter_phone || reporterPhone,
      source: source || 'CITIZEN',
      is_simulated: false
    });

    if (req.io) {
      req.io.emit('disaster:update', disasterPipelineService.getControlRoomState());
    }

    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
};

const submitBulkReports = async (req, res, next) => {
  try {
    let items = req.body.messages;
    if (typeof items === 'string') {
      items = items.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
    }
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ success: false, message: 'Provide a non-empty array of messages or newline-separated text' });
    }
    if (items.length > 100) {
      return res.status(400).json({ success: false, message: 'Maximum 100 messages per bulk batch' });
    }

    const results = await disasterPipelineService.processBulkReports(items);

    if (req.io) {
      req.io.emit('disaster:update', disasterPipelineService.getControlRoomState());
    }

    res.status(201).json({
      success: true,
      count: results.length,
      data: results
    });
  } catch (err) {
    next(err);
  }
};

const verifyReport = async (req, res, next) => {
  try {
    const { messageId } = req.params;
    const { action, reason, updatedFields } = req.body;
    const operator = {
      id: req.user?._id || 'OPERATOR_1',
      name: req.user?.name || 'Control Room Operator'
    };

    const result = await disasterPipelineService.verifyReport(messageId, {
      action,
      reason,
      updatedFields,
      operator
    });

    if (!result.success) {
      return res.status(400).json(result);
    }

    if (req.io) {
      req.io.emit('disaster:update', disasterPipelineService.getControlRoomState());
    }

    res.status(200).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
};

const decideRecommendation = (req, res) => {
  const { recommendationId } = req.params;
  const { action, note } = req.body;
  const operator = {
    id: req.user?._id || 'OPERATOR_1',
    name: req.user?.name || 'Control Room Operator'
  };

  const result = disasterPipelineService.approveRecommendation(recommendationId, {
    action,
    note,
    operator
  });

  if (!result.success) {
    return res.status(400).json(result);
  }

  if (req.io) {
    req.io.emit('disaster:update', disasterPipelineService.getControlRoomState());
  }

  res.status(200).json({ success: true, data: result });
};

const startSimulation = (req, res) => {
  const speed = req.body?.speed || 1;
  const sim = disasterPipelineService.startSimulation(req.io, speed);
  res.status(200).json({ success: true, data: sim });
};

const pauseSimulation = (req, res) => {
  const sim = disasterPipelineService.pauseSimulation();
  if (req.io) req.io.emit('disaster:update', disasterPipelineService.getControlRoomState());
  res.status(200).json({ success: true, data: sim });
};

const resetSimulation = (req, res) => {
  const sim = disasterPipelineService.resetSimulation();
  if (req.io) req.io.emit('disaster:update', disasterPipelineService.getControlRoomState());
  res.status(200).json({ success: true, data: sim });
};

const stepSimulation = async (req, res, next) => {
  try {
    const result = await disasterPipelineService.stepSimulation(req.io);
    res.status(200).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
};

const runEvaluation = async (req, res, next) => {
  try {
    const result = await disasterPipelineService.runEvaluationSuite();
    res.status(200).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
};

const getAiLogs = (req, res) => {
  const state = disasterPipelineService.getControlRoomState();
  res.status(200).json({
    success: true,
    count: state.aiLogs.length,
    data: state.aiLogs
  });
};

module.exports = {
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
};
