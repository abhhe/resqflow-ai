const mongoose = require('mongoose');

const aiProcessingLogSchema = new mongoose.Schema({
  log_id: { type: String, required: true, unique: true },
  message_id: { type: String, required: true, index: true },
  agent_name: {
    type: String,
    enum: ['EXTRACTOR', 'PRIORITIZER', 'DEDUPLICATOR', 'PLANNER', 'AUDITOR'],
    required: true
  },
  prompt_version: { type: String, required: true },
  model_used: { type: String, default: 'deterministic-nlp' },
  raw_response_valid: { type: Boolean, default: true },
  fallback_used: { type: Boolean, default: false },
  latency_ms: { type: Number, default: 0 },
  flags: { type: [String], default: [] },
  output_snapshot: { type: Object },
  created_at: { type: Date, default: Date.now, index: true }
}, { timestamps: true });

module.exports = mongoose.model('AIProcessingLog', aiProcessingLogSchema);
