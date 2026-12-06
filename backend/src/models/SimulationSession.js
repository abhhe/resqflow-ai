const mongoose = require('mongoose');

const simulationSessionSchema = new mongoose.Schema({
  session_id: { type: String, required: true, unique: true },
  status: { type: String, enum: ['IDLE', 'RUNNING', 'PAUSED', 'COMPLETED'], default: 'IDLE' },
  current_step: { type: Number, default: 0 },
  total_steps: { type: Number, default: 0 },
  started_at: { type: Date },
  updated_at: { type: Date, default: Date.now }
}, { timestamps: true });

module.exports = mongoose.model('SimulationSession', simulationSessionSchema);
