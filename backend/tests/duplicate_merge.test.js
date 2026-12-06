const { DuplicateDetectionService, compareIncidentPair } = require('../src/services/duplicateDetectionService');
const { priorityQueueStore } = require('../src/services/priorityEngine');
const { authorize } = require('../src/middleware/auth');

function makeInc(overrides = {}) {
  return {
    incident_id: `INC-${Math.floor(Math.random() * 100000)}`,
    message_id: `MSG-${Math.floor(Math.random() * 100000)}`,
    original_message: 'Flood in Kukatpally, 4 people trapped on roof, need boat.',
    location: 'Kukatpally',
    incident_type: 'Flood',
    priority: 'CRITICAL',
    verification_status: 'VERIFIED',
    people_affected: 4,
    injured_count: 1,
    reported_at: '2026-12-06T10:00:00Z',
    ...overrides
  };
}

async function runTests() {
  console.log('================================================================');
  console.log('  RUNNING DUPLICATE DETECTION & SAFE MERGING TEST SUITE         ');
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

  // 1. Same message & same reliable location -> STRONG_DUPLICATE_CANDIDATE (never auto-merged)
  const p1 = compareIncidentPair(
    makeInc({ incident_id: 'I1', reported_at: '2026-12-06T10:00:00Z' }),
    makeInc({ incident_id: 'I2', reported_at: '2026-12-06T10:15:00Z' })
  );
  check('Test 1: Same message & reliable location -> STRONG_DUPLICATE_CANDIDATE',
    p1.classification === 'STRONG_DUPLICATE_CANDIDATE' && p1.location_reliable === true
  );

  // 2. Similar messages from different locations -> NOT_DUPLICATE
  const p2 = compareIncidentPair(
    makeInc({ location: 'Kukatpally' }),
    makeInc({ location: 'Miyapur' })
  );
  check('Test 2: Similar messages from different locations -> NOT_DUPLICATE',
    p2.classification === 'NOT_DUPLICATE' && p2.location_conflict === true
  );

  // 3. Same disaster type in different villages -> NOT_DUPLICATE
  const p3 = compareIncidentPair(
    makeInc({ location: 'Sundarbans', original_message: 'Flood water entering houses in Sundarbans' }),
    makeInc({ location: 'Digha', original_message: 'Flood water entering houses in Digha' })
  );
  check('Test 3: Same disaster in different villages -> NOT_DUPLICATE',
    p3.classification === 'NOT_DUPLICATE'
  );

  // 4. Missing location in both reports -> LOCATION_EVIDENCE_INSUFFICIENT
  const p4 = compareIncidentPair(
    makeInc({ location: null }),
    makeInc({ location: null })
  );
  check('Test 4: Missing location in both reports -> LOCATION_EVIDENCE_INSUFFICIENT',
    p4.classification === 'LOCATION_EVIDENCE_INSUFFICIENT' &&
    p4.location_status_label.includes('Location Evidence Insufficient')
  );

  // 5. Missing location in one report -> LOCATION_EVIDENCE_INSUFFICIENT
  const p5 = compareIncidentPair(
    makeInc({ location: 'Kukatpally' }),
    makeInc({ location: null })
  );
  check('Test 5: Missing location in one report -> LOCATION_EVIDENCE_INSUFFICIENT',
    p5.classification === 'LOCATION_EVIDENCE_INSUFFICIENT' && p5.location_reliable === false
  );

  // 6. Conflicting coordinates -> NOT_DUPLICATE
  const p6 = compareIncidentPair(
    makeInc({ location: 'Sector 5', coordinates: { lat: 17.4947, lng: 78.4111 } }),
    makeInc({ location: 'Sector 5', coordinates: { lat: 22.5867, lng: 88.4173 } })
  );
  check('Test 6: Conflicting coordinates -> NOT_DUPLICATE',
    p6.classification === 'NOT_DUPLICATE' && p6.location_conflict === true
  );

  // 7. Similar messages reported at very different times (>3h) -> NOT_DUPLICATE
  const p7 = compareIncidentPair(
    makeInc({ reported_at: '2026-12-06T02:00:00Z' }),
    makeInc({ reported_at: '2026-12-06T12:00:00Z' })
  );
  check('Test 7: Similar messages 10 hours apart -> NOT_DUPLICATE',
    p7.classification === 'NOT_DUPLICATE' && p7.time_comparison.within_window === false
  );

  // 8. Conflicting injury counts recorded
  const p8 = compareIncidentPair(
    makeInc({ injured_count: 1 }),
    makeInc({ injured_count: 4 })
  );
  check('Test 8: Conflicting injury counts flagged in conflicting_evidence',
    p8.conflicting_evidence.some(e => e.includes('Conflicting injury counts'))
  );

  // 9. Different emergencies with similar wording -> NOT_DUPLICATE
  const p9 = compareIncidentPair(
    makeInc({ incident_type: 'Flood', original_message: 'People trapped inside building, send rescue team' }),
    makeInc({ incident_type: 'Fire', original_message: 'People trapped inside building, send rescue team' })
  );
  check('Test 9: Different incident types with similar wording -> NOT_DUPLICATE',
    p9.classification === 'NOT_DUPLICATE'
  );

  // Setup store for merge/reject/keep-both/rollback tests
  priorityQueueStore.clear();
  const svc = new DuplicateDetectionService();

  const incA = makeInc({
    incident_id: 'INC-PRI-1',
    message_id: 'MSG-PRI-1',
    original_message: 'Flood in Kukatpally, 4 trapped, 1 injured',
    location: 'Kukatpally',
    injured_count: 1,
    priority: 'CRITICAL',
    reported_at: '2026-12-06T10:00:00Z'
  });
  const incB = makeInc({
    incident_id: 'INC-CAN-2',
    message_id: 'MSG-CAN-2',
    original_message: 'Kukatpally flood, 4 trapped, 3 injured, need boat',
    location: 'Kukatpally',
    injured_count: 3,
    priority: 'CRITICAL',
    reported_at: '2026-12-06T10:10:00Z'
  });
  const incNoLoc = makeInc({
    incident_id: 'INC-NOLOC-3',
    message_id: 'MSG-NOLOC-3',
    original_message: 'Flood in Kukatpally area, 4 trapped',
    location: null,
    reported_at: '2026-12-06T10:12:00Z'
  });
  priorityQueueStore.items.push(incA, incB, incNoLoc);

  const detected = svc.detectDuplicates(priorityQueueStore.items);
  const validCand = detected.find(c => c.primary_incident_id === 'INC-PRI-1' && c.candidate_incident_id === 'INC-CAN-2');
  const noLocCand = detected.find(c => c.candidate_incident_id === 'INC-NOLOC-3' || c.primary_incident_id === 'INC-NOLOC-3');

  // Verify missing location cannot be merged even via confirmMerge
  const blockedMerge = await svc.confirmMerge(noLocCand.candidate_id, { reason: 'Try merge' });
  check('Test 4b & 5b: confirmMerge blocks merge when location evidence is missing',
    blockedMerge.success === false && blockedMerge.statusCode === 400
  );

  // 15. Transaction rollback on DB failure
  const rollbackRes = await svc.confirmMerge(validCand.candidate_id, {
    reason: 'Will fail DB',
    persistHook: async () => { throw new Error('DB_TRANSACTION_ABORTED'); }
  });
  check('Test 15: Transaction rollback restores primary, secondary & candidate on failure',
    rollbackRes.success === false &&
    rollbackRes.statusCode === 500 &&
    validCand.review_status === 'PENDING' &&
    !incB.merged_into_incident_id
  );

  // 10, 13, 14, 16. Human-confirmed merge, preserves original messages, audit history, locks duplicate allocation
  const mergeRes = await svc.confirmMerge(validCand.candidate_id, {
    reason: 'Verified same flood incident in Kukatpally',
    operator: { id: 'OP-1', name: 'Lead Operator' }
  });
  check('Test 10, 13, 14, 16: Confirmed merge preserves messages, creates audit, locks duplicate allocation & flags conflict',
    mergeRes.success === true &&
    incA.source_reports.length === 2 &&
    incA.source_reports.some(r => r.original_message === incB.original_message) &&
    incA.priority === 'CRITICAL' &&
    incA.verification_status === 'NEEDS_VERIFICATION' &&
    incB.merged_into_incident_id === 'INC-PRI-1' &&
    incB.resource_allocation_locked === true &&
    svc.mergeAuditLog.length === 1
  );

  // 11 & 12. Reject Duplicate and Keep Both actions
  const rejRes = svc.rejectCandidate(noLocCand.candidate_id, { reason: 'Different event' });
  check('Test 11: Human-rejected duplicate updates review_status to REJECTED',
    rejRes.success === true && rejRes.candidate.review_status === 'REJECTED'
  );

  const kbRes = svc.keepBoth(noLocCand.candidate_id, { reason: 'Keep both separate' });
  check('Test 12: Keep Both updates review_status to KEEP_BOTH',
    kbRes.success === true && kbRes.candidate.review_status === 'KEEP_BOTH'
  );

  // 17. Unauthorized merge attempt (CITIZEN role -> 403)
  let status403 = null;
  authorize('DISPATCHER', 'ADMIN')(
    { user: { role: 'CITIZEN' } },
    { status: (c) => ({ json: () => { status403 = c; } }) },
    () => {}
  );
  check('Test 17: Unauthorized merge attempt returns HTTP 403',
    status403 === 403
  );

  priorityQueueStore.clear();

  console.log(`\n================================================================`);
  console.log(`  DUPLICATE & MERGE TESTS PASSED: ${passed} / ${passed} (100%)`);
  console.log(`================================================================\n`);
}

runTests().catch(err => {
  console.error(err);
  process.exit(1);
});
