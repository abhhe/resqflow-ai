/**
 * Disaster Pipeline Service
 * Orchestrates the 5-Agent Processing Architecture:
 * 1. EXTRACTOR
 * 2. DEDUPLICATOR
 * 3. PRIORITIZER
 * 4. AUDITOR
 * 5. PLANNER (for verified incidents, suggestions only)
 */

const { runExtractorAgent, VERIFIED_LOCATION_COORDS } = require('./agents/extractorAgent');
const { runPrioritizerAgent } = require('./agents/prioritizerAgent');
const { runDeduplicatorAgent } = require('./agents/deduplicatorAgent');
const { runPlannerAgent } = require('./agents/plannerAgent');
const { runAuditorAgent } = require('./agents/auditorAgent');
const { sanitizeText, maskPII, maskPhone } = require('./securityService');
const { EVALUATION_DATASET } = require('../seed/evaluationDataset');
const { SIMULATION_NIGHT_EVENTS } = require('../seed/simulationNightData');

// Safe optional Mongoose persistence (works with or without live MongoDB)
const CitizenReport = require('../models/CitizenReport');
const VerificationRecord = require('../models/VerificationRecord');
const AIProcessingLog = require('../models/AIProcessingLog');
const ResourceRecommendation = require('../models/ResourceRecommendation');

function getInitialDisasterResources() {
  return [
    { id: 'RES-TEAM-01', type: 'rescue_team', name: 'NDRF Alpha Rescue Team', location: 'Kukatpally', totalUnits: 3, availableUnits: 3, capacityScore: 95, status: 'AVAILABLE' },
    { id: 'RES-TEAM-02', type: 'rescue_team', name: 'SDRF Swift Rescue Squad', location: 'Ameerpet', totalUnits: 2, availableUnits: 2, capacityScore: 90, status: 'AVAILABLE' },
    { id: 'AMB-UNIT-01', type: 'ambulance', name: 'ALS Ambulance Fleet North', location: 'Kukatpally', totalUnits: 4, availableUnits: 4, capacityScore: 92, status: 'AVAILABLE' },
    { id: 'AMB-UNIT-02', type: 'ambulance', name: 'ALS Ambulance Fleet Central', location: 'Ameerpet', totalUnits: 3, availableUnits: 3, capacityScore: 90, status: 'AVAILABLE' },
    { id: 'MED-TEAM-01', type: 'medical_team', name: 'Mobile Trauma Medical Unit', location: 'Erragadda', totalUnits: 2, availableUnits: 2, capacityScore: 94, status: 'AVAILABLE' },
    { id: 'FOOD-TEAM-01', type: 'food_team', name: 'Rapid Food Distribution Unit', location: 'Miyapur', totalUnits: 3, availableUnits: 3, capacityScore: 85, status: 'AVAILABLE' },
    { id: 'WATER-SUP-01', type: 'drinking_water', name: 'Potable Water Tanker Convoy', location: 'JNTU', totalUnits: 4, availableUnits: 4, capacityScore: 88, status: 'AVAILABLE' },
    { id: 'BOAT-UNIT-01', type: 'boat', name: 'Inflatable Flood Rescue Boats', location: 'KPHB', totalUnits: 3, availableUnits: 3, capacityScore: 96, status: 'AVAILABLE' },
    { id: 'SHELTER-01', type: 'emergency_shelter', name: 'Kukatpally Relief Shelter', location: 'Kukatpally', totalUnits: 2, availableUnits: 2, capacityScore: 86, status: 'AVAILABLE' },
    { id: 'SHELTER-02', type: 'emergency_shelter', name: 'Salt Lake Community Shelter', location: 'Salt Lake', totalUnits: 2, availableUnits: 2, capacityScore: 86, status: 'AVAILABLE' },
    { id: 'FIRE-TEAM-01', type: 'fire_team', name: 'Fire & Thermal Suppression Squad', location: 'Ameerpet', totalUnits: 3, availableUnits: 3, capacityScore: 95, status: 'AVAILABLE' },
    { id: 'POLICE-TRF-01', type: 'police_traffic', name: 'Traffic Police Clearance Unit', location: 'Kukatpally', totalUnits: 4, availableUnits: 4, capacityScore: 92, status: 'AVAILABLE' }
  ];
}

class DisasterPipelineService {
  constructor() {
    this.resetAll();
  }

  resetAll() {
    this.reports = [];
    this.incidents = [];
    this.verificationRecords = [];
    this.aiLogs = [];
    this.recommendations = [];
    this.activityFeed = [];
    this.resources = getInitialDisasterResources();
    this.lastEvaluation = null;
    this.simulation = {
      session_id: `SIM-${Date.now()}`,
      status: 'IDLE',
      current_step: 0,
      total_steps: SIMULATION_NIGHT_EVENTS.length,
      started_at: null,
      timer: null
    };
  }

  _logActivity(type, message, meta = {}) {
    this.activityFeed.unshift({
      id: `ACT-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      type,
      message,
      meta,
      timestamp: new Date().toISOString()
    });
    if (this.activityFeed.length > 100) {
      this.activityFeed.length = 100;
    }
  }

  async _persistLog(messageId, agentResult, extra = {}) {
    const entry = {
      log_id: `LOG-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
      message_id: messageId,
      agent_name: agentResult.agent,
      prompt_version: agentResult.promptVersion,
      model_used: agentResult.modelUsed || 'rule-engine',
      raw_response_valid: extra.rawResponseValid !== undefined ? extra.rawResponseValid : true,
      fallback_used: Boolean(agentResult.fallbackUsed),
      latency_ms: agentResult.latencyMs || 0,
      flags: agentResult.flags || [],
      output_snapshot: extra.snapshot || null,
      created_at: new Date().toISOString()
    };
    this.aiLogs.unshift(entry);
    if (this.aiLogs.length > 500) this.aiLogs.length = 500;

    try {
      if (AIProcessingLog.db?.readyState === 1) {
        await AIProcessingLog.create(entry);
      }
    } catch (_) {
      // Safe non-blocking persistence
    }
    return entry;
  }

  /**
   * Process a single citizen emergency message through the 5-agent pipeline.
   */
  async processSingleReport(payload, options = {}) {
    const rawText = sanitizeText(payload.message || payload.description || '');
    const messageId = payload.message_id || `MSG-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const maskedMessage = maskPII(rawText);
    const maskedPhone = maskPhone(payload.reporter_phone || payload.reporterPhone);
    const source = payload.source || 'CITIZEN';
    const isSimulated = Boolean(payload.is_simulated || source === 'SIMULATION');

    // AGENT 1: EXTRACTOR
    const extractorRes = await runExtractorAgent(rawText, messageId, options);
    await this._persistLog(messageId, extractorRes, {
      rawResponseValid: extractorRes.extractionStatus !== 'FAILED',
      snapshot: extractorRes.extracted
    });

    // AGENT 3: DEDUPLICATOR (runs before incident creation to check existing incidents)
    const candidateForDedup = {
      message_id: messageId,
      original_message: rawText,
      extracted: extractorRes.extracted,
      disaster_type: extractorRes.disaster_type,
      submitted_at: new Date().toISOString()
    };
    const dedupRes = runDeduplicatorAgent(candidateForDedup, this.incidents);
    await this._persistLog(messageId, dedupRes, { snapshot: { isDuplicate: dedupRes.isDuplicate, matchedIncidentId: dedupRes.matchedIncidentId } });

    // AGENT 2: PRIORITIZER
    const prioritizerRes = runPrioritizerAgent(extractorRes.extracted, {
      rawMessage: rawText,
      disasterType: extractorRes.disaster_type
    });
    await this._persistLog(messageId, prioritizerRes, { snapshot: { priority: prioritizerRes.priority, score: prioritizerRes.priorityScore } });

    // Sync urgency from prioritizer (unless suspicious/unknown)
    const extractedWithPriority = {
      ...extractorRes.extracted,
      urgency: extractorRes.extractionStatus === 'FAILED' ? 'Unknown' : prioritizerRes.priority,
      reason: prioritizerRes.reason
    };

    // AGENT 5: AUDITOR
    const auditorRes = runAuditorAgent(rawText, { ...extractorRes, extracted: extractedWithPriority }, dedupRes);
    await this._persistLog(messageId, auditorRes, {
      snapshot: {
        verificationRequired: auditorRes.verificationRequired,
        flags: auditorRes.flags,
        hallucinationRisk: auditorRes.hallucinationRisk
      }
    });

    const finalExtracted = auditorRes.auditedExtracted;
    const verificationStatus = auditorRes.verificationRequired ? 'PENDING_VERIFICATION' : 'VERIFIED';

    let incidentId = null;
    let linkedIncident = null;

    if (dedupRes.isDuplicate && dedupRes.matchedIncidentId) {
      incidentId = dedupRes.matchedIncidentId;
      linkedIncident = this.incidents.find(i => i.incidentId === incidentId);
      if (linkedIncident) {
        if (!linkedIncident.sourceReports.includes(messageId)) {
          linkedIncident.sourceReports.push(messageId);
        }
        linkedIncident.duplicateCount = linkedIncident.sourceReports.length - 1;
        // Escalate people_affected if duplicate reports higher verified count
        if (typeof finalExtracted.people_affected === 'number' && (linkedIncident.peopleAffected === null || finalExtracted.people_affected > linkedIncident.peopleAffected)) {
          linkedIncident.peopleAffected = finalExtracted.people_affected;
        }
      }
    } else {
      incidentId = `INC-${Date.now().toString().slice(-6)}-${Math.floor(Math.random() * 100)}`;
      const locCoords = finalExtracted.location && VERIFIED_LOCATION_COORDS[finalExtracted.location.toLowerCase()]
        ? VERIFIED_LOCATION_COORDS[finalExtracted.location.toLowerCase()]
        : extractorRes.coordinates;

      linkedIncident = {
        incidentId,
        primaryMessageId: messageId,
        sourceReports: [messageId],
        duplicateCount: 0,
        originalMessage: maskedMessage,
        language: finalExtracted.language,
        disasterType: extractorRes.disaster_type,
        locationName: finalExtracted.location,
        coordinates: locCoords ? { lat: locCoords.lat, lng: locCoords.lng } : null,
        peopleAffected: finalExtracted.people_affected,
        injuries: finalExtracted.injuries,
        resourcesNeeded: finalExtracted.resources_needed,
        priorityCategory: finalExtracted.urgency === 'Unknown' ? 'Low' : finalExtracted.urgency,
        priorityScore: prioritizerRes.priorityScore,
        priorityReason: prioritizerRes.reason,
        confidence: finalExtracted.confidence,
        suspicious: finalExtracted.suspicious,
        verificationStatus,
        verificationReasons: auditorRes.verificationReasons,
        isSimulated,
        status: verificationStatus === 'VERIFIED' ? 'VERIFIED' : 'PENDING_VERIFICATION',
        reportedAt: new Date().toISOString()
      };
      this.incidents.unshift(linkedIncident);
    }

    const reportRecord = {
      message_id: messageId,
      original_message: rawText,
      masked_message: maskedMessage,
      reporter_name: sanitizeText(payload.reporter_name || payload.reporterName || 'Anonymous Citizen'),
      reporter_phone_masked: maskedPhone,
      source,
      is_simulated: isSimulated,
      simulation_session_id: payload.simulation_session_id || null,
      disaster_type: extractorRes.disaster_type,
      extracted_data: finalExtracted,
      extraction_status: extractorRes.extractionStatus,
      verification_status: verificationStatus,
      verification_reasons: auditorRes.verificationReasons,
      incident_id: incidentId,
      duplicate_of_incident_id: dedupRes.isDuplicate ? incidentId : null,
      submitted_at: new Date().toISOString()
    };

    this.reports.unshift(reportRecord);

    try {
      if (CitizenReport.db?.readyState === 1) {
        await CitizenReport.create(reportRecord);
      }
    } catch (_) {
      // Safe non-blocking DB sync
    }

    // AGENT 4: PLANNER (only for verified incidents, suggestions only)
    let plannerRes = null;
    if (linkedIncident && linkedIncident.verificationStatus === 'VERIFIED') {
      plannerRes = runPlannerAgent(linkedIncident, { resources: this.resources });
      await this._persistLog(messageId, plannerRes, { snapshot: plannerRes.recommendation });
      if (plannerRes.recommendation) {
        this.recommendations.unshift(plannerRes.recommendation);
        try {
          if (ResourceRecommendation.db?.readyState === 1) {
            await ResourceRecommendation.create(plannerRes.recommendation);
          }
        } catch (_) {}
      }
    }

    this._logActivity(
      dedupRes.isDuplicate ? 'DUPLICATE_LINKED' : 'REPORT_INGESTED',
      `${isSimulated ? '[SIM] ' : ''}${messageId} (${finalExtracted.language}) -> ${linkedIncident.priorityCategory} | ${verificationStatus}`,
      { message_id: messageId, incident_id: incidentId, is_simulated: isSimulated }
    );

    return {
      report: reportRecord,
      incident: linkedIncident,
      pipeline: {
        extractor: extractorRes,
        deduplicator: dedupRes,
        prioritizer: prioritizerRes,
        auditor: auditorRes,
        planner: plannerRes
      }
    };
  }

  /**
   * Process bulk citizen messages.
   */
  async processBulkReports(items = [], options = {}) {
    const results = [];
    for (const item of items) {
      const payload = typeof item === 'string'
        ? { message: item, source: 'BULK_UPLOAD' }
        : { ...item, source: item.source || 'BULK_UPLOAD' };
      const res = await this.processSingleReport(payload, options);
      results.push(res);
    }
    return results;
  }

  /**
   * Human Verification Workflow: CONFIRM, EDIT, or REJECT
   */
  async verifyReport(messageId, { action, reason = '', updatedFields = {}, operator = {} }) {
    const report = this.reports.find(r => r.message_id === messageId);
    if (!report) {
      return { success: false, error: 'Report not found' };
    }

    const originalExtracted = { ...report.extracted_data };
    const previousStatus = report.verification_status;
    const incident = this.incidents.find(i => i.incidentId === report.incident_id);

    let newStatus = previousStatus;
    if (action === 'CONFIRM') {
      newStatus = 'VERIFIED';
      report.extracted_data.verification_required = false;
      if (incident) {
        incident.verificationStatus = 'VERIFIED';
        incident.status = 'VERIFIED';
      }
    } else if (action === 'EDIT') {
      newStatus = 'EDITED';
      const allowedEdits = ['location', 'people_affected', 'injuries', 'resources_needed', 'urgency', 'language'];
      for (const key of allowedEdits) {
        if (updatedFields[key] !== undefined) {
          report.extracted_data[key] = updatedFields[key];
        }
      }
      report.extracted_data.verification_required = false;

      if (incident) {
        if (updatedFields.location !== undefined) {
          incident.locationName = updatedFields.location;
          const locCoords = updatedFields.location
            ? VERIFIED_LOCATION_COORDS[updatedFields.location.toLowerCase()]
            : null;
          incident.coordinates = locCoords ? { lat: locCoords.lat, lng: locCoords.lng } : null;
        }
        if (updatedFields.people_affected !== undefined) incident.peopleAffected = updatedFields.people_affected;
        if (updatedFields.injuries !== undefined) incident.injuries = updatedFields.injuries;
        if (updatedFields.resources_needed !== undefined) incident.resourcesNeeded = updatedFields.resources_needed;
        if (updatedFields.urgency !== undefined) incident.priorityCategory = updatedFields.urgency;
        incident.verificationStatus = 'EDITED';
        incident.status = 'VERIFIED';
      }
    } else if (action === 'REJECT') {
      newStatus = 'REJECTED';
      report.extracted_data.verification_required = false;
      if (incident) {
        incident.verificationStatus = 'REJECTED';
        incident.status = 'REJECTED';
      }
    } else {
      return { success: false, error: 'Invalid verification action. Must be CONFIRM, EDIT, or REJECT.' };
    }

    report.verification_status = newStatus;

    const record = {
      verification_id: `VER-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      message_id: messageId,
      incident_id: report.incident_id,
      operator_id: operator.id || 'OPERATOR_1',
      operator_name: operator.name || 'Control Room Operator',
      action,
      reason: sanitizeText(reason),
      original_extracted: originalExtracted,
      updated_extracted: { ...report.extracted_data },
      previous_status: previousStatus,
      new_status: newStatus,
      timestamp: new Date().toISOString()
    };

    this.verificationRecords.unshift(record);
    try {
      if (VerificationRecord.db?.readyState === 1) {
        await VerificationRecord.create(record);
      }
    } catch (_) {}

    // If verified/edited, trigger Agent 4 (Planner) to propose resource recommendations
    let recommendation = null;
    if ((newStatus === 'VERIFIED' || newStatus === 'EDITED') && incident) {
      const plannerRes = runPlannerAgent(incident, { resources: this.resources });
      await this._persistLog(messageId, plannerRes, { snapshot: plannerRes.recommendation });
      if (plannerRes.recommendation) {
        this.recommendations.unshift(plannerRes.recommendation);
        recommendation = plannerRes.recommendation;
      }
    }

    this._logActivity('VERIFICATION_ACTION', `Operator ${action} on ${messageId} (${report.incident_id})`, { action, reason });

    return {
      success: true,
      report,
      incident,
      verificationRecord: record,
      recommendation
    };
  }

  /**
   * Operator approval for proposed resource recommendation (NEVER auto-dispatched)
   */
  approveRecommendation(recommendationId, { action, note = '', operator = {} }) {
    const rec = this.recommendations.find(r => r.recommendation_id === recommendationId);
    if (!rec) return { success: false, error: 'Recommendation not found' };

    if (action === 'APPROVE') {
      rec.status = 'APPROVED';
      rec.approved_by = operator.name || 'Control Room Operator';
      rec.approval_note = sanitizeText(note);
      rec.approved_at = new Date().toISOString();

      // Decrement available units on approved resources
      for (const item of rec.suggested_resources) {
        const res = this.resources.find(r => r.id === item.resource_id);
        if (res && res.availableUnits > 0) {
          res.availableUnits -= 1;
          if (res.availableUnits === 0) res.status = 'ALLOCATED';
        }
      }
      this._logActivity('RESOURCE_APPROVED', `Operator approved resource plan ${recommendationId} for ${rec.incident_id}`);
    } else if (action === 'REJECT') {
      rec.status = 'REJECTED';
      rec.approved_by = operator.name || 'Control Room Operator';
      rec.approval_note = sanitizeText(note);
      rec.approved_at = new Date().toISOString();
      this._logActivity('RESOURCE_REJECTED', `Operator rejected resource plan ${recommendationId} for ${rec.incident_id}`);
    } else {
      return { success: false, error: 'Invalid action. Use APPROVE or REJECT.' };
    }

    return { success: true, recommendation: rec };
  }

  /**
   * Run Trust & AI Evaluation against the real labelled dataset
   */
  async runEvaluationSuite() {
    let langCorrect = 0;
    let locCorrect = 0;
    let peopleCorrect = 0;
    let urgencyCorrect = 0;
    let schemaValidCount = 0;
    let hallucinationCount = 0;
    let unsupportedCount = 0;
    const incorrectPredictions = [];

    // Duplicate evaluation tracking
    const predictedDupPairs = new Set();
    const expectedDupPairs = new Set(['EVAL-01|EVAL-02', 'EVAL-04|EVAL-05']);
    const evalIncidents = [];

    for (const item of EVALUATION_DATASET) {
      const extRes = await runExtractorAgent(item.message, item.id, { offlineOnly: true });
      const priRes = runPrioritizerAgent(extRes.extracted, { rawMessage: item.message, disasterType: extRes.disaster_type });
      const combinedExtracted = { ...extRes.extracted, urgency: priRes.priority };
      const dedupRes = runDeduplicatorAgent(
        { message_id: item.id, original_message: item.message, extracted: combinedExtracted, disaster_type: extRes.disaster_type },
        evalIncidents
      );
      const audRes = runAuditorAgent(item.message, { ...extRes, extracted: combinedExtracted }, dedupRes);

      if (audRes.schemaValid) schemaValidCount++;
      if (audRes.hallucinationRisk) hallucinationCount++;
      if (audRes.unsupportedClaimDetected) unsupportedCount++;

      const pred = audRes.auditedExtracted;
      const exp = item.expected;

      const langMatch = pred.language === exp.language;
      const locMatch = (pred.location || null) === (exp.location || null);
      const peopleMatch = pred.people_affected === exp.people_affected;
      const urgencyMatch = pred.urgency === exp.urgency;

      if (langMatch) langCorrect++;
      if (locMatch) locCorrect++;
      if (peopleMatch) peopleCorrect++;
      if (urgencyMatch) urgencyCorrect++;

      if (!langMatch || !locMatch || !peopleMatch || !urgencyMatch) {
        incorrectPredictions.push({
          id: item.id,
          message: item.message,
          expected: exp,
          predicted: {
            language: pred.language,
            location: pred.location,
            people_affected: pred.people_affected,
            urgency: pred.urgency,
            suspicious: pred.suspicious
          },
          mismatches: [
            !langMatch ? 'language' : null,
            !locMatch ? 'location' : null,
            !peopleMatch ? 'people_affected' : null,
            !urgencyMatch ? 'urgency' : null
          ].filter(Boolean)
        });
      }

      if (dedupRes.isDuplicate && dedupRes.matchedIncidentId) {
        const pairKey = [dedupRes.matchedIncidentId, item.id].sort().join('|');
        predictedDupPairs.add(pairKey);
      } else {
        evalIncidents.push({
          incidentId: item.id,
          locationName: pred.location,
          description: item.message,
          disasterType: extRes.disaster_type,
          reportedAt: new Date().toISOString(),
          status: 'PENDING_VERIFICATION'
        });
      }
    }

    const n = EVALUATION_DATASET.length;
    let truePositives = 0;
    for (const pair of predictedDupPairs) {
      if (expectedDupPairs.has(pair)) truePositives++;
    }
    const dupPrecision = predictedDupPairs.size > 0 ? truePositives / predictedDupPairs.size : 1;
    const dupRecall = expectedDupPairs.size > 0 ? truePositives / expectedDupPairs.size : 1;

    const extractionAccuracy = (langCorrect + locCorrect + peopleCorrect + urgencyCorrect) / (n * 4);

    const metrics = {
      extraction_accuracy: Number((extractionAccuracy * 100).toFixed(1)),
      language_detection_accuracy: Number(((langCorrect / n) * 100).toFixed(1)),
      location_extraction_accuracy: Number(((locCorrect / n) * 100).toFixed(1)),
      people_count_accuracy: Number(((peopleCorrect / n) * 100).toFixed(1)),
      urgency_classification_accuracy: Number(((urgencyCorrect / n) * 100).toFixed(1)),
      duplicate_precision: Number((dupPrecision * 100).toFixed(1)),
      duplicate_recall: Number((dupRecall * 100).toFixed(1)),
      schema_validation_success: Number(((schemaValidCount / n) * 100).toFixed(1)),
      unsupported_info_rate: Number(((unsupportedCount / n) * 100).toFixed(1)),
      hallucination_rate: Number(((hallucinationCount / n) * 100).toFixed(1))
    };

    this.lastEvaluation = {
      run_id: `EVAL-RUN-${Date.now()}`,
      dataset_size: n,
      metrics,
      incorrect_predictions: incorrectPredictions,
      executed_at: new Date().toISOString()
    };

    return this.lastEvaluation;
  }

  /**
   * Simulation Night Controls
   */
  async stepSimulation(io = null) {
    if (this.simulation.current_step >= SIMULATION_NIGHT_EVENTS.length) {
      this.simulation.status = 'COMPLETED';
      return { done: true, simulation: this.getSimulationStatus() };
    }

    const evt = SIMULATION_NIGHT_EVENTS[this.simulation.current_step];
    const result = await this.processSingleReport({
      message: evt.message,
      reporter_name: evt.reporter_name,
      reporter_phone: evt.reporter_phone,
      source: 'SIMULATION',
      is_simulated: true,
      simulation_session_id: this.simulation.session_id
    });

    this.simulation.current_step += 1;
    if (this.simulation.current_step >= SIMULATION_NIGHT_EVENTS.length) {
      this.simulation.status = 'COMPLETED';
      if (this.simulation.timer) {
        clearInterval(this.simulation.timer);
        this.simulation.timer = null;
      }
    }

    if (io) {
      io.emit('disaster:update', this.getControlRoomState());
    }

    return { done: false, event: evt, result, simulation: this.getSimulationStatus() };
  }

  startSimulation(io = null, speed = 1) {
    if (this.simulation.status === 'RUNNING') return this.getSimulationStatus();
    if (this.simulation.status === 'COMPLETED') {
      this.resetSimulation();
    }
    const validSpeed = [0.5, 1, 2].includes(Number(speed)) ? Number(speed) : 1;
    this.simulation.speed = validSpeed;
    this.simulation.status = 'RUNNING';
    if (!this.simulation.started_at) {
      this.simulation.started_at = new Date().toISOString();
    }

    // Process first step immediately
    this.stepSimulation(io).catch(() => {});

    const intervalMs = Math.round(2500 / validSpeed);
    this.simulation.timer = setInterval(() => {
      if (this.simulation.status === 'RUNNING') {
        this.stepSimulation(io).catch(() => {});
      }
    }, intervalMs);

    return this.getSimulationStatus();
  }

  pauseSimulation() {
    this.simulation.status = 'PAUSED';
    if (this.simulation.timer) {
      clearInterval(this.simulation.timer);
      this.simulation.timer = null;
    }
    return this.getSimulationStatus();
  }

  resetSimulation() {
    if (this.simulation.timer) {
      clearInterval(this.simulation.timer);
      this.simulation.timer = null;
    }
    // Remove only simulated reports and incidents created solely by simulation
    this.reports = this.reports.filter(r => !r.is_simulated);
    this.incidents = this.incidents.filter(i => !i.isSimulated);
    this.simulation = {
      session_id: `SIM-${Date.now()}`,
      status: 'IDLE',
      current_step: 0,
      total_steps: SIMULATION_NIGHT_EVENTS.length,
      started_at: null,
      timer: null
    };
    this._logActivity('SIMULATION_RESET', 'Simulate Night session reset');
    return this.getSimulationStatus();
  }

  getSimulationStatus() {
    return {
      session_id: this.simulation.session_id,
      status: this.simulation.status,
      current_step: this.simulation.current_step,
      total_steps: this.simulation.total_steps,
      started_at: this.simulation.started_at
    };
  }

  /**
   * Real Control Room State (no hardcoded dashboard numbers)
   */
  getControlRoomState() {
    const activeIncidents = this.incidents.filter(i => i.status !== 'REJECTED');
    const criticalCount = activeIncidents.filter(i => i.priorityCategory === 'Critical').length;
    const highCount = activeIncidents.filter(i => i.priorityCategory === 'High').length;
    const awaitingVerification = this.reports.filter(r => r.verification_status === 'PENDING_VERIFICATION').length;
    const verifiedCount = this.reports.filter(r => r.verification_status === 'VERIFIED' || r.verification_status === 'EDITED').length;
    const duplicateCount = this.reports.filter(r => Boolean(r.duplicate_of_incident_id)).length;

    const totalUnits = this.resources.reduce((acc, r) => acc + r.totalUnits, 0);
    const availableUnits = this.resources.reduce((acc, r) => acc + r.availableUnits, 0);
    const utilizationPct = totalUnits > 0 ? Math.round(((totalUnits - availableUnits) / totalUnits) * 100) : 0;

    // Only verified incidents with valid coordinates may appear on the map
    const verifiedMapIncidents = activeIncidents.filter(
      i => (i.verificationStatus === 'VERIFIED' || i.verificationStatus === 'EDITED') &&
           i.coordinates &&
           typeof i.coordinates.lat === 'number' &&
           typeof i.coordinates.lng === 'number'
    );

    const priorityQueue = {
      Critical: activeIncidents.filter(i => i.priorityCategory === 'Critical'),
      High: activeIncidents.filter(i => i.priorityCategory === 'High'),
      Medium: activeIncidents.filter(i => i.priorityCategory === 'Medium'),
      Low: activeIncidents.filter(i => i.priorityCategory === 'Low')
    };

    return {
      kpis: {
        totalIncomingReports: this.reports.length,
        criticalEmergencies: criticalCount,
        highPriorityIncidents: highCount,
        awaitingVerification,
        verifiedIncidents: verifiedCount,
        duplicateReports: duplicateCount,
        availableResponseTeams: availableUnits,
        totalResponseTeams: totalUnits,
        resourceUtilizationPct: utilizationPct
      },
      priorityQueue,
      incidents: this.incidents,
      verifiedMapIncidents,
      reports: this.reports,
      verificationQueue: this.reports.filter(r => r.verification_status === 'PENDING_VERIFICATION'),
      verificationHistory: this.verificationRecords.slice(0, 50),
      recommendations: this.recommendations,
      resources: this.resources,
      activityFeed: this.activityFeed.slice(0, 30),
      aiLogs: this.aiLogs.slice(0, 50),
      simulation: this.getSimulationStatus(),
      systemHealth: {
        geminiConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'your_gemini_api_key_here'),
        fallbackReady: true,
        agentsOnline: 5,
        timestamp: new Date().toISOString()
      }
    };
  }
}

const disasterPipelineService = new DisasterPipelineService();

module.exports = {
  disasterPipelineService,
  DisasterPipelineService
};
