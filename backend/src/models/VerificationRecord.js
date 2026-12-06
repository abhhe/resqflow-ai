const mongoose = require('mongoose');

const verificationRecordSchema = new mongoose.Schema({
  verification_id: { type: String, required: true, unique: true },
  message_id: { type: String, required: true, index: true },
  incident_id: { type: String, index: true },
  operator_id: { type: String, default: 'OPERATOR_SYSTEM' },
  operator_name: { type: String, default: 'Control Room Operator' },
  action: { type: String, enum: ['CONFIRM', 'EDIT', 'REJECT'], required: true },
  reason: { type: String, default: '' },
  original_extracted: { type: Object, required: true },
  updated_extracted: { type: Object },
  previous_status: { type: String },
  new_status: { type: String, required: true },
  timestamp: { type: Date, default: Date.now, index: true }
}, { timestamps: true });

module.exports = mongoose.model('VerificationRecord', verificationRecordSchema);
