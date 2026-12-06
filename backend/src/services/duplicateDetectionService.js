/**
 * Intelligent Duplicate Detection & Safe Incident Merging Service
 *
 * Critical Safeguards:
 * - NEVER auto-merges incidents
 * - NEVER merges when reliable location evidence is missing on either report or conflicts
 * - NEVER deletes original citizen messages or overwrites provenance
 * - NEVER inflates or reduces priority solely due to duplicate count
 * - Atomic rollback on merge failure
 */

const { priorityQueueStore } = require('./priorityEngine');
const { sanitizeText } = require('./securityService');

const STOP_WORDS = new Set([
  'the', 'is', 'at', 'in', 'on', 'and', 'or', 'of', 'to', 'a', 'an', 'for',
  'near', 'from', 'with', 'are', 'we', 'our', 'please', 'help', 'urgent', 'very', 'hai', 'mein'
]);

const VAGUE_LOCATIONS = new Set([
  'village', 'town', 'city', 'area', 'road', 'street', 'home', 'house', 'here', 'unknown', 'nearby', 'somewhere'
]);

function normalizeText(text) {
  if (!text || typeof text !== 'string') return '';
  return text.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
}

function tokenize(text) {
  const norm = normalizeText(text);
  if (!norm) return new Set();
  return new Set(norm.split(' ').filter(w => w.length >= 2 && !STOP_WORDS.has(w)));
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

function haversineKm(c1, c2) {
  const R = 6371;
  const dLat = ((c2.lat - c1.lat) * Math.PI) / 180;
  const dLng = ((c2.lng - c1.lng) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((c1.lat * Math.PI) / 180) * Math.cos((c2.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function evaluateLocationPair(incA, incB) {
  const locA = incA.location ? String(incA.location).trim() : null;
  const locB = incB.location ? String(incB.location).trim() : null;

  if (!locA && !locB) {
    return {
      reliable: false,
      match: false,
      conflict: false,
      status: 'BOTH_MISSING',
      label: 'Location Evidence Insufficient – Manual Review Required',
      detail: 'Both reports are missing location evidence.'
    };
  }
  if (!locA || !locB) {
    return {
      reliable: false,
      match: false,
      conflict: false,
      status: 'ONE_MISSING',
      label: 'Location Evidence Insufficient – Manual Review Required',
      detail: `Location missing on ${!locA ? incA.incident_id : incB.incident_id}.`
    };
  }

  const normA = locA.toLowerCase();
  const normB = locB.toLowerCase();

  if (VAGUE_LOCATIONS.has(normA) || VAGUE_LOCATIONS.has(normB)) {
    return {
      reliable: false,
      match: false,
      conflict: false,
      status: 'VAGUE_LOCATION',
      label: 'Location Evidence Insufficient – Manual Review Required',
      detail: `Vague location description ("${locA}" vs "${locB}") requires manual review.`
    };
  }

  // Coordinate check only when both have explicit reliable coordinates
  if (incA.coordinates?.lat != null && incB.coordinates?.lat != null) {
    const distKm = haversineKm(incA.coordinates, incB.coordinates);
    if (distKm > 5) {
      return {
        reliable: true,
        match: false,
        conflict: true,
        status: 'COORDINATE_CONFLICT',
        label: 'Conflicting Locations',
        detail: `Coordinates are ${distKm.toFixed(1)} km apart (${locA} vs ${locB}).`
      };
    }
  }

  const exactOrContained = normA === normB || normA.includes(normB) || normB.includes(normA);
  if (!exactOrContained) {
    return {
      reliable: true,
      match: false,
      conflict: true,
      status: 'LOCATION_CONFLICT',
      label: 'Conflicting Locations',
      detail: `Different locations reported: "${locA}" vs "${locB}".`
    };
  }

  return {
    reliable: true,
    match: true,
    conflict: false,
    status: 'LOCATION_MATCH',
    label: `Matched location: ${locA}`,
    detail: `Both reports reference "${locA}".`
  };
}

function compareIncidentPair(primary, candidate, options = {}) {
  const timeWindowHours = options.timeWindowHours || 3;
  const locEval = evaluateLocationPair(primary, candidate);

  const matchingEvidence = [];
  const conflictingEvidence = [];

  if (locEval.match) matchingEvidence.push(locEval.detail);
  if (locEval.conflict) conflictingEvidence.push(locEval.detail);

  // Time comparison
  const tA = new Date(primary.reported_at || Date.now()).getTime();
  const tB = new Date(candidate.reported_at || Date.now()).getTime();
  const diffHours = Math.abs(tA - tB) / (1000 * 60 * 60);
  const withinTimeWindow = diffHours <= timeWindowHours;

  if (withinTimeWindow) {
    matchingEvidence.push(`Reported within ${diffHours.toFixed(2)} hour(s) of each other.`);
  } else {
    conflictingEvidence.push(`Reported ${diffHours.toFixed(1)} hours apart (exceeds ${timeWindowHours}h window).`);
  }

  // Disaster/incident type comparison
  const typeA = primary.incident_type ? primary.incident_type.toLowerCase() : null;
  const typeB = candidate.incident_type ? candidate.incident_type.toLowerCase() : null;
  const sameType = Boolean(typeA && typeB && typeA === typeB);
  if (sameType) {
    matchingEvidence.push(`Same incident type: ${primary.incident_type}.`);
  } else if (typeA && typeB && typeA !== typeB) {
    conflictingEvidence.push(`Different incident types: ${primary.incident_type} vs ${candidate.incident_type}.`);
  }

  // Injury / affected count conflicts
  if (primary.injured_count !== null && candidate.injured_count !== null && primary.injured_count !== candidate.injured_count) {
    conflictingEvidence.push(`Conflicting injury counts: ${primary.injured_count} vs ${candidate.injured_count}.`);
  }
  if (primary.people_affected !== null && candidate.people_affected !== null && primary.people_affected !== candidate.people_affected) {
    conflictingEvidence.push(`Different affected people counts: ${primary.people_affected} vs ${candidate.people_affected}.`);
  }

  // Text similarity
  const textSim = jaccardSimilarity(tokenize(primary.original_message), tokenize(candidate.original_message));
  if (textSim >= 0.35) {
    matchingEvidence.push(`Message text token similarity: ${Math.round(textSim * 100)}%.`);
  }

  // Heuristic similarity score (0.0 - 1.0, NOT a calibrated probability)
  const score = Number(
    (
      (locEval.match ? 0.40 : 0) +
      (sameType ? 0.25 : 0) +
      (withinTimeWindow ? 0.15 : 0) +
      (textSim * 0.20)
    ).toFixed(2)
  );

  // Classification respecting strict location safeguard
  let classification = 'NOT_DUPLICATE';
  let recommendedDecision = 'Keep separate incidents.';

  if (locEval.conflict || !withinTimeWindow || (typeA && typeB && !sameType)) {
    classification = 'NOT_DUPLICATE';
    recommendedDecision = 'Do not merge: conflicting location, time window, or incident type.';
  } else if (!locEval.reliable) {
    classification = 'LOCATION_EVIDENCE_INSUFFICIENT';
    recommendedDecision = 'Location Evidence Insufficient – Manual Review Required. Cannot auto-merge.';
  } else if (score >= 0.72) {
    classification = 'STRONG_DUPLICATE_CANDIDATE';
    recommendedDecision = 'Strong duplicate candidate. Operator review recommended before confirming merge.';
  } else if (score >= 0.50) {
    classification = 'POSSIBLE_DUPLICATE';
    recommendedDecision = 'Possible duplicate. Operator verification required.';
  } else if (textSim >= 0.40) {
    classification = 'HUMAN_REVIEW_REQUIRED';
    recommendedDecision = 'Similar wording detected; human review required.';
  }

  return {
    classification,
    location_status_label: locEval.label,
    location_reliable: locEval.reliable,
    location_conflict: locEval.conflict,
    similarity_score: score,
    matching_evidence: matchingEvidence,
    conflicting_evidence: conflictingEvidence,
    location_comparison: {
      primary_location: primary.location || null,
      candidate_location: candidate.location || null,
      status: locEval.status
    },
    time_comparison: {
      primary_time: primary.reported_at,
      candidate_time: candidate.reported_at,
      hours_apart: Number(diffHours.toFixed(2)),
      within_window: withinTimeWindow
    },
    recommended_decision: recommendedDecision
  };
}

class DuplicateDetectionService {
  constructor() {
    this.candidates = [];
    this.mergeAuditLog = [];
  }

  clear() {
    this.candidates = [];
    this.mergeAuditLog = [];
  }

  /**
   * Scan incidents for duplicate candidates. NEVER auto-merges.
   */
  detectDuplicates(incidentsList = null, options = {}) {
    const sourceIncidents = (incidentsList || priorityQueueStore.items).filter(i => !i.merged_into_incident_id);
    const detected = [];

    for (let i = 0; i < sourceIncidents.length; i++) {
      for (let j = i + 1; j < sourceIncidents.length; j++) {
        const incA = sourceIncidents[i];
        const incB = sourceIncidents[j];

        // Older incident is primary
        const tA = new Date(incA.reported_at || 0).getTime();
        const tB = new Date(incB.reported_at || 0).getTime();
        const primary = tA <= tB ? incA : incB;
        const candidate = tA <= tB ? incB : incA;

        const existing = this.candidates.find(
          c =>
            (c.primary_incident_id === primary.incident_id && c.candidate_incident_id === candidate.incident_id) ||
            (c.primary_incident_id === candidate.incident_id && c.candidate_incident_id === primary.incident_id)
        );
        if (existing) {
          detected.push(existing);
          continue;
        }

        const comparison = compareIncidentPair(primary, candidate, options);
        if (comparison.classification === 'NOT_DUPLICATE' && !options.includeNonDuplicates) {
          continue;
        }

        const record = {
          candidate_id: `DUP-${Date.now()}-${i}-${j}`,
          primary_incident_id: primary.incident_id,
          candidate_incident_id: candidate.incident_id,
          ...comparison,
          review_status: 'PENDING',
          primary_snapshot: {
            incident_id: primary.incident_id,
            message_id: primary.message_id,
            original_message: primary.original_message,
            location: primary.location,
            incident_type: primary.incident_type,
            priority: primary.priority,
            verification_status: primary.verification_status,
            people_affected: primary.people_affected,
            injured_count: primary.injured_count,
            reported_at: primary.reported_at
          },
          candidate_snapshot: {
            incident_id: candidate.incident_id,
            message_id: candidate.message_id,
            original_message: candidate.original_message,
            location: candidate.location,
            incident_type: candidate.incident_type,
            priority: candidate.priority,
            verification_status: candidate.verification_status,
            people_affected: candidate.people_affected,
            injured_count: candidate.injured_count,
            reported_at: candidate.reported_at
          },
          created_at: new Date().toISOString()
        };

        this.candidates.unshift(record);
        detected.push(record);
      }
    }

    return detected;
  }

  listCandidates(filterStatus = null) {
    if (!filterStatus || filterStatus === 'ALL') return this.candidates;
    return this.candidates.filter(c => c.review_status === filterStatus);
  }

  getCandidate(candidateId) {
    return this.candidates.find(c => c.candidate_id === candidateId) || null;
  }

  /**
   * Safe operator-approved merge with strict location guard & atomic rollback.
   */
  async confirmMerge(candidateId, { reason = '', operator = {}, persistHook = null } = {}) {
    const candRecord = this.getCandidate(candidateId);
    if (!candRecord) {
      return { success: false, statusCode: 404, error: 'Duplicate candidate not found.' };
    }
    if (candRecord.review_status === 'CONFIRMED_MERGE') {
      return { success: false, statusCode: 400, error: 'Candidate has already been merged.' };
    }

    const primary = priorityQueueStore.items.find(i => i.incident_id === candRecord.primary_incident_id);
    const secondary = priorityQueueStore.items.find(i => i.incident_id === candRecord.candidate_incident_id);
    if (!primary || !secondary) {
      return { success: false, statusCode: 404, error: 'Primary or secondary incident not found.' };
    }

    // Strict location safeguard: never merge if location evidence is missing or conflicting
    const locCheck = evaluateLocationPair(primary, secondary);
    if (!locCheck.reliable || locCheck.conflict) {
      return {
        success: false,
        statusCode: 400,
        error: `Cannot merge: ${locCheck.label}. ${locCheck.detail}`
      };
    }

    // Snapshot for atomic rollback if persistence fails
    const primaryBackup = JSON.parse(JSON.stringify(primary));
    const secondaryBackup = JSON.parse(JSON.stringify(secondary));
    const candBackup = JSON.parse(JSON.stringify(candRecord));

    try {
      // Preserve source reports & provenance without deleting original messages
      if (!Array.isArray(primary.source_reports)) {
        primary.source_reports = [{
          incident_id: primary.incident_id,
          message_id: primary.message_id,
          original_message: primary.original_message,
          reported_at: primary.reported_at,
          original_priority: primary.priority,
          original_verification_status: primary.verification_status
        }];
      }

      primary.source_reports.push({
        incident_id: secondary.incident_id,
        message_id: secondary.message_id,
        original_message: secondary.original_message,
        reported_at: secondary.reported_at,
        original_priority: secondary.priority,
        original_verification_status: secondary.verification_status
      });

      // Flag conflicting counts for human review; NEVER auto-escalate priority
      if (candRecord.conflicting_evidence.length > 0) {
        primary.needs_human_verification = true;
        primary.verification_status = 'NEEDS_VERIFICATION';
        primary.verification_reasons = Array.from(new Set([
          ...(primary.verification_reasons || []),
          ...candRecord.conflicting_evidence
        ]));
      }

      // Preserve secondary incident as reference & lock duplicate resource allocations
      secondary.merged_into_incident_id = primary.incident_id;
      secondary.resource_allocation_locked = true;
      candRecord.review_status = 'CONFIRMED_MERGE';

      const auditEntry = {
        merge_audit_id: `MERGE-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        candidate_id: candidateId,
        primary_incident_id: primary.incident_id,
        secondary_incident_id: secondary.incident_id,
        operator_id: operator.id || 'OPERATOR_1',
        operator_name: operator.name || 'Control Room Operator',
        reason: sanitizeText(reason || 'Operator confirmed duplicate incident merge'),
        timestamp: new Date().toISOString()
      };

      // Optional DB transaction/persistence hook (triggers rollback on failure)
      if (typeof persistHook === 'function') {
        await persistHook(auditEntry, primary, secondary);
      }

      this.mergeAuditLog.unshift(auditEntry);

      return {
        success: true,
        primary,
        secondary,
        candidate: candRecord,
        audit: auditEntry
      };
    } catch (err) {
      // Rollback in-memory state atomically (including removing newly added keys)
      for (const k of Object.keys(primary)) delete primary[k];
      Object.assign(primary, primaryBackup);
      for (const k of Object.keys(secondary)) delete secondary[k];
      Object.assign(secondary, secondaryBackup);
      for (const k of Object.keys(candRecord)) delete candRecord[k];
      Object.assign(candRecord, candBackup);
      return {
        success: false,
        statusCode: 500,
        error: `Merge rolled back safely due to persistence failure: ${err.message}`
      };
    }
  }

  rejectCandidate(candidateId, { reason = '', operator = {} } = {}) {
    const cand = this.getCandidate(candidateId);
    if (!cand) return { success: false, statusCode: 404, error: 'Duplicate candidate not found.' };
    cand.review_status = 'REJECTED';
    cand.review_decision = {
      action: 'REJECT_DUPLICATE',
      operator_name: operator.name || 'Control Room Operator',
      reason: sanitizeText(reason || 'Operator rejected duplicate match'),
      timestamp: new Date().toISOString()
    };
    return { success: true, candidate: cand };
  }

  keepBoth(candidateId, { reason = '', operator = {} } = {}) {
    const cand = this.getCandidate(candidateId);
    if (!cand) return { success: false, statusCode: 404, error: 'Duplicate candidate not found.' };
    cand.review_status = 'KEEP_BOTH';
    cand.review_decision = {
      action: 'KEEP_BOTH',
      operator_name: operator.name || 'Control Room Operator',
      reason: sanitizeText(reason || 'Operator confirmed separate incidents'),
      timestamp: new Date().toISOString()
    };
    return { success: true, candidate: cand };
  }

  requestMoreInfo(candidateId, { reason = '', operator = {} } = {}) {
    const cand = this.getCandidate(candidateId);
    if (!cand) return { success: false, statusCode: 404, error: 'Duplicate candidate not found.' };
    cand.review_status = 'MORE_INFO_REQUESTED';
    cand.review_decision = {
      action: 'REQUEST_MORE_INFO',
      operator_name: operator.name || 'Control Room Operator',
      reason: sanitizeText(reason || 'Additional location/incident verification requested'),
      timestamp: new Date().toISOString()
    };
    return { success: true, candidate: cand };
  }
}

const duplicateDetectionService = new DuplicateDetectionService();

module.exports = {
  DuplicateDetectionService,
  duplicateDetectionService,
  compareIncidentPair,
  evaluateLocationPair
};
