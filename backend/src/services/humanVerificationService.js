/**
 * Human Verification System (Phase 7)
 *
 * Verification States:
 * - PENDING_VERIFICATION
 * - VERIFIED
 * - REJECTED
 * - NEEDS_MORE_INFORMATION
 *
 * Operator Actions:
 * 1. CONFIRM
 * 2. EDIT (preserves original AI extraction, stores corrected fields separately)
 * 3. REJECT (keeps in audit history)
 * 4. REQUEST_MORE_INFORMATION
 * 5. RESTORE (authorized operators can restore rejected reports)
 */

const { priorityQueueStore } = require('./priorityEngine');
const { resourceRecommendationService } = require('./resourceRecommendationService');
const { sanitizeText } = require('./securityService');
const { VERIFIED_LOCATION_COORDS } = require('./agents/extractorAgent');

const VERIFICATION_STATES = [
  'PENDING_VERIFICATION',
  'VERIFIED',
  'REJECTED',
  'NEEDS_MORE_INFORMATION'
];

class HumanVerificationService {
  constructor() {
    this.auditHistory = [];
  }

  clear() {
    this.auditHistory = [];
  }

  _normalizeState(item) {
    if (!item.verification_state) {
      item.verification_state = item.verification_status === 'VERIFIED' ? 'VERIFIED' : 'PENDING_VERIFICATION';
    }
    return item.verification_state;
  }

  performAction(incidentId, { action, reason = '', editedFields = {}, operator = {} }) {
    const item = priorityQueueStore.items.find(i => i.incident_id === incidentId || i.message_id === incidentId);
    if (!item) {
      return { success: false, statusCode: 404, error: 'Incident not found.' };
    }

    const previousState = this._normalizeState(item);
    const act = String(action || '').toUpperCase();
    const cleanReason = sanitizeText(reason || '');
    const opId = operator.id || 'OPERATOR_1';
    const opName = operator.name || 'Control Room Operator';

    // Preserve original AI extraction snapshot once
    if (!item.original_ai_extraction) {
      item.original_ai_extraction = {
        location: item.location,
        people_affected: item.people_affected,
        people_trapped: item.people_trapped,
        injured_count: item.injured_count,
        incident_type: item.incident_type,
        priority: item.ai_generated_priority
      };
    }

    let newState = previousState;
    const changes = {};

    if (act === 'CONFIRM') {
      newState = 'VERIFIED';
      item.verification_status = 'VERIFIED';
      item.needs_human_verification = false;
    } else if (act === 'EDIT') {
      const allowed = ['location', 'people_affected', 'people_trapped', 'injured_count', 'incident_type', 'coordinates'];
      const corrected = { ...(item.operator_edited_fields || {}) };
      for (const key of allowed) {
        if (editedFields[key] !== undefined) {
          changes[key] = { from: item[key] ?? null, to: editedFields[key] };
          item[key] = editedFields[key];
          corrected[key] = editedFields[key];
        }
      }
      // Only attach coordinates if explicitly provided or matched to verified hub
      if (editedFields.location && !editedFields.coordinates) {
        const known = VERIFIED_LOCATION_COORDS[String(editedFields.location).toLowerCase()];
        if (known) {
          item.coordinates = { lat: known.lat, lng: known.lng };
        }
      }
      item.operator_edited_fields = corrected;
      newState = 'VERIFIED';
      item.verification_status = 'VERIFIED';
      item.needs_human_verification = false;
    } else if (act === 'REJECT') {
      if (!cleanReason) {
        return { success: false, statusCode: 400, error: 'A rejection reason is required.' };
      }
      newState = 'REJECTED';
      item.verification_status = 'REJECTED';
      item.needs_human_verification = false;
    } else if (act === 'REQUEST_MORE_INFORMATION') {
      newState = 'NEEDS_MORE_INFORMATION';
      item.verification_status = 'NEEDS_VERIFICATION';
      item.needs_human_verification = true;
    } else if (act === 'RESTORE') {
      if (previousState !== 'REJECTED') {
        return { success: false, statusCode: 400, error: 'Only REJECTED reports can be restored.' };
      }
      newState = 'PENDING_VERIFICATION';
      item.verification_status = 'NEEDS_VERIFICATION';
      item.needs_human_verification = true;
    } else {
      return {
        success: false,
        statusCode: 400,
        error: 'Invalid action. Use CONFIRM, EDIT, REJECT, REQUEST_MORE_INFORMATION, or RESTORE.'
      };
    }

    item.verification_state = newState;

    const auditEntry = {
      verification_audit_id: `VER-V1-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      incident_id: item.incident_id,
      message_id: item.message_id,
      action: act,
      previous_state: previousState,
      new_state: newState,
      operator_id: opId,
      operator_name: opName,
      reason: cleanReason,
      changes,
      timestamp: new Date().toISOString()
    };

    if (!Array.isArray(item.verification_history)) {
      item.verification_history = [];
    }
    item.verification_history.unshift(auditEntry);
    this.auditHistory.unshift(auditEntry);

    // Generate proposed resource recommendation when verified (never auto-dispatches)
    let recommendation = null;
    if (newState === 'VERIFIED' && !item.resource_allocation_locked) {
      const recRes = resourceRecommendationService.generateRecommendation(item);
      if (recRes.success) {
        recommendation = recRes.recommendation;
      }
    }

    return {
      success: true,
      incident: item,
      audit: auditEntry,
      recommendation
    };
  }
}

const humanVerificationService = new HumanVerificationService();

module.exports = {
  HumanVerificationService,
  humanVerificationService,
  VERIFICATION_STATES
};
