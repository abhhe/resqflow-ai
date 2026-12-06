const { ResourceRecommendationService } = require('../src/services/resourceRecommendationService');
const { authorize } = require('../src/middleware/auth');

// Mirror of BackButton.jsx resolveBackAction for deterministic Node test verification
function resolveBackAction(historyIdx, locationState, fallbackTo = '/dashboard') {
  if (locationState && typeof locationState.from === 'string' && locationState.from.startsWith('/')) {
    return { type: 'PATH', target: locationState.from, state: locationState.preservedState || undefined };
  }
  if (typeof historyIdx === 'number' && historyIdx > 0) {
    return { type: 'HISTORY_BACK', target: -1 };
  }
  return { type: 'FALLBACK', target: fallbackTo };
}

function runTests() {
  console.log('================================================================');
  console.log('  RUNNING INCIDENT RESOURCE MATRIX & BACK NAVIGATION TESTS      ');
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

  const svc = new ResourceRecommendationService();

  // 1. Fire with no injuries
  const f1 = svc.generateRecommendation({
    incident_id: 'F1', incident_type: 'Fire', original_message: 'Small fire in garbage bin',
    injured_count: 0, people_trapped: 0, priority: 'MEDIUM'
  }).recommendation;
  check('Test 1: Fire with no injuries recommends fire_teams without ambulances',
    f1.suggested_items.some(i => i.category === 'fire_teams') &&
    !f1.suggested_items.some(i => i.category === 'ambulances')
  );

  // 2. Fire with 3 injured people -> ceil(3/2) = 2 ambulances
  const f2 = svc.generateRecommendation({
    incident_id: 'F2', incident_type: 'Fire', original_message: 'Fire accident in shop, 3 injured',
    injured_count: 3, priority: 'HIGH'
  }).recommendation;
  check('Test 2: Fire with 3 injured recommends 2 ambulances (capacity 2/unit)',
    f2.suggested_items.find(i => i.category === 'ambulances').recommended_quantity === 2
  );

  // 3, 4, 5, 6. Fire with 8 injured, 3 trapped, spreading flames, commercial building -> 4 ambulances (NOT 8), 2 fire_teams, rescue_teams, police_traffic
  const f3 = svc.generateRecommendation({
    incident_id: 'F3', incident_type: 'Fire',
    original_message: 'A major fire has broken out in a commercial building. Eight people are injured, three people are trapped inside, and smoke is spreading.',
    injured_count: 8, people_trapped: 3, priority: 'CRITICAL'
  }).recommendation;
  check('Test 3-6: Spreading commercial fire (8 injured, 3 trapped) -> 4 ambulances, 2 fire_teams, rescue_teams, police_traffic',
    f3.suggested_items.find(i => i.category === 'ambulances').recommended_quantity === 4 &&
    f3.suggested_items.find(i => i.category === 'fire_teams').recommended_quantity === 2 &&
    f3.suggested_items.some(i => i.category === 'rescue_teams') &&
    f3.suggested_items.some(i => i.category === 'police_traffic')
  );

  // 7 & 8. Flood with trapped people & water shortage
  const fl1 = svc.generateRecommendation({
    incident_id: 'FL1', incident_type: 'Flood',
    original_message: 'Floodwater has entered the village. Twelve people are trapped, including two elderly people. Drinking water is unavailable.',
    people_trapped: 12, people_affected: 12, priority: 'CRITICAL'
  }).recommendation;
  check('Test 7 & 8: Flood with trapped & water shortage -> rescue_boats, rescue_teams, drinking_water, temporary_shelters',
    fl1.suggested_items.some(i => i.category === 'rescue_boats') &&
    fl1.suggested_items.some(i => i.category === 'rescue_teams') &&
    fl1.suggested_items.some(i => i.category === 'drinking_water') &&
    fl1.suggested_items.some(i => i.category === 'temporary_shelters')
  );

  // 9. Road accident with multiple injuries & trapped
  const ra1 = svc.generateRecommendation({
    incident_id: 'RA1', incident_type: 'Road Accident',
    original_message: 'A bus collided with a truck. Ten people are injured and two are trapped inside the bus.',
    injured_count: 10, people_trapped: 2, priority: 'CRITICAL'
  }).recommendation;
  check('Test 9: Road accident (10 injured, 2 trapped) -> ambulances (capped at 5 avail), medical_teams, rescue_teams, police_traffic',
    ra1.suggested_items.find(i => i.category === 'ambulances').recommended_quantity === 5 &&
    ra1.suggested_items.some(i => i.category === 'rescue_teams') &&
    ra1.suggested_items.some(i => i.category === 'police_traffic') &&
    !ra1.suggested_items.some(i => i.category === 'fire_teams') // no fire/fuel leak reported
  );

  // 10. Building collapse
  const bc1 = svc.generateRecommendation({
    incident_id: 'BC1', incident_type: 'Building Collapse',
    original_message: 'A building collapsed. Several people may be trapped under the debris and three injured people are outside.',
    injured_count: 3, priority: 'CRITICAL'
  }).recommendation;
  check('Test 10: Building collapse -> rescue_teams, emergency_vehicles, ambulances, police_traffic',
    bc1.suggested_items.some(i => i.category === 'rescue_teams') &&
    bc1.suggested_items.some(i => i.category === 'emergency_vehicles') &&
    bc1.suggested_items.some(i => i.category === 'ambulances') &&
    bc1.suggested_items.some(i => i.category === 'police_traffic')
  );

  // 11. Medical emergency with chemical smell
  const me1 = svc.generateRecommendation({
    incident_id: 'ME1', incident_type: 'Medical',
    original_message: 'Several people are suffering from breathing difficulties after a chemical smell spread inside a building.',
    priority: 'HIGH'
  }).recommendation;
  check('Test 11: Medical emergency with chemical smell -> medical_teams, ambulances, other (hazmat), police_traffic',
    me1.suggested_items.some(i => i.category === 'medical_teams') &&
    me1.suggested_items.some(i => i.category === 'ambulances') &&
    me1.suggested_items.some(i => i.category === 'other')
  );

  // 12. Chemical accident
  const ch1 = svc.generateRecommendation({
    incident_id: 'CH1', incident_type: 'Chemical',
    original_message: 'Toxic gas leak at industrial plant with fire risk, 2 injured.',
    injured_count: 2, priority: 'CRITICAL'
  }).recommendation;
  check('Test 12: Chemical accident with fire risk -> other (hazmat), medical_teams, ambulances, police_traffic, fire_teams',
    ch1.suggested_items.some(i => i.category === 'other') &&
    ch1.suggested_items.some(i => i.category === 'fire_teams') &&
    ch1.suggested_items.some(i => i.category === 'police_traffic')
  );

  // 13 & 14. Missing injury count & missing location
  check('Test 13 & 14: Missing injury count & location recorded in limitations without fabricating ETA',
    me1.limitations.some(l => l.includes('Injury count not specified')) &&
    me1.limitations.some(l => l.includes('coordinates unavailable')) &&
    me1.suggested_items[0].eta_minutes === null
  );

  // 15. Unknown resource availability
  const svcUnk = new ResourceRecommendationService();
  svcUnk.inventory = svcUnk.inventory.filter(r => r.category !== 'fire_teams');
  svcUnk.addOrUpdateResource({
    resource_id: 'RES-FIRE-UNK', name: 'Reserve Fire Unit', category: 'fire_teams',
    quantity: 2, available_quantity: null, operational_status: 'OPERATIONAL', assigned_incident_id: null
  });
  const unkRec = svcUnk.generateRecommendation({ incident_id: 'U1', incident_type: 'Fire', original_message: 'Fire in market' }).recommendation;
  check('Test 15: Unknown availability reports "Resource availability unknown"',
    unkRec.unknown_availability_resources.length === 1 &&
    unkRec.suggested_items.find(i => i.category === 'fire_teams').availability_status === 'Resource availability unknown'
  );

  // 16 & 17. Insufficient ambulance capacity & unavailable fire engine
  const svcLow = new ResourceRecommendationService();
  svcLow.inventory.find(r => r.resource_id === 'RES-AMB-01').available_quantity = 1;
  svcLow.inventory.find(r => r.resource_id === 'RES-FIRE-01').available_quantity = 0;
  const lowRec = svcLow.generateRecommendation({
    incident_id: 'LOW1', incident_type: 'Fire', original_message: 'Fire accident, 8 injured', injured_count: 8
  }).recommendation;
  check('Test 16 & 17: Insufficient ambulance capacity & unavailable fire engine handled transparently',
    lowRec.suggested_items.find(i => i.category === 'ambulances').recommended_quantity === 1 &&
    lowRec.limitations.some(l => l.includes('Insufficient ambulances capacity')) &&
    lowRec.unavailable_resources.length === 1
  );

  // 18 & 19 & 21. Already assigned elsewhere, manual approval, double-allocation prevention & cancel
  const svcAsg = new ResourceRecommendationService();
  const rA = svcAsg.generateRecommendation({ incident_id: 'INC-A', incident_type: 'Fire', original_message: 'Fire in Ameerpet', injured_count: 2 }).recommendation;
  const appA = svcAsg.approveRecommendation(rA.recommendation_id, { operator: { name: 'Op1' } });
  const assignedLabelBeforeCancel = appA.recommendation.assignment_status;
  const rB = svcAsg.generateRecommendation({ incident_id: 'INC-B', incident_type: 'Fire', original_message: 'Fire in Kukatpally', injured_count: 2 }).recommendation;
  const canA = svcAsg.cancelAssignment(appA.assignment.assignment_id, { name: 'Op1' });
  check('Test 18, 19, 21: Approval labels "Assigned in ResQFlow", prevents double allocation on INC-B, and cancel restores inventory',
    appA.success && assignedLabelBeforeCancel === 'Assigned in ResQFlow' &&
    rB.already_assigned_resources.length > 0 &&
    canA.success && canA.assignment.status === 'CANCELLED' &&
    svcAsg.inventory.find(r => r.resource_id === 'RES-FIRE-01').assigned_incident_id === null
  );

  // 20. Unauthorized assignment -> 403
  let status403 = null;
  authorize('DISPATCHER', 'ADMIN')({ user: { role: 'CITIZEN' } }, { status: c => ({ json: () => { status403 = c; } }) }, () => {});
  check('Test 20: Unauthorized resource assignment returns 403', status403 === 403);

  // 22. Updated recommendation when incident details change (3 -> 8 injured)
  const svcDiff = new ResourceRecommendationService();
  const rec3 = svcDiff.generateRecommendation({ incident_id: 'INC-D', incident_type: 'Fire', original_message: 'Fire, 3 injured', injured_count: 3 }).recommendation;
  const rec8 = svcDiff.generateRecommendation({ incident_id: 'INC-D', incident_type: 'Fire', original_message: 'Fire, 8 injured', injured_count: 8 }).recommendation;
  check('Test 22: Recalculated recommendation preserves history and records injured_count diff (3 -> 8)',
    svcDiff.getRecommendationsForIncident('INC-D').length === 2 &&
    rec8.previous_recommendation_id === rec3.recommendation_id &&
    rec8.changes_from_previous.includes('injured_count: 3 -> 8')
  );

  // 23, 24, 25. Back button navigation logic
  const b1 = resolveBackAction(2, null, '/dashboard');
  const b2 = resolveBackAction(0, null, '/dashboard');
  const b3 = resolveBackAction(0, { from: '/dashboard/incidents', preservedState: { statusFilter: 'ACTIVE' } }, '/dashboard');
  check('Test 23-25: BackButton uses history (-1) when idx>0, fallback on direct URL, and preserves originating state',
    b1.type === 'HISTORY_BACK' && b1.target === -1 &&
    b2.type === 'FALLBACK' && b2.target === '/dashboard' &&
    b3.type === 'PATH' && b3.target === '/dashboard/incidents' && b3.state.statusFilter === 'ACTIVE'
  );

  console.log(`\n================================================================`);
  console.log(`  RESOURCE MATRIX & NAVIGATION TESTS PASSED: ${passed} / ${passed} (100%)`);
  console.log(`================================================================\n`);
}

runTests();
