/**
 * AGENT 5: AUDITOR
 * Version: auditor-v1.2.0
 *
 * Responsibilities:
 * - Validate extracted information against original citizen message
 * - Detect unsupported claims & hallucination risks (e.g. invented numbers/locations)
 * - Check missing information (missing location)
 * - Identify suspicious reports (prompt injection, contradictions)
 * - Check confidence threshold
 * - Flag uncertain reports for human verification
 */

const { validateExtractedSchema } = require('../geminiClient');
const { detectPromptInjection } = require('../securityService');

const AGENT_NAME = 'AUDITOR';
const PROMPT_VERSION = 'auditor-v1.2.0';
const CONFIDENCE_THRESHOLD = 0.70;

function runAuditorAgent(rawMessage, extractorOutput, deduplicatorOutput = null) {
  const start = Date.now();
  const extracted = { ...(extractorOutput?.extracted || {}) };
  const flags = [];
  const verificationReasons = [];
  let hallucinationRisk = false;
  let unsupportedClaimDetected = false;

  const lowerMsg = (rawMessage || '').toLowerCase();

  // 1. Strict schema validation
  const schemaCheck = validateExtractedSchema(extracted, extracted.message_id);
  if (!schemaCheck.valid) {
    flags.push('SCHEMA_INVALID');
    verificationReasons.push(`Schema validation failed: ${schemaCheck.errors.join(', ')}`);
  }

  // 2. Extraction failure / fallback check
  if (extractorOutput?.extractionStatus === 'FAILED') {
    flags.push('EXTRACTION_FAILED');
    verificationReasons.push('AI extraction failed; manual operator review required');
  } else if (extractorOutput?.fallbackUsed) {
    flags.push('GEMINI_FALLBACK_USED');
    verificationReasons.push('Deterministic fallback used because Gemini API was unavailable or invalid');
  }

  // 3. Missing location check
  if (!extracted.location) {
    flags.push('MISSING_LOCATION');
    verificationReasons.push('Location is missing from the report');
  } else {
    // Hallucination check: verify extracted location token actually appears in raw message
    const locTokens = extracted.location.toLowerCase().split(/\s+/).filter(t => t.length >= 3);
    const hasLocEvidence = locTokens.some(t => lowerMsg.includes(t));
    if (!hasLocEvidence) {
      hallucinationRisk = true;
      unsupportedClaimDetected = true;
      flags.push('HALLUCINATED_LOCATION_RISK');
      verificationReasons.push(`Extracted location "${extracted.location}" not found in original message`);
      // Strip unverified hallucinated location
      extracted.location = null;
    }
  }

  // 4. Hallucination check for people_affected & injuries (must have numeric/word evidence in message)
  const hasAnyNumberEvidence = /\d+|\b(one|two|three|four|five|six|seven|eight|nine|ten|ek|do|teen|char|paanch|panch|dujon|tinjon|charjon|pachjon)\b|একজন|দুজন|দুইজন|তিনজন|চারজন|পাঁচজন|ছয়জন|সাতজন|আটজন|নয়জন|দশজন|এক|দুই|তিন|চার|পাঁচ|एक|दो|तीन|चार|पांच|पाँच/i.test(rawMessage || '');
  if ((extracted.people_affected !== null || extracted.injuries !== null) && !hasAnyNumberEvidence) {
    hallucinationRisk = true;
    unsupportedClaimDetected = true;
    flags.push('HALLUCINATED_COUNT_RISK');
    verificationReasons.push('Numeric casualty/people count had no textual evidence; reset to null');
    extracted.people_affected = null;
    extracted.injuries = null;
  }

  // 5. Contradiction check: injuries > people_affected
  if (
    typeof extracted.injuries === 'number' &&
    typeof extracted.people_affected === 'number' &&
    extracted.injuries > extracted.people_affected
  ) {
    flags.push('CONTRADICTORY_COUNTS');
    verificationReasons.push(`Contradictory counts: injuries (${extracted.injuries}) exceeds people_affected (${extracted.people_affected})`);
  }

  // 6. Confidence threshold check
  if (typeof extracted.confidence !== 'number' || extracted.confidence < CONFIDENCE_THRESHOLD) {
    flags.push('LOW_CONFIDENCE');
    verificationReasons.push(`Confidence (${extracted.confidence ?? 0}) is below threshold (${CONFIDENCE_THRESHOLD})`);
  }

  // 7. Suspicious / Prompt injection check
  const injection = detectPromptInjection(rawMessage || '');
  if (injection.detected || extracted.suspicious) {
    extracted.suspicious = true;
    flags.push('SUSPICIOUS_REPORT');
    verificationReasons.push('Suspicious content or prompt injection pattern detected');
  }

  // 8. Uncertain duplicate matching check
  if (deduplicatorOutput?.uncertainMatch) {
    flags.push('UNCERTAIN_DUPLICATE');
    verificationReasons.push(deduplicatorOutput.reason);
  }

  const verificationRequired = verificationReasons.length > 0 || extracted.verification_required === true;
  extracted.verification_required = verificationRequired;

  return {
    agent: AGENT_NAME,
    promptVersion: PROMPT_VERSION,
    auditedExtracted: extracted,
    verificationRequired,
    verificationReasons,
    flags,
    hallucinationRisk,
    unsupportedClaimDetected,
    schemaValid: schemaCheck.valid,
    latencyMs: Date.now() - start
  };
}

module.exports = {
  runAuditorAgent,
  CONFIDENCE_THRESHOLD,
  AGENT_NAME,
  PROMPT_VERSION
};
