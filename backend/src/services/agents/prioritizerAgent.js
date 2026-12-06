/**
 * AGENT 2: PRIORITIZER
 * Version: prioritizer-v1.1.0
 *
 * Responsibilities:
 * - Calculate emergency priority (Critical, High, Medium, Low)
 * - Consider reported injuries, people trapped, immediate threats to life,
 *   resource requirements, confidence, and missing information
 * - Generate a human-readable explanation for non-technical operators
 * - NEVER assign priority based only on message length or emotional language
 */

const AGENT_NAME = 'PRIORITIZER';
const PROMPT_VERSION = 'prioritizer-v1.1.0';

function runPrioritizerAgent(extracted, context = {}) {
  const start = Date.now();
  const rawMessage = (context.rawMessage || '').toLowerCase();
  const disasterType = context.disasterType || 'Unknown';

  let score = 15; // Base score
  const reasons = [];

  // 1. Reported injuries
  if (typeof extracted.injuries === 'number' && extracted.injuries > 0) {
    const injuryPts = Math.min(35, extracted.injuries * 10);
    score += injuryPts;
    reasons.push(`${extracted.injuries} injured person(s) reported (+${injuryPts})`);
  }

  // 2. People affected / trapped
  const hasTrapped = /trapped|traped|stranded|stuck|under rubble|atke|fase|phanse|फंसे|আটকে|drowning|doob|ডুবে/.test(rawMessage);
  if (hasTrapped) {
    score += 30;
    reasons.push('people reported trapped or in immediate danger (+30)');
  }
  if (typeof extracted.people_affected === 'number' && extracted.people_affected > 0) {
    const peoplePts = Math.min(20, extracted.people_affected * 3);
    score += peoplePts;
    reasons.push(`${extracted.people_affected} people affected (+${peoplePts})`);
  }

  // 3. Immediate threats to life (concrete physical hazards, NOT emotional punctuation)
  const lifeThreatHazards = [];
  if (/building collapse|collapsed|structural|rubble|ধস|मलबे/.test(rawMessage)) lifeThreatHazards.push('structural collapse');
  if (/fire|blaze|smoke|burn|aag|agun|आग|আগুন/.test(rawMessage)) lifeThreatHazards.push('active fire');
  if (/deep water|rising water|submerged|flood|bonna|बाढ़|বন্যা/.test(rawMessage)) lifeThreatHazards.push('flooding hazard');
  if (/cardiac|unconscious|not breathing|heart attack|bleeding/.test(rawMessage)) lifeThreatHazards.push('critical medical distress');
  if (/chemical|gas leak|toxic|hazmat/.test(rawMessage)) lifeThreatHazards.push('hazardous material exposure');

  if (lifeThreatHazards.length > 0) {
    score += 20;
    reasons.push(`immediate life-safety hazard: ${lifeThreatHazards.join(', ')} (+20)`);
  } else if (disasterType !== 'Unknown') {
    score += 10;
    reasons.push(`classified disaster type: ${disasterType} (+10)`);
  }

  // 4. Resource requirements
  const resources = Array.isArray(extracted.resources_needed) ? extracted.resources_needed : [];
  if (resources.includes('ambulance') || resources.includes('rescue_team') || resources.includes('boat')) {
    score += 10;
    reasons.push(`urgent response units needed: ${resources.join(', ')} (+10)`);
  } else if (resources.length > 0) {
    score += 5;
    reasons.push(`support resources requested: ${resources.join(', ')} (+5)`);
  }

  // 5. Missing info / low confidence / suspicious penalty (never inflate unverified noise)
  if (!extracted.location) {
    reasons.push('location missing (requires operator verification)');
  }
  if (extracted.suspicious) {
    score = Math.min(score, 40);
    reasons.push('capped priority pending verification due to suspicious indicators');
  }
  if (typeof extracted.confidence === 'number' && extracted.confidence < 0.5) {
    score = Math.max(10, score - 10);
    reasons.push('low AI confidence (-10)');
  }

  score = Math.max(0, Math.min(100, Math.round(score)));

  let priority = 'Low';
  if (score >= 75) priority = 'Critical';
  else if (score >= 50) priority = 'High';
  else if (score >= 30) priority = 'Medium';
  else priority = 'Low';

  const humanReason = reasons.length > 0
    ? `Assigned ${priority} priority (score ${score}/100): ${reasons.join('; ')}.`
    : `Assigned ${priority} priority (score ${score}/100) based on limited available details.`;

  return {
    agent: AGENT_NAME,
    promptVersion: PROMPT_VERSION,
    priority,
    priorityScore: score,
    reason: humanReason,
    factors: reasons,
    latencyMs: Date.now() - start
  };
}

module.exports = {
  runPrioritizerAgent,
  AGENT_NAME,
  PROMPT_VERSION
};
