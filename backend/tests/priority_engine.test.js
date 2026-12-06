const { computePriority, PriorityQueueStore } = require('../src/services/priorityEngine');
const { overrideIncidentPriority } = require('../src/controllers/priorityQueueController');

function makeExtracted(overrides = {}) {
  return {
    schema_version: '1.0.0',
    original_message: 'Sample message',
    detected_language: 'English',
    normalized_summary: 'Sample summary',
    incident_type: null,
    location: 'Kukatpally',
    people_affected: null,
    people_trapped: null,
    injured_count: null,
    vulnerable_people: [],
    medical_requirements: [],
    food_water_requirements: [],
    rescue_requirements: [],
    other_resources_required: [],
    urgency_indicators: [],
    extraction_confidence: 0.9,
    missing_information: [],
    explanation: 'Extracted from message.',
    needs_human_verification: false,
    verification_reasons: [],
    suspicious: false,
    ...overrides
  };
}

function runTests() {
  console.log('================================================================');
  console.log('  RUNNING EXPLAINABLE EMERGENCY PRIORITY ENGINE TESTS           ');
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

  // 1. CRITICAL incident (prompt example)
  const crit = computePriority(makeExtracted({
    original_message: 'Five people are trapped inside a house due to rising floodwater. One person is injured.',
    normalized_summary: 'Five people trapped in rising floodwater; one injured.',
    incident_type: 'Flood',
    people_affected: 5,
    people_trapped: 5,
    injured_count: 1,
    urgency_indicators: ['rising floodwater']
  }));
  check('Test 1: Critical incident classified CRITICAL with explainable reasons',
    crit.priority === 'CRITICAL' &&
    crit.score >= 70 &&
    crit.reasons.length >= 3 &&
    crit.recommended_next_action.toLowerCase().includes('rescue')
  );

  // 2. HIGH incident (stranded + rescue needed, no immediate life threat)
  const high = computePriority(makeExtracted({
    original_message: '12 people stranded on terrace in Salt Lake, need rescue boat.',
    normalized_summary: '12 people stranded on terrace needing rescue boat.',
    incident_type: 'Flood',
    location: 'Salt Lake',
    people_affected: 12,
    people_trapped: 12,
    rescue_requirements: ['boat']
  }));
  check('Test 2: High-priority incident classified HIGH',
    high.priority === 'HIGH' && high.score >= 45 && high.score < 70
  );

  // 3. MEDIUM incident (water/food shortage without immediate danger)
  const med = computePriority(makeExtracted({
    original_message: 'Need drinking water and food packets for 50 people at Miyapur relief camp.',
    normalized_summary: 'Food and drinking water requested for 50 people.',
    incident_type: 'Flood',
    location: 'Miyapur',
    people_affected: 50,
    food_water_requirements: ['drinking_water', 'food_supply']
  }));
  check('Test 3: Medium-priority incident (large crowd + food/water) stays MEDIUM, not CRITICAL',
    med.priority === 'MEDIUM' && med.score >= 20 && med.score < 45
  );

  // 4. LOW incident (general information request)
  const low = computePriority(makeExtracted({
    original_message: 'Can you share the flood helpline contact number for updates?',
    normalized_summary: 'General information request for helpline number.',
    incident_type: null
  }));
  check('Test 4: Low-priority general info request classified LOW',
    low.priority === 'LOW' && low.score < 20
  );

  // 5. Missing location does NOT lower priority
  const noLoc = computePriority(makeExtracted({
    original_message: 'Four people trapped in rising floodwater, two injured!',
    location: null,
    people_trapped: 4,
    injured_count: 2,
    urgency_indicators: ['rising floodwater'],
    missing_information: ['location'],
    needs_human_verification: true,
    verification_reasons: ['Location is missing']
  }));
  check('Test 5: Missing location keeps CRITICAL priority while flagging NEEDS_VERIFICATION',
    noLoc.priority === 'CRITICAL' && noLoc.verification_status === 'NEEDS_VERIFICATION'
  );

  // 6 & 7. Missing injury & unknown people count handled cleanly
  const missingCounts = computePriority(makeExtracted({
    original_message: 'Two children need rescue from rising water in Ameerpet.',
    vulnerable_people: ['children'],
    rescue_requirements: ['rescue_team'],
    urgency_indicators: ['rising water'],
    people_affected: null,
    injured_count: null
  }));
  check('Test 6 & 7: Missing injury & people_affected do not block HIGH/CRITICAL assessment',
    (missingCounts.priority === 'HIGH' || missingCounts.priority === 'CRITICAL') &&
    missingCounts.evidence.length > 0
  );

  // 8. Contradictory information stays independent of priority
  const contra = computePriority(makeExtracted({
    original_message: '2 people affected, 5 injured in fire.',
    incident_type: 'Fire',
    people_affected: 2,
    injured_count: 5,
    urgency_indicators: ['fire'],
    needs_human_verification: true,
    verification_reasons: ['Contradictory counts']
  }));
  check('Test 8: Contradictory report retains priority & NEEDS_VERIFICATION',
    contra.verification_status === 'NEEDS_VERIFICATION' &&
    ['CRITICAL', 'HIGH'].includes(contra.priority)
  );

  // 9. Low-confidence extraction never lowers priority or rejects report
  const lowConf = computePriority(makeExtracted({
    original_message: 'Trapped in fire with injuries!',
    people_trapped: 2,
    injured_count: 1,
    urgency_indicators: ['fire'],
    extraction_confidence: 0.35,
    needs_human_verification: true,
    verification_reasons: ['Low confidence']
  }));
  check('Test 9: Low confidence does not reduce CRITICAL priority',
    lowConf.priority === 'CRITICAL' && lowConf.verification_status === 'NEEDS_VERIFICATION'
  );

  // 10 & 11. Priority and verification independence (High+Verified, Low+Verified, Suspicious+NeedsVerification)
  const highVer = computePriority(makeExtracted({
    people_trapped: 3,
    rescue_requirements: ['rescue_team'],
    needs_human_verification: false
  }));
  const susp = computePriority(makeExtracted({
    suspicious: true,
    needs_human_verification: true,
    verification_reasons: ['Suspicious pattern']
  }));
  check('Test 10 & 11: Priority and verification status are strictly independent',
    highVer.priority === 'HIGH' && highVer.verification_status === 'VERIFIED' &&
    susp.verification_status === 'NEEDS_VERIFICATION'
  );

  // 12 & 13. Queue sorting, filtering, pagination & Manual Priority Override
  const store = new PriorityQueueStore();
  store.clear();
  store.enqueueFromExtraction({
    message_id: 'M-LOW',
    timestamp: '2026-12-06T10:00:00Z',
    original_message: 'Helpline query',
    extracted: makeExtracted({ original_message: 'Helpline query', location: 'Miyapur' })
  });
  store.enqueueFromExtraction({
    message_id: 'M-CRIT-2',
    timestamp: '2026-12-06T10:05:00Z',
    original_message: 'Trapped & injured in Kukatpally',
    extracted: makeExtracted({
      original_message: 'Trapped & injured in Kukatpally',
      location: 'Kukatpally',
      people_trapped: 3,
      injured_count: 1,
      urgency_indicators: ['rising floodwater']
    })
  });
  store.enqueueFromExtraction({
    message_id: 'M-CRIT-1',
    timestamp: '2026-12-06T10:01:00Z',
    original_message: 'Earlier trapped & injured in Ameerpet',
    extracted: makeExtracted({
      original_message: 'Earlier trapped & injured in Ameerpet',
      location: 'Ameerpet',
      people_trapped: 3,
      injured_count: 1,
      urgency_indicators: ['rising floodwater'],
      needs_human_verification: true
    })
  });

  const sorted = store.queryQueue();
  check('Test 13a: Queue sorts CRITICAL before LOW and breaks ties by earlier timestamp',
    sorted.counts.CRITICAL === 2 &&
    sorted.counts.LOW === 1 &&
    sorted.items[0].message_id === 'M-CRIT-1' &&
    sorted.items[1].message_id === 'M-CRIT-2' &&
    sorted.items[2].message_id === 'M-LOW'
  );

  const filtered = store.queryQueue({ priority: 'CRITICAL', location: 'Ameerpet' });
  check('Test 13b: Queue filters by priority and location',
    filtered.total_filtered === 1 && filtered.items[0].message_id === 'M-CRIT-1'
  );

  const paged = store.queryQueue({ page: 1, limit: 2 });
  check('Test 13c: Queue pagination returns requested slice',
    paged.items.length === 2 && paged.total_pages === 2
  );

  // Manual override
  const ov = store.overridePriority('M-LOW', {
    new_priority: 'HIGH',
    reason: 'Operator confirmed elderly caller in distress via callback',
    operator: { id: 'OP-9', name: 'Lead Operator' }
  });
  check('Test 12: Manual override updates priority, records audit trail & preserves AI priority',
    ov.success === true &&
    ov.item.priority === 'HIGH' &&
    ov.item.ai_generated_priority === 'LOW' &&
    ov.item.is_overridden === true &&
    ov.override.previous_priority === 'LOW' &&
    ov.override.operator_action === 'MANUAL_PRIORITY_OVERRIDE' &&
    ov.override.reason.includes('callback')
  );

  // 14. API error handling (400 on missing reason, 404 on unknown ID)
  let status400 = null;
  overrideIncidentPriority(
    { params: { incidentId: 'M-LOW' }, body: { new_priority: 'CRITICAL', reason: '' } },
    { status: (c) => ({ json: () => { status400 = c; } }) },
    () => {}
  );
  let status404 = null;
  overrideIncidentPriority(
    { params: { incidentId: 'NON_EXISTENT' }, body: { new_priority: 'CRITICAL', reason: 'Valid reason' } },
    { status: (c) => ({ json: () => { status404 = c; } }) },
    () => {}
  );
  check('Test 14: Override controller returns 400 for missing reason and 404 for unknown ID',
    status400 === 400 && status404 === 404
  );

  console.log(`\n================================================================`);
  console.log(`  PRIORITY ENGINE TESTS PASSED: ${passed} / ${passed} (100%)`);
  console.log(`================================================================\n`);
}

runTests();
