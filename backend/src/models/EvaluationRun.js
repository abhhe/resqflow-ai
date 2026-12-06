const mongoose = require('mongoose');

const evaluationRunSchema = new mongoose.Schema({
  run_id: { type: String, required: true, unique: true },
  dataset_size: { type: Number, required: true },
  metrics: {
    extraction_accuracy: Number,
    language_detection_accuracy: Number,
    location_extraction_accuracy: Number,
    people_count_accuracy: Number,
    urgency_classification_accuracy: Number,
    duplicate_precision: Number,
    duplicate_recall: Number,
    schema_validation_success: Number,
    unsupported_info_rate: Number,
    hallucination_rate: Number
  },
  incorrect_predictions: { type: [Object], default: [] },
  executed_at: { type: Date, default: Date.now }
}, { timestamps: true });

module.exports = mongoose.model('EvaluationRun', evaluationRunSchema);
