/**
 * AGENT 3: DEDUPLICATOR
 * Version: deduplicator-v1.1.0
 *
 * Responsibilities:
 * - Identify duplicate incident reports
 * - Compare location evidence, incident descriptions, and timestamps
 * - CRITICAL: NEVER merge two reports if reliable location evidence is missing on either report
 * - Maintain links to all original reports when incidents are merged
 * - Never delete original citizen messages
 */

const AGENT_NAME = 'DEDUPLICATOR';
const PROMPT_VERSION = 'deduplicator-v1.1.0';

const STOP_WORDS = new Set([
  'the', 'is', 'at', 'in', 'on', 'and', 'or', 'of', 'to', 'a', 'an', 'for',
  'near', 'from', 'with', 'are', 'we', 'our', 'please', 'help', 'urgent', 'very'
]);

function tokenize(text) {
  if (!text || typeof text !== 'string') return new Set();
  return new Set(
    text
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .split(/\s+/)
      .filter(w => w.length >= 3 && !STOP_WORDS.has(w))
  );
}

function jaccardSimilarity(setA, setB) {
  if (setA.size === 0 || setB.size === 0) return 0;
  let intersection = 0;
  for (const item of setA) {
    if (setB.has(item)) intersection++;
  }
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

function runDeduplicatorAgent(candidateReport, existingIncidents = [], options = {}) {
  const start = Date.now();
  const timeWindowMs = options.timeWindowMs || 2 * 60 * 60 * 1000; // 2 hours default

  const candidateLoc = candidateReport.extracted?.location
    ? candidateReport.extracted.location.trim().toLowerCase()
    : null;

  // CRITICAL RULE: Never merge two reports if reliable location evidence is missing
  if (!candidateLoc) {
    return {
      agent: AGENT_NAME,
      promptVersion: PROMPT_VERSION,
      isDuplicate: false,
      uncertainMatch: false,
      matchedIncidentId: null,
      similarityScore: 0,
      reason: 'Reliable location evidence is missing; cannot merge report.',
      latencyMs: Date.now() - start
    };
  }

  const candidateTokens = tokenize(candidateReport.original_message);
  const candidateTime = new Date(candidateReport.submitted_at || Date.now()).getTime();
  const candidateDisaster = candidateReport.disaster_type || 'Unknown';

  let bestMatch = null;
  let bestScore = 0;

  for (const inc of existingIncidents) {
    if (inc.status === 'REJECTED' || inc.status === 'RESOLVED') continue;

    const incLoc = (inc.locationName || inc.address || inc.extracted_location || '').trim().toLowerCase();
    // Never merge against an incident without reliable location evidence
    if (!incLoc) continue;

    const incTime = new Date(inc.reportedAt || inc.createdAt || Date.now()).getTime();
    if (Math.abs(candidateTime - incTime) > timeWindowMs) continue;

    const locationMatch = incLoc === candidateLoc || incLoc.includes(candidateLoc) || candidateLoc.includes(incLoc);
    if (!locationMatch) continue;

    const incTokens = tokenize(inc.description || inc.originalMessage || inc.original_message || '');
    const textSim = jaccardSimilarity(candidateTokens, incTokens);
    const sameDisaster = candidateDisaster !== 'Unknown' && inc.disasterType && inc.disasterType === candidateDisaster;

    // Combined score: location match (0.45) + disaster match (0.25) + text similarity (0.30)
    const combined = 0.45 + (sameDisaster ? 0.25 : 0) + (textSim * 0.30);

    if (combined > bestScore) {
      bestScore = combined;
      bestMatch = inc;
    }
  }

  if (bestMatch && bestScore >= 0.72) {
    return {
      agent: AGENT_NAME,
      promptVersion: PROMPT_VERSION,
      isDuplicate: true,
      uncertainMatch: false,
      matchedIncidentId: bestMatch.incidentId,
      similarityScore: Number(bestScore.toFixed(2)),
      reason: `Matched existing incident ${bestMatch.incidentId} at "${candidateReport.extracted.location}" within time window (score ${bestScore.toFixed(2)}).`,
      latencyMs: Date.now() - start
    };
  }

  if (bestMatch && bestScore >= 0.55) {
    return {
      agent: AGENT_NAME,
      promptVersion: PROMPT_VERSION,
      isDuplicate: false,
      uncertainMatch: true,
      matchedIncidentId: bestMatch.incidentId,
      similarityScore: Number(bestScore.toFixed(2)),
      reason: `Possible duplicate of ${bestMatch.incidentId} at "${candidateReport.extracted.location}" (score ${bestScore.toFixed(2)}); flagged for human verification.`,
      latencyMs: Date.now() - start
    };
  }

  return {
    agent: AGENT_NAME,
    promptVersion: PROMPT_VERSION,
    isDuplicate: false,
    uncertainMatch: false,
    matchedIncidentId: null,
    similarityScore: Number(bestScore.toFixed(2)),
    reason: 'No matching duplicate incident found.',
    latencyMs: Date.now() - start
  };
}

module.exports = {
  runDeduplicatorAgent,
  AGENT_NAME,
  PROMPT_VERSION
};
