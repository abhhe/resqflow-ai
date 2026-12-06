const { z } = require('zod');
const { geminiExtractionService } = require('../services/geminiExtractionService');
const { priorityQueueStore } = require('../services/priorityEngine');

const MAX_BATCH_SIZE = 50;

const SingleOrBatchSchema = z.union([
  z.object({
    message: z.string().min(1, 'Message must be a non-empty string').max(2000),
    message_id: z.string().max(100).optional(),
    source: z.enum(['CITIZEN', 'BULK_UPLOAD', 'VOICE', 'SIMULATION']).optional()
  }),
  z.object({
    messages: z.array(
      z.union([
        z.string().min(1).max(2000),
        z.object({
          message: z.string().min(1).max(2000),
          message_id: z.string().max(100).optional(),
          source: z.enum(['CITIZEN', 'BULK_UPLOAD', 'VOICE', 'SIMULATION']).optional()
        })
      ])
    ).min(1, 'Provide at least one message').max(MAX_BATCH_SIZE, `Maximum ${MAX_BATCH_SIZE} messages per batch`)
  })
]);

const extractMessages = async (req, res, next) => {
  try {
    const parsed = SingleOrBatchSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        message: 'Invalid extraction request payload',
        errors: parsed.error.issues.map(i => `${i.path.join('.') || 'body'}: ${i.message}`)
      });
    }

    const payload = parsed.data;
    if ('messages' in payload) {
      const results = await geminiExtractionService.extractBatchMessages(payload.messages);
      const ranked = results.map(r => {
        if (r.status === 'DUPLICATE_SKIPPED') return r;
        const queueEntry = priorityQueueStore.enqueueFromExtraction(r);
        return { ...r, priority_assessment: queueEntry };
      });
      const summary = {
        total: ranked.length,
        extracted: ranked.filter(r => r.status === 'EXTRACTED').length,
        failed: ranked.filter(r => r.status === 'FAILED').length,
        pending: ranked.filter(r => r.status === 'PENDING').length,
        skipped: ranked.filter(r => r.status === 'DUPLICATE_SKIPPED').length,
        needs_human_verification: ranked.filter(r => r.needs_human_verification).length
      };
      return res.status(200).json({
        success: true,
        mode: 'batch',
        summary,
        data: ranked
      });
    }

    const result = await geminiExtractionService.extractSingleMessage(payload);
    const queueEntry = priorityQueueStore.enqueueFromExtraction(result);
    return res.status(200).json({
      success: true,
      mode: 'single',
      data: { ...result, priority_assessment: queueEntry }
    });
  } catch (err) {
    next(err);
  }
};

const getRecentExtractions = (req, res) => {
  const list = geminiExtractionService.getRecentExtractions();
  res.status(200).json({
    success: true,
    count: list.length,
    data: list
  });
};

module.exports = {
  extractMessages,
  getRecentExtractions,
  MAX_BATCH_SIZE
};
