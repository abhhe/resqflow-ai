const mongoose = require('mongoose');

const resourceRecommendationSchema = new mongoose.Schema({
  recommendation_id: { type: String, required: true, unique: true },
  incident_id: { type: String, required: true, index: true },
  suggested_resources: [{
    resource_id: String,
    resource_type: {
      type: String,
      enum: ['rescue_team', 'ambulance', 'medical_team', 'food_team', 'drinking_water', 'boat', 'emergency_shelter']
    },
    name: String,
    location: String,
    suitability_score: Number,
    eta_minutes: Number,
    reason: String
  }],
  urgency: { type: String, enum: ['Critical', 'High', 'Medium', 'Low'], required: true },
  route_summary: { type: String, default: null },
  status: { type: String, enum: ['PROPOSED', 'APPROVED', 'REJECTED'], default: 'PROPOSED', index: true },
  approved_by: { type: String, default: null },
  approval_note: { type: String, default: null },
  approved_at: { type: Date, default: null }
}, { timestamps: true });

module.exports = mongoose.model('ResourceRecommendation', resourceRecommendationSchema);
