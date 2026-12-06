const mongoose = require('mongoose');

const citizenReportSchema = new mongoose.Schema({
  message_id: { type: String, required: true, unique: true, index: true },
  original_message: { type: String, required: true },
  masked_message: { type: String, required: true },
  reporter_name: { type: String },
  reporter_phone_masked: { type: String },
  source: {
    type: String,
    enum: ['CITIZEN', 'BULK_UPLOAD', 'SIMULATION', 'VOICE'],
    default: 'CITIZEN'
  },
  is_simulated: { type: Boolean, default: false, index: true },
  simulation_session_id: { type: String, default: null },
  disaster_type: {
    type: String,
    enum: ['Flood', 'Cyclone', 'Earthquake', 'Landslide', 'Fire', 'Other', 'Unknown'],
    default: 'Unknown'
  },
  extracted_data: {
    message_id: String,
    language: { type: String, enum: ['Hindi', 'Bengali', 'English', 'Mixed', 'Unknown'], default: 'Unknown' },
    location: { type: String, default: null },
    coordinates: {
      lat: { type: Number, default: null },
      lng: { type: Number, default: null }
    },
    people_affected: { type: Number, default: null },
    injuries: { type: Number, default: null },
    resources_needed: { type: [String], default: [] },
    urgency: { type: String, enum: ['Critical', 'High', 'Medium', 'Low', 'Unknown'], default: 'Unknown' },
    confidence: { type: Number, min: 0, max: 1, default: 0 },
    reason: { type: String, default: '' },
    suspicious: { type: Boolean, default: false },
    verification_required: { type: Boolean, default: true }
  },
  extraction_status: {
    type: String,
    enum: ['SUCCESS', 'FALLBACK', 'FAILED'],
    default: 'SUCCESS'
  },
  verification_status: {
    type: String,
    enum: ['PENDING_VERIFICATION', 'VERIFIED', 'EDITED', 'REJECTED'],
    default: 'PENDING_VERIFICATION',
    index: true
  },
  verification_reasons: { type: [String], default: [] },
  incident_id: { type: String, index: true, default: null },
  duplicate_of_incident_id: { type: String, default: null },
  submitted_at: { type: Date, default: Date.now, index: true }
}, { timestamps: true });

citizenReportSchema.index({ 'extracted_data.urgency': 1, verification_status: 1 });
citizenReportSchema.index({ 'extracted_data.language': 1 });

module.exports = mongoose.model('CitizenReport', citizenReportSchema);
