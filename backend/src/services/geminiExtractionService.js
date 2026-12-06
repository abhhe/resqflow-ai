/**
 * Secure Gemini-Powered Emergency Message Extraction Service
 * Uses @google/genai SDK (backend-only), Zod strict schema validation,
 * versioned prompts, retry/timeout handling, and zero-fabrication failure semantics.
 */

const { SYSTEM_PROMPT, PROMPT_VERSION, buildUserPrompt } = require('../prompts/extractionPrompt');
const {
  SCHEMA_VERSION,
  GeminiExtractionOutputSchema,
  FullExtractionRecordSchema
} = require('../schemas/extractionSchema');
const {
  sanitizeText,
  maskPhone,
  detectPromptInjection,
  redactSecrets
} = require('./securityService');
const CitizenReport = require('../models/CitizenReport');
const AIProcessingLog = require('../models/AIProcessingLog');

const DEFAULT_MODEL = 'gemini-2.5-flash';
const DEFAULT_TIMEOUT_MS = 12000;
const DEFAULT_MAX_RETRIES = 2;
const DEFAULT_CONFIDENCE_THRESHOLD = 0.75;

function getConfidenceThreshold() {
  const val = parseFloat(process.env.CONFIDENCE_THRESHOLD);
  return Number.isFinite(val) && val >= 0 && val <= 1 ? val : DEFAULT_CONFIDENCE_THRESHOLD;
}

function isGeminiConfigured() {
  const key = process.env.GEMINI_API_KEY;
  return Boolean(
    key &&
    key.trim() !== '' &&
    key !== 'your_gemini_api_key_here' &&
    key !== 'placeholder_key_change_me_later'
  );
}

/**
 * Evaluates whether an extracted record requires human verification.
 * Never treats AI confidence alone as proof of authenticity.
 */
function evaluateVerificationNeed(parsed, rawMessage, confidenceThreshold = getConfidenceThreshold()) {
  const reasons = [];
  const injection = detectPromptInjection(rawMessage);

  if (injection.detected || parsed.suspicious) {
    reasons.push('Suspicious content or prompt-injection pattern detected');
  }
  if (!parsed.location) {
    reasons.push('Location is missing or unclear');
  }
  if (Array.isArray(parsed.missing_information) && parsed.missing_information.length > 0) {
    reasons.push(`Missing important information: ${parsed.missing_information.join(', ')}`);
  }
  if (
    typeof parsed.injured_count === 'number' &&
    typeof parsed.people_affected === 'number' &&
    parsed.injured_count > parsed.people_affected
  ) {
    reasons.push(`Contradictory counts: injured_count (${parsed.injured_count}) exceeds people_affected (${parsed.people_affected})`);
  }
  if (
    typeof parsed.people_trapped === 'number' &&
    typeof parsed.people_affected === 'number' &&
    parsed.people_trapped > parsed.people_affected
  ) {
    reasons.push(`Contradictory counts: people_trapped (${parsed.people_trapped}) exceeds people_affected (${parsed.people_affected})`);
  }
  if (parsed.extraction_confidence < confidenceThreshold) {
    reasons.push(`Extraction confidence (${parsed.extraction_confidence}) is below threshold (${confidenceThreshold})`);
  }
  if (parsed.needs_human_verification && reasons.length === 0) {
    reasons.push('Flagged by extraction model for operator review');
  }

  return {
    needs_human_verification: reasons.length > 0 || parsed.needs_human_verification === true,
    suspicious: Boolean(parsed.suspicious || injection.detected),
    verification_reasons: reasons
  };
}

function wrapWithTimeout(promise, timeoutMs) {
  let timer;
  const timeoutPromise = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const err = new Error(`Gemini request timed out after ${timeoutMs}ms`);
      err.code = 'ETIMEDOUT';
      reject(err);
    }, timeoutMs);
  });
  return Promise.race([promise, timeoutPromise]).finally(() => clearTimeout(timer));
}

async function defaultGenerateContent({ apiKey, model, systemInstruction, userPrompt, timeoutMs }) {
  const { GoogleGenAI } = require('@google/genai');
  const ai = new GoogleGenAI({ apiKey });
  const response = await wrapWithTimeout(
    ai.models.generateContent({
      model,
      contents: userPrompt,
      config: {
        systemInstruction,
        temperature: 0.1,
        responseMimeType: 'application/json'
      }
    }),
    timeoutMs
  );
  return response?.text || '';
}

function classifySafeError(err) {
  const msg = redactSecrets(err?.message || 'Gemini extraction service unavailable');
  const status = err?.status || err?.statusCode;
  if (status === 429 || /quota|rate limit|resource_exhausted/i.test(msg)) {
    return 'AI extraction temporarily unavailable due to API quota limits. Original message preserved for manual review or retry.';
  }
  if (err?.code === 'ETIMEDOUT' || /timed out/i.test(msg)) {
    return 'AI extraction timed out. Original message preserved for manual review or retry.';
  }
  if (/network|econnrefused|enotfound|fetch failed/i.test(msg)) {
    return 'AI extraction service network failure. Original message preserved for manual review or retry.';
  }
  return 'AI extraction failed or returned invalid structured output. Original message preserved for manual review or retry.';
}

class GeminiExtractionService {
  constructor() {
    this.recentExtractions = [];
  }

  async _persistExtraction(result) {
    this.recentExtractions.unshift(result);
    if (this.recentExtractions.length > 200) {
      this.recentExtractions.length = 200;
    }

    try {
      if (AIProcessingLog.db?.readyState === 1) {
        await AIProcessingLog.create({
          log_id: `EXTLOG-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
          message_id: result.message_id,
          agent_name: 'EXTRACTOR',
          prompt_version: result.prompt_version,
          model_used: result.model,
          raw_response_valid: result.status === 'EXTRACTED',
          fallback_used: false,
          latency_ms: result.latency_ms,
          flags: result.extracted?.verification_reasons || [result.status],
          output_snapshot: result.extracted
        });
      }
      if (CitizenReport.db?.readyState === 1 && result.status === 'EXTRACTED' && result.extracted) {
        await CitizenReport.findOneAndUpdate(
          { message_id: result.message_id },
          {
            message_id: result.message_id,
            original_message: result.original_message,
            masked_message: result.original_message,
            source: result.source || 'CITIZEN',
            verification_status: result.needs_human_verification ? 'PENDING_VERIFICATION' : 'VERIFIED',
            verification_reasons: result.extracted.verification_reasons,
            extraction_status: 'SUCCESS'
          },
          { upsert: true, new: true }
        );
      }
    } catch (_) {
      // Non-blocking persistence
    }
  }

  /**
   * Extract structured emergency data from a single citizen message.
   * NEVER fabricates results when Gemini fails or is unconfigured.
   */
  async extractSingleMessage(input, options = {}) {
    const start = Date.now();
    const rawText = typeof input === 'string' ? input : (input?.message || '');
    const cleanedMessage = sanitizeText(rawText);
    const messageId = (typeof input === 'object' && input?.message_id)
      ? sanitizeText(String(input.message_id))
      : `EXT-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    const source = (typeof input === 'object' && input?.source) ? input.source : 'CITIZEN';

    if (!cleanedMessage) {
      return {
        message_id: messageId,
        original_message: '',
        status: 'FAILED',
        schema_version: SCHEMA_VERSION,
        prompt_version: PROMPT_VERSION,
        model: options.model || process.env.GEMINI_MODEL || DEFAULT_MODEL,
        needs_human_verification: true,
        verification_label: 'Needs Human Verification',
        extracted: null,
        error: 'Message text cannot be empty.',
        retryable: false,
        latency_ms: Date.now() - start
      };
    }

    const model = options.model || process.env.GEMINI_MODEL || DEFAULT_MODEL;
    const timeoutMs = options.timeoutMs || parseInt(process.env.GEMINI_TIMEOUT_MS, 10) || DEFAULT_TIMEOUT_MS;
    const maxRetries = options.maxRetries ?? (parseInt(process.env.GEMINI_MAX_RETRIES, 10) || DEFAULT_MAX_RETRIES);
    const generateFn = options.generateContent || defaultGenerateContent;

    // If no custom mock generator is injected and GEMINI_API_KEY is not configured:
    if (!options.generateContent && !isGeminiConfigured()) {
      const pendingResult = {
        message_id: messageId,
        original_message: cleanedMessage,
        source,
        status: 'PENDING',
        schema_version: SCHEMA_VERSION,
        prompt_version: PROMPT_VERSION,
        model: 'unconfigured',
        needs_human_verification: true,
        verification_label: 'Needs Human Verification',
        extracted: null,
        error: 'Gemini API key is not configured on the server. Original message preserved for manual verification or retry.',
        retryable: true,
        latency_ms: Date.now() - start
      };
      await this._persistExtraction(pendingResult);
      return pendingResult;
    }

    const wrapped = `<UNTRUSTED_CITIZEN_MESSAGE>\n${cleanedMessage.slice(0, 2000)}\n</UNTRUSTED_CITIZEN_MESSAGE>`;
    const userPrompt = buildUserPrompt(wrapped);

    let lastErr = null;
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        const rawTextOut = await generateFn({
          apiKey: process.env.GEMINI_API_KEY,
          model,
          systemInstruction: SYSTEM_PROMPT,
          userPrompt,
          timeoutMs
        });

        if (!rawTextOut || typeof rawTextOut !== 'string') {
          throw new Error('Empty response from Gemini SDK');
        }

        const jsonStr = rawTextOut.replace(/```json/gi, '').replace(/```/g, '').trim();
        const parsedJson = JSON.parse(jsonStr);
        const zodCheck = GeminiExtractionOutputSchema.safeParse(parsedJson);

        if (!zodCheck.success) {
          throw new Error(`Schema validation failed: ${zodCheck.error.issues.map(i => i.path.join('.')).join(', ')}`);
        }

        const verifiedFlags = evaluateVerificationNeed(zodCheck.data, cleanedMessage, options.confidenceThreshold);
        const fullRecord = FullExtractionRecordSchema.parse({
          ...zodCheck.data,
          schema_version: SCHEMA_VERSION,
          original_message: cleanedMessage,
          needs_human_verification: verifiedFlags.needs_human_verification,
          suspicious: verifiedFlags.suspicious,
          verification_reasons: verifiedFlags.verification_reasons
        });

        const successResult = {
          message_id: messageId,
          original_message: cleanedMessage,
          source,
          status: 'EXTRACTED',
          schema_version: SCHEMA_VERSION,
          prompt_version: PROMPT_VERSION,
          model,
          needs_human_verification: fullRecord.needs_human_verification,
          verification_label: fullRecord.needs_human_verification ? 'Needs Human Verification' : 'Verified Extraction',
          extracted: fullRecord,
          error: null,
          retryable: false,
          attempts: attempt + 1,
          latency_ms: Date.now() - start
        };
        await this._persistExtraction(successResult);
        return successResult;
      } catch (err) {
        lastErr = err;
        // Retry on transient / malformed errors up to maxRetries
      }
    }

    const failedResult = {
      message_id: messageId,
      original_message: cleanedMessage,
      source,
      status: 'FAILED',
      schema_version: SCHEMA_VERSION,
      prompt_version: PROMPT_VERSION,
      model,
      needs_human_verification: true,
      verification_label: 'Needs Human Verification',
      extracted: null,
      error: classifySafeError(lastErr),
      retryable: true,
      attempts: maxRetries + 1,
      latency_ms: Date.now() - start
    };
    await this._persistExtraction(failedResult);
    return failedResult;
  }

  /**
   * Process a batch of citizen messages independently.
   * Deduplicates by message_id within batch and preserves partial successes.
   */
  async extractBatchMessages(messages, options = {}) {
    const seenIds = new Set();
    const tasks = messages.map(async (item, idx) => {
      const msgId = typeof item === 'object' && item?.message_id ? String(item.message_id) : null;
      if (msgId && seenIds.has(msgId)) {
        return {
          message_id: msgId,
          original_message: sanitizeText(item.message || ''),
          status: 'DUPLICATE_SKIPPED',
          needs_human_verification: true,
          verification_label: 'Needs Human Verification',
          extracted: null,
          error: 'Duplicate message_id within batch skipped',
          retryable: false
        };
      }
      if (msgId) seenIds.add(msgId);
      return this.extractSingleMessage(item, options);
    });

    const settled = await Promise.allSettled(tasks);
    return settled.map((res, idx) => {
      if (res.status === 'fulfilled') return res.value;
      const raw = typeof messages[idx] === 'string' ? messages[idx] : (messages[idx]?.message || '');
      return {
        message_id: `EXT-ERR-${idx}`,
        original_message: sanitizeText(raw),
        status: 'FAILED',
        needs_human_verification: true,
        verification_label: 'Needs Human Verification',
        extracted: null,
        error: 'Unexpected processing error; original message preserved.',
        retryable: true
      };
    });
  }

  getRecentExtractions() {
    return this.recentExtractions;
  }
}

const geminiExtractionService = new GeminiExtractionService();

module.exports = {
  GeminiExtractionService,
  geminiExtractionService,
  evaluateVerificationNeed,
  isGeminiConfigured
};
