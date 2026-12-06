const { GeminiExtractionService } = require('../src/services/geminiExtractionService');
const { priorityQueueStore } = require('../src/services/priorityEngine');
const { DuplicateDetectionService } = require('../src/services/duplicateDetectionService');
const { ResourceRecommendationService, RESOURCE_CATEGORIES } = require('../src/services/resourceRecommendationService');
const { HumanVerificationService } = require('../src/services/humanVerificationService');

async function runTests() {
  console.log('================================================================');
  console.log('  RUNNING RESOURCE, VERIFICATION & E2E INTEGRATION TEST SUITE   ');
  console.log('================================================================\n');

  let passed = 0;
  const check = (name, cond, detail = '') => {
    if (!cond) {
      console.error(`  [FAIL] ${name} ${detail}`);
      throw new Error(`Test failed: ${name} ${detail}`);
    }
    passed++;
    console.log(`  [PASS] ${name}`);
  };

  // 1. All 10 resource categories supported
  const resSvc = new ResourceRecommendationService();
  const inv = resSvc.getInventory();
  const catsPresent = new Set(inv.map(r => r.category));
  check('Test 1: All 10 resource categories supported in inventory',
    RESOURCE_CATEGORIES.every(c => catsPresent.has(c))
  );

  // 2. Availability Unknown when inventory quantity is null
  resSvc.addOrUpdateResource({
    resource_id: 'RES-UNK-1',
    name: 'District Reserve Boats',
    category: 'rescue_boats',
    quantity: 2,
    available_quantity: null,
    availability_status: 'AVAILABILITY_UNKNOWN',
    location: 'Secunderabad',
    coordinates: null,
    operational_status: 'OPERATIONAL',
    capabilities: ['flood_rescue'],
    assigned_incident_id: null,
    source: 'Unverified Sheet'
  });
  const unkInv = resSvc.getInventory().find(r => r.resource_id === 'RES-UNK-1');
  check('Test 2: Missing inventory quantity displays Resource availability unknown',
    unkInv.availability_display === 'Resource availability unknown'
  );

  // 3 & 4 & 5. Quantity cap, suggestions-only, operator approval & double-allocation prevention
  const testInc = {
    incident_id: 'INC-E2E-1',
    message_id: 'MSG-E2E-1',
    original_message: 'Flood in Kukatpally, 2 trapped, 1 injured, need rescue boat and food',
    incident_type: 'Flood',
    location: 'Kukatpally',
    coordinates: { lat: 17.4947, lng: 78.4111 },
    people_affected: 500, // Exceeds food_supplies inventory (200) -> must cap at 200!
    people_trapped: 2,
    injured_count: 1,
    priority: 'CRITICAL'
  };
  const recOut = resSvc.generateRecommendation(testInc);
  const foodItem = recOut.recommendation.suggested_items.find(i => i.category === 'food_supplies');
  const boatInvBefore = resSvc.inventory.find(r => r.resource_id === 'RES-BOAT-01').available_quantity;

  check('Test 3 & 4: Recommendation is PROPOSED only and caps quantity at available inventory',
    recOut.success === true &&
    recOut.recommendation.status === 'PROPOSED' &&
    foodItem.recommended_quantity === 200 &&
    resSvc.inventory.find(r => r.resource_id === 'RES-BOAT-01').available_quantity === boatInvBefore
  );

  const appOut = resSvc.approveRecommendation(recOut.recommendation.recommendation_id, {
    operator: { id: 'OP-1', name: 'Operator 1' },
    note: 'Approved for dispatch'
  });
  const doubleApp = resSvc.approveRecommendation(recOut.recommendation.recommendation_id, {
    operator: { id: 'OP-1', name: 'Operator 1' }
  });
  check('Test 5: Operator approval decrements inventory, logs audit, and blocks double approval',
    appOut.success === true &&
    resSvc.inventory.find(r => r.resource_id === 'RES-BOAT-01').available_quantity === boatInvBefore - 1 &&
    resSvc.assignmentAuditLog.length === 1 &&
    doubleApp.success === false && doubleApp.statusCode === 400
  );

  // 6. Locked incident cannot generate resource allocation
  const lockedRes = resSvc.generateRecommendation({ ...testInc, incident_id: 'INC-LOCKED', resource_allocation_locked: true });
  check('Test 6: Merged/locked incident blocks duplicate resource recommendation',
    lockedRes.success === false
  );

  // 7, 8, 9. Human Verification 4 states & 5 actions (CONFIRM, EDIT, REJECT, REQUEST_MORE_INFORMATION, RESTORE)
  priorityQueueStore.clear();
  const verSvc = new HumanVerificationService();
  priorityQueueStore.items.push({
    incident_id: 'INC-VER-1',
    message_id: 'MSG-VER-1',
    original_message: 'Flood in village, people trapped',
    location: null,
    people_affected: null,
    people_trapped: 2,
    injured_count: null,
    incident_type: 'Flood',
    priority: 'HIGH',
    ai_generated_priority: 'HIGH',
    verification_status: 'NEEDS_VERIFICATION',
    needs_human_verification: true
  });

  const reqInfo = verSvc.performAction('INC-VER-1', {
    action: 'REQUEST_MORE_INFORMATION',
    reason: 'Need exact village name'
  });
  check('Test 7a: REQUEST_MORE_INFORMATION sets NEEDS_MORE_INFORMATION',
    reqInfo.success && reqInfo.incident.verification_state === 'NEEDS_MORE_INFORMATION'
  );

  const editAct = verSvc.performAction('INC-VER-1', {
    action: 'EDIT',
    reason: 'Callback confirmed Kukatpally and 4 affected',
    editedFields: { location: 'Kukatpally', people_affected: 4 },
    operator: { id: 'OP-2', name: 'Supervisor' }
  });
  check('Test 8: EDIT preserves original AI extraction & stores corrected values separately',
    editAct.success &&
    editAct.incident.verification_state === 'VERIFIED' &&
    editAct.incident.original_ai_extraction.location === null &&
    editAct.incident.operator_edited_fields.location === 'Kukatpally' &&
    editAct.audit.changes.location.to === 'Kukatpally'
  );

  const rejMissingReason = verSvc.performAction('INC-VER-1', { action: 'REJECT', reason: '' });
  const rejValid = verSvc.performAction('INC-VER-1', { action: 'REJECT', reason: 'Duplicate hoax' });
  const restoreAct = verSvc.performAction('INC-VER-1', { action: 'RESTORE', reason: 'Re-opened after new call' });
  check('Test 9: REJECT requires reason, keeps audit, and RESTORE returns to PENDING_VERIFICATION',
    !rejMissingReason.success && rejMissingReason.statusCode === 400 &&
    rejValid.success && rejValid.audit.new_state === 'REJECTED' &&
    restoreAct.success && restoreAct.incident.verification_state === 'PENDING_VERIFICATION' &&
    restoreAct.incident.verification_history.length === 4
  );

  // 10. Full End-to-End Journey (Extract -> Priority -> Duplicate -> Verify -> Recommend -> Approve)
  priorityQueueStore.clear();
  const extSvc = new GeminiExtractionService();
  const dupSvc = new DuplicateDetectionService();
  process.env.GEMINI_API_KEY = 'MOCK_E2E_KEY';

  const ext = await extSvc.extractSingleMessage('Hamare gaon Kukatpally mein baadh aa gaya hai, 5 log fase hain.', {
    generateContent: async () => JSON.stringify({
      detected_language: 'Hindi',
      normalized_summary: 'Flood in Kukatpally; 5 people trapped.',
      incident_type: 'Flood',
      location: 'Kukatpally',
      people_affected: 5,
      people_trapped: 5,
      injured_count: null,
      vulnerable_people: [],
      medical_requirements: [],
      food_water_requirements: [],
      rescue_requirements: ['rescue_teams', 'rescue_boats'],
      other_resources_required: [],
      urgency_indicators: ['rising floodwater'],
      extraction_confidence: 0.88,
      missing_information: ['injured_count'],
      explanation: '5 trapped in floodwater in Kukatpally.',
      needs_human_verification: false,
      suspicious: false
    })
  });
  delete process.env.GEMINI_API_KEY;

  const queued = priorityQueueStore.enqueueFromExtraction(ext);
  const dups = dupSvc.detectDuplicates(priorityQueueStore.items);
  const confirmed = verSvc.performAction(queued.incident_id, { action: 'CONFIRM', reason: 'Verified E2E' });

  check('Test 10: Complete E2E journey (Extract -> Priority -> Duplicate -> Verify -> Recommend)',
    ext.status === 'EXTRACTED' &&
    queued.priority === 'CRITICAL' &&
    Array.isArray(dups) &&
    confirmed.success &&
    confirmed.incident.verification_state === 'VERIFIED' &&
    confirmed.recommendation !== null &&
    confirmed.recommendation.status === 'PROPOSED'
  );

  // 11. Fire accident with 3 injured -> recommends fire team, 2 ambulances, medical team & police traffic clearance
  const freshResSvc = new ResourceRecommendationService();
  const fireRec = freshResSvc.generateRecommendation({
    incident_id: 'INC-FIRE-3',
    message_id: 'MSG-FIRE-3',
    original_message: 'Major fire accident near Ameerpet, 3 people injured, traffic jammed!',
    incident_type: 'Fire',
    location: 'Ameerpet',
    coordinates: { lat: 17.4375, lng: 78.4482 },
    injured_count: 3,
    priority: 'CRITICAL'
  });
  const fireCats = fireRec.recommendation.suggested_items.map(i => i.category);
  const ambItem = fireRec.recommendation.suggested_items.find(i => i.category === 'ambulances');
  check('Test 11: Fire accident with 3 injured recommends fire_teams, 2 ambulances (cap 2), medical_teams & police_traffic',
    fireCats.includes('fire_teams') &&
    fireCats.includes('ambulances') &&
    fireCats.includes('medical_teams') &&
    fireCats.includes('police_traffic') &&
    ambItem.recommended_quantity === 2
  );

  priorityQueueStore.clear();

  console.log(`\n================================================================`);
  console.log(`  RESOURCE, VERIFICATION & E2E TESTS PASSED: ${passed} / ${passed} (100%)`);
  console.log(`================================================================\n`);
}

runTests().catch(err => {
  console.error(err);
  process.exit(1);
});
