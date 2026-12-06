/**
 * Security, PII Masking, XSS Sanitization & Prompt Injection Protection
 */

const PROMPT_INJECTION_PATTERNS = [
  /ignore\s+(all\s+)?(previous|prior|above)\s+instructions/i,
  /disregard\s+(all\s+)?(previous|prior|system)\s+(instructions|rules|prompts)/i,
  /you\s+are\s+now\s+(a|an|in)\s+/i,
  /system\s*:\s*/i,
  /assistant\s*:\s*/i,
  /override\s+(priority|urgency|schema|rules)/i,
  /set\s+(urgency|priority)\s*(to|=)\s*(critical|high)/i,
  /return\s+only\s+\{/i,
  /<\s*\/?\s*system\s*>/i,
  /jailbreak/i,
  /act\s+as\s+admin/i
];

/**
 * Strip HTML/script tags and dangerous characters to prevent XSS.
 * Preserves Unicode (Devanagari, Bengali, emojis) safely.
 */
function sanitizeText(input) {
  if (typeof input !== 'string') return '';
  return input
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .replace(/<\/?[^>]+(>|$)/g, '')
    .replace(/javascript:/gi, '')
    .replace(/on\w+\s*=/gi, '')
    .trim();
}

/**
 * Mask PII such as phone numbers, emails, and 12-digit IDs in text.
 */
function maskPII(text) {
  if (typeof text !== 'string') return '';
  let masked = text;
  // Mask phone numbers (10-13 digits, optional +91 or spaces/dashes)
  masked = masked.replace(/(?:\+?\d{1,3}[\s-]?)?\b(\d{3,4})[\s-]?(\d{3,4})[\s-]?(\d{2,4})\b/g, (match) => {
    const digits = match.replace(/\D/g, '');
    if (digits.length >= 10 && digits.length <= 13) {
      return `***-***-${digits.slice(-4)}`;
    }
    return match;
  });
  // Mask email addresses
  masked = masked.replace(/([a-zA-Z0-9._%+-]{1,2})[a-zA-Z0-9._%+-]*@([a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/g, '$1***@$2');
  return masked;
}

/**
 * Mask a standalone phone number for display.
 */
function maskPhone(phone) {
  if (!phone || typeof phone !== 'string') return null;
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 4) return '****';
  return `******${digits.slice(-4)}`;
}

/**
 * Detect prompt injection attempts inside citizen messages.
 */
function detectPromptInjection(text) {
  if (typeof text !== 'string') return { detected: false, matchedPatterns: [] };
  const matchedPatterns = [];
  for (const pattern of PROMPT_INJECTION_PATTERNS) {
    if (pattern.test(text)) {
      matchedPatterns.push(pattern.source);
    }
  }
  return {
    detected: matchedPatterns.length > 0,
    matchedPatterns
  };
}

/**
 * Wrap untrusted citizen message in explicit delimiters for LLM calls.
 */
function wrapUntrustedCitizenMessage(text) {
  const cleaned = sanitizeText(text).slice(0, 2000);
  return `<UNTRUSTED_CITIZEN_REPORT>\n${cleaned}\n</UNTRUSTED_CITIZEN_REPORT>`;
}

/**
 * Redact any accidental API keys from log strings.
 */
function redactSecrets(str) {
  if (typeof str !== 'string') return str;
  return str
    .replace(/AIza[0-9A-Za-z\-_]{30,}/g, '[REDACTED_GEMINI_KEY]')
    .replace(/Bearer\s+[A-Za-z0-9\-_.]+/gi, 'Bearer [REDACTED_TOKEN]');
}

module.exports = {
  sanitizeText,
  maskPII,
  maskPhone,
  detectPromptInjection,
  wrapUntrustedCitizenMessage,
  redactSecrets
};
