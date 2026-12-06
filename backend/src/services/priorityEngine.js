/**
 * Explainable Emergency Priority Ranking Engine
 * Consumes validated structured extraction data (Prompt 3 schema v1.0.0).
 *
 * Design Principles:
 * - Four priority levels: CRITICAL, HIGH, MEDIUM, LOW
 * - Evidence-based scoring with configurable weights & thresholds
 * - Missing values (null) neither penalize priority nor invent danger
 * - Confidence score NEVER lowers or determines emergency severity
 * - Priority and verification_status are strictly independent fields
 * - Manual overrides preserve original ai_generated_priority + full audit trail
 */

const { localPersistenceStore } = require('./localPersistenceStore');

const PRIORITY_ORDER = {
  CRITICAL: 4,
  HIGH: 3,
  MEDIUM: 2,
  LOW: 1
};

const DEFAULT_WEIGHTS = {
  immediate_life_threat: 35,
  people_trapped: 30,
  injuries: 25,
  vulnerable_at_risk: 15,
  rescue_urgency: 15,
  medical_requirements: 10,
  food_water_requirements: 10,
  affected_people_moderate: 8
};

const DEFAULT_THRESHOLDS = {
  CRITICAL: 70,
  HIGH: 45,
  MEDIUM: 20,
  LOW: 0
};

const LIFE_THREAT_REGEX = /rising\s*water|floodwater\s*rising|unable\s*to\s*escape|imminent\s*collapse|collapse|trapped|drowning|unconscious|cardiac|heart\s*attack|severe\s*bleeding|life[\s-]*threat|critical\s*injur|burning|\bfire\b|gas\s*leak|toxic/i;
const GENERAL_INFO_REGEX = /information|helpline|update|status\s*check|when\s*will|query|contact\s*number/i;

function computePriority(extracted, options = {}) {
  const weights = { ...DEFAULT_WEIGHTS, ...(options.weights || {}) };
  const thresholds = { ...DEFAULT_THRESHOLDS, ...(options.thresholds || {}) };

  // Handle failed/pending extraction (no fabricated risk factors)
  if (!extracted) {
    return {
      priority: 'MEDIUM',
      score: 25,
      reasons: ['Extraction unavailable; assigned default review priority pending operator assessment.'],
      evidence: [],
      risk_factors: ['EXTRACTION_UNAVAILABLE'],
      missing_information: ['location', 'incident_type', 'people_affected'],
      recommended_next_action: 'Operator review required to manually read original citizen message.',
      needs_human_verification: true,
      verification_status: 'NEEDS_VERIFICATION',
      verification_reasons: ['AI extraction unavailable or failed']
    };
  }

  let score = 0;
  const reasons = [];
  const evidence = [];
  const riskFactors = [];

  const summaryAndOriginal = `${extracted.original_message || ''} ${extracted.normalized_summary || ''} ${(extracted.urgency_indicators || []).join(' ')}`;

  // 1. Immediate life-safety threat
  const hasLifeThreatIndicator =
    LIFE_THREAT_REGEX.test(summaryAndOriginal) ||
    (Array.isArray(extracted.urgency_indicators) && extracted.urgency_indicators.some(u => LIFE_THREAT_REGEX.test(u)));

  if (hasLifeThreatIndicator) {
    score += weights.immediate_life_threat;
    riskFactors.push('IMMEDIATE_LIFE_THREAT');
    reasons.push('Immediate threat to life detected in report indicators.');
    if (Array.isArray(extracted.urgency_indicators) && extracted.urgency_indicators.length > 0) {
      evidence.push(`Urgency indicators: ${extracted.urgency_indicators.join(', ')}`);
    } else {
      evidence.push('Explicit life-threatening hazard mentioned in message.');
    }
  }

  // 2. People trapped
  if (typeof extracted.people_trapped === 'number' && extracted.people_trapped > 0) {
    score += weights.people_trapped;
    riskFactors.push('PEOPLE_TRAPPED');
    reasons.push(`${extracted.people_trapped} person(s) reported trapped.`);
    evidence.push(`people_trapped = ${extracted.people_trapped}`);
  }

  // 3. Injuries
  if (typeof extracted.injured_count === 'number' && extracted.injured_count > 0) {
    score += weights.injuries;
    riskFactors.push('INJURIES_REPORTED');
    reasons.push(`${extracted.injured_count} injured person(s) reported.`);
    evidence.push(`injured_count = ${extracted.injured_count}`);
  }

  // 4. Vulnerable people at risk
  if (Array.isArray(extracted.vulnerable_people) && extracted.vulnerable_people.length > 0) {
    score += weights.vulnerable_at_risk;
    riskFactors.push('VULNERABLE_PEOPLE_AT_RISK');
    reasons.push(`Vulnerable people mentioned: ${extracted.vulnerable_people.join(', ')}.`);
    evidence.push(`vulnerable_people = [${extracted.vulnerable_people.join(', ')}]`);
  }

  // 5. Rescue requirements
  if (Array.isArray(extracted.rescue_requirements) && extracted.rescue_requirements.length > 0) {
    score += weights.rescue_urgency;
    riskFactors.push('RESCUE_REQUIRED');
    reasons.push(`Rescue assistance requested: ${extracted.rescue_requirements.join(', ')}.`);
    evidence.push(`rescue_requirements = [${extracted.rescue_requirements.join(', ')}]`);
  }

  // 6. Medical requirements
  if (Array.isArray(extracted.medical_requirements) && extracted.medical_requirements.length > 0) {
    score += weights.medical_requirements;
    riskFactors.push('MEDICAL_NEEDED');
    reasons.push(`Medical support needed: ${extracted.medical_requirements.join(', ')}.`);
    evidence.push(`medical_requirements = [${extracted.medical_requirements.join(', ')}]`);
  }

  // 7. Food & water requirements
  if (Array.isArray(extracted.food_water_requirements) && extracted.food_water_requirements.length > 0) {
    score += weights.food_water_requirements;
    riskFactors.push('FOOD_WATER_NEEDED');
    reasons.push(`Essential supplies requested: ${extracted.food_water_requirements.join(', ')}.`);
    evidence.push(`food_water_requirements = [${extracted.food_water_requirements.join(', ')}]`);
  }

  // 8. Number of affected people (capped contribution; never alone forces CRITICAL)
  if (typeof extracted.people_affected === 'number' && extracted.people_affected >= 5) {
    score += weights.affected_people_moderate;
    riskFactors.push('MULTIPLE_PEOPLE_AFFECTED');
    reasons.push(`${extracted.people_affected} people affected.`);
    evidence.push(`people_affected = ${extracted.people_affected}`);
  }

  // 9. Significant incident type baseline if no other risk factor triggered
  if (extracted.incident_type && /flood|cyclone|earthquake|landslide|fire/i.test(extracted.incident_type) && score < thresholds.MEDIUM) {
    score += 20;
    riskFactors.push('HAZARD_REPORTED');
    reasons.push(`${extracted.incident_type} incident reported.`);
    evidence.push(`incident_type = ${extracted.incident_type}`);
  }

  // 10. Low-priority general info / minor assistance
  if (score === 0 && GENERAL_INFO_REGEX.test(summaryAndOriginal)) {
    reasons.push('General information or minor non-urgent request with no reported threat.');
    evidence.push('No life-safety, trapping, or injury indicators present.');
  } else if (reasons.length === 0) {
    reasons.push('No immediate life-safety threat or urgent resource indicator detected.');
  }

  score = Math.max(0, Math.min(100, Math.round(score)));

  let priority = 'LOW';
  if (score >= thresholds.CRITICAL) {
    priority = 'CRITICAL';
  } else if (score >= thresholds.HIGH) {
    priority = 'HIGH';
  } else if (score >= thresholds.MEDIUM) {
    priority = 'MEDIUM';
  }

  let recommendedNextAction = 'Log report and monitor for updates.';
  if (priority === 'CRITICAL') {
    recommendedNextAction = extracted.needs_human_verification
      ? 'Urgent human verification and immediate rescue/medical coordination.'
      : 'Immediate rescue and medical response coordination (operator approval required).';
  } else if (priority === 'HIGH') {
    recommendedNextAction = extracted.needs_human_verification
      ? 'Prompt operator verification and prepare rescue/medical team allocation.'
      : 'Prepare rescue/medical team assignment for operator approval.';
  } else if (priority === 'MEDIUM') {
    recommendedNextAction = 'Queue for supply/shelter coordination after Critical and High incidents.';
  }

  const verificationStatus = extracted.needs_human_verification ? 'NEEDS_VERIFICATION' : 'VERIFIED';

  return {
    priority,
    score,
    reasons,
    evidence,
    risk_factors: riskFactors,
    missing_information: Array.isArray(extracted.missing_information) ? extracted.missing_information : [],
    recommended_next_action: recommendedNextAction,
    needs_human_verification: Boolean(extracted.needs_human_verification),
    verification_status: verificationStatus,
    verification_reasons: Array.isArray(extracted.verification_reasons) ? extracted.verification_reasons : []
  };
}

class PriorityQueueStore {
  constructor() {
    const saved = localPersistenceStore.loadState();
    this.items = Array.isArray(saved?.priorityQueueItems) ? saved.priorityQueueItems : [];
  }

  _persist() {
    localPersistenceStore.saveState({ priorityQueueItems: this.items });
  }

  clear() {
    this.items = [];
    this._persist();
  }

  enqueueFromExtraction(extractionResult, options = {}) {
    const assessment = computePriority(extractionResult.extracted, options);
    const incidentId = extractionResult.incident_id || `PRI-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    const timestamp = extractionResult.timestamp || new Date().toISOString();

    const entry = {
      incident_id: incidentId,
      message_id: extractionResult.message_id,
      original_message: extractionResult.original_message,
      detected_language: extractionResult.extracted?.detected_language || 'Unknown',
      incident_type: extractionResult.extracted?.incident_type || null,
      location: extractionResult.extracted?.location || null,
      people_affected: extractionResult.extracted?.people_affected ?? null,
      people_trapped: extractionResult.extracted?.people_trapped ?? null,
      injured_count: extractionResult.extracted?.injured_count ?? null,
      extraction_confidence: extractionResult.extracted?.extraction_confidence ?? null,
      suspicious: extractionResult.extracted?.suspicious || false,
      priority: assessment.priority,
      ai_generated_priority: assessment.priority,
      score: assessment.score,
      reasons: assessment.reasons,
      evidence: assessment.evidence,
      risk_factors: assessment.risk_factors,
      missing_information: assessment.missing_information,
      recommended_next_action: assessment.recommended_next_action,
      needs_human_verification: assessment.needs_human_verification,
      verification_status: assessment.verification_status,
      verification_reasons: assessment.verification_reasons,
      is_overridden: false,
      override_history: [],
      reported_at: timestamp
    };

    const existingIdx = this.items.findIndex(i => i.message_id === entry.message_id);
    if (existingIdx >= 0) {
      this.items[existingIdx] = entry;
    } else {
      this.items.unshift(entry);
    }
    this._persist();

    return entry;
  }

  overridePriority(incidentId, { new_priority, reason, operator = {} }) {
    const valid = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'];
    if (!valid.includes(new_priority)) {
      return { success: false, error: `Invalid priority "${new_priority}". Must be CRITICAL, HIGH, MEDIUM, or LOW.` };
    }
    if (!reason || typeof reason !== 'string' || !reason.trim()) {
      return { success: false, error: 'A reason is required for manual priority override.' };
    }

    const item = this.items.find(i => i.incident_id === incidentId || i.message_id === incidentId);
    if (!item) {
      return { success: false, error: 'Incident not found in priority queue.' };
    }

    const previousPriority = item.priority;
    const overrideRecord = {
      previous_priority: previousPriority,
      new_priority,
      operator_action: 'MANUAL_PRIORITY_OVERRIDE',
      operator_id: operator.id || 'OPERATOR_1',
      operator_name: operator.name || 'Control Room Operator',
      reason: reason.trim(),
      timestamp: new Date().toISOString()
    };

    item.priority = new_priority;
    item.is_overridden = true;
    item.override_history.unshift(overrideRecord);
    this._persist();

    return {
      success: true,
      item,
      override: overrideRecord
    };
  }

  queryQueue(query = {}) {
    const {
      priority,
      verification_status,
      location,
      search,
      sort_by = 'rank',
      sort_dir = 'desc',
      page = 1,
      limit = 20
    } = query;

    const counts = {
      CRITICAL: this.items.filter(i => i.priority === 'CRITICAL').length,
      HIGH: this.items.filter(i => i.priority === 'HIGH').length,
      MEDIUM: this.items.filter(i => i.priority === 'MEDIUM').length,
      LOW: this.items.filter(i => i.priority === 'LOW').length,
      total: this.items.length
    };

    let filtered = [...this.items];

    if (priority && priority !== 'ALL') {
      const allowed = String(priority).split(',').map(s => s.trim().toUpperCase());
      filtered = filtered.filter(i => allowed.includes(i.priority));
    }

    if (verification_status && verification_status !== 'ALL') {
      filtered = filtered.filter(i => i.verification_status === verification_status);
    }

    if (location && String(location).trim()) {
      const locQ = String(location).trim().toLowerCase();
      filtered = filtered.filter(i => i.location && i.location.toLowerCase().includes(locQ));
    }

    if (search && String(search).trim()) {
      const q = String(search).trim().toLowerCase();
      filtered = filtered.filter(i => {
        const hay = `${i.incident_id} ${i.message_id} ${i.original_message} ${i.location || ''} ${i.incident_type || ''} ${i.reasons.join(' ')}`.toLowerCase();
        return hay.includes(q);
      });
    }

    // Default ordering:
    // 1. Priority level (CRITICAL > HIGH > MEDIUM > LOW)
    // 2. Risk factor count & numeric score descending
    // 3. Report timestamp ascending (FIFO tie-breaker: earlier report first)
    filtered.sort((a, b) => {
      if (sort_by === 'timestamp') {
        const diff = new Date(a.reported_at).getTime() - new Date(b.reported_at).getTime();
        return sort_dir === 'asc' ? diff : -diff;
      }
      if (sort_by === 'score') {
        const diff = a.score - b.score;
        return sort_dir === 'asc' ? diff : -diff;
      }

      const priDiff = PRIORITY_ORDER[b.priority] - PRIORITY_ORDER[a.priority];
      if (priDiff !== 0) return priDiff;

      const riskDiff = b.risk_factors.length - a.risk_factors.length;
      if (riskDiff !== 0) return riskDiff;

      const scoreDiff = b.score - a.score;
      if (scoreDiff !== 0) return scoreDiff;

      return new Date(a.reported_at).getTime() - new Date(b.reported_at).getTime();
    });

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.max(1, Math.min(100, parseInt(limit, 10) || 20));
    const startIdx = (pageNum - 1) * limitNum;
    const paginated = filtered.slice(startIdx, startIdx + limitNum);

    return {
      counts,
      total_filtered: filtered.length,
      page: pageNum,
      limit: limitNum,
      total_pages: Math.max(1, Math.ceil(filtered.length / limitNum)),
      items: paginated
    };
  }
}

const priorityQueueStore = new PriorityQueueStore();

module.exports = {
  computePriority,
  PriorityQueueStore,
  priorityQueueStore,
  PRIORITY_ORDER,
  DEFAULT_WEIGHTS,
  DEFAULT_THRESHOLDS
};
