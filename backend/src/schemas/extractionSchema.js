/**
 * Strict Zod Validation Schema for Emergency Message Extraction (v1.0.0)
 */

const { z } = require('zod');

const SCHEMA_VERSION = '1.0.0';

const DETECTED_LANGUAGES = [
  'Hindi',
  'Bengali',
  'Romanized Bengali',
  'English',
  'Mixed',
  'Unknown'
];

const GeminiExtractionOutputSchema = z.object({
  detected_language: z.enum(DETECTED_LANGUAGES),
  normalized_summary: z.string().nullable(),
  incident_type: z.string().nullable(),
  location: z.string().nullable(),
  people_affected: z.number().int().min(0).nullable(),
  people_trapped: z.number().int().min(0).nullable(),
  injured_count: z.number().int().min(0).nullable(),
  vulnerable_people: z.array(z.string()),
  medical_requirements: z.array(z.string()),
  food_water_requirements: z.array(z.string()),
  rescue_requirements: z.array(z.string()),
  other_resources_required: z.array(z.string()),
  urgency_indicators: z.array(z.string()),
  extraction_confidence: z.number().min(0).max(1),
  missing_information: z.array(z.string()),
  explanation: z.string().min(1),
  needs_human_verification: z.boolean(),
  suspicious: z.boolean()
}).strict();

const FullExtractionRecordSchema = GeminiExtractionOutputSchema.extend({
  schema_version: z.literal(SCHEMA_VERSION),
  original_message: z.string().min(1),
  verification_reasons: z.array(z.string())
});

module.exports = {
  SCHEMA_VERSION,
  DETECTED_LANGUAGES,
  GeminiExtractionOutputSchema,
  FullExtractionRecordSchema
};
