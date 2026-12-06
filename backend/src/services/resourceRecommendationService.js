/**
 * Intelligent Incident-Based Resource Recommendation Engine (v2.0.0)
 *
 * - Supports 7 incident-specific matrices: Fire, Flood, Road Accident, Building Collapse,
 *   Medical Emergency, Cyclone/Storm, Industrial/Chemical Accident
 * - Configurable ambulance transport capacity (default 2 patients/ambulance)
 * - Distinguishes Available, Unavailable, Already Assigned, and Unknown Availability
 * - Preserves recommendation history & diffs when incident details change
 * - Suggestions only: internal assignments are labelled "Assigned in ResQFlow" (never "Dispatched")
 */

const { sanitizeText } = require('./securityService');

const RULE_VERSION = '2.0.0';
const DEFAULT_AMBULANCE_CAPACITY = 2; // patients per ambulance

const RESOURCE_CATEGORIES = [
  'fire_teams',
  'rescue_teams',
  'medical_teams',
  'ambulances',
  'rescue_boats',
  'food_supplies',
  'drinking_water',
  'temporary_shelters',
  'medical_supplies',
  'emergency_vehicles',
  'police_traffic',
  'other'
];

function haversineKm(c1, c2) {
  const R = 6371;
  const dLat = ((c2.lat - c1.lat) * Math.PI) / 180;
  const dLng = ((c2.lng - c1.lng) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((c1.lat * Math.PI) / 180) * Math.cos((c2.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function getInitialInventory() {
  const now = new Date().toISOString();
  return [
    {
      resource_id: 'RES-FIRE-01',
      name: 'Fire Engine 01 — Thermal Suppression Squad',
      category: 'fire_teams',
      quantity: 3,
      available_quantity: 3,
      capacity_per_unit: 6,
      availability_status: 'AVAILABLE',
      location: 'Ameerpet',
      coordinates: { lat: 17.4375, lng: 78.4482 },
      operational_status: 'OPERATIONAL',
      capabilities: ['firefighting', 'smoke_extraction', 'thermal_rescue'],
      last_updated: now,
      assigned_incident_id: null,
      source: 'State Fire Services'
    },
    {
      resource_id: 'RES-RT-01',
      name: 'NDRF Alpha Search & Rescue Team',
      category: 'rescue_teams',
      quantity: 3,
      available_quantity: 3,
      capacity_per_unit: 4,
      availability_status: 'AVAILABLE',
      location: 'Kukatpally',
      coordinates: { lat: 17.4947, lng: 78.4111 },
      operational_status: 'OPERATIONAL',
      capabilities: ['usar', 'extrication', 'flood_rescue', 'structural_rescue'],
      last_updated: now,
      assigned_incident_id: null,
      source: 'NDRF Control Inventory'
    },
    {
      resource_id: 'RES-MT-01',
      name: 'Mobile Trauma & Triage Medical Team',
      category: 'medical_teams',
      quantity: 3,
      available_quantity: 3,
      capacity_per_unit: 5,
      availability_status: 'AVAILABLE',
      location: 'Ameerpet',
      coordinates: { lat: 17.4375, lng: 78.4482 },
      operational_status: 'OPERATIONAL',
      capabilities: ['trauma', 'first_aid', 'triage', 'respiratory'],
      last_updated: now,
      assigned_incident_id: null,
      source: 'State Medical Directorate'
    },
    {
      resource_id: 'RES-AMB-01',
      name: 'ALS Ambulance Fleet North',
      category: 'ambulances',
      quantity: 5,
      available_quantity: 5,
      capacity_per_unit: DEFAULT_AMBULANCE_CAPACITY,
      availability_status: 'AVAILABLE',
      location: 'Kukatpally',
      coordinates: { lat: 17.4947, lng: 78.4111 },
      operational_status: 'OPERATIONAL',
      capabilities: ['als', 'cardiac', 'trauma_transport'],
      last_updated: now,
      assigned_incident_id: null,
      source: '108 Emergency Fleet'
    },
    {
      resource_id: 'RES-BOAT-01',
      name: 'Inflatable Flood Rescue Boats',
      category: 'rescue_boats',
      quantity: 3,
      available_quantity: 3,
      capacity_per_unit: 6,
      availability_status: 'AVAILABLE',
      location: 'KPHB',
      coordinates: { lat: 17.4932, lng: 78.3995 },
      operational_status: 'OPERATIONAL',
      capabilities: ['shallow_water', 'deep_water_rescue'],
      last_updated: now,
      assigned_incident_id: null,
      source: 'Municipal Disaster Cell'
    },
    {
      resource_id: 'RES-FOOD-01',
      name: 'Emergency Ration & Food Packs',
      category: 'food_supplies',
      quantity: 200,
      available_quantity: 200,
      capacity_per_unit: 1,
      availability_status: 'AVAILABLE',
      location: 'Miyapur',
      coordinates: { lat: 17.4969, lng: 78.3578 },
      operational_status: 'OPERATIONAL',
      capabilities: ['ready_to_eat_meals'],
      last_updated: now,
      assigned_incident_id: null,
      source: 'Civil Supplies Depot'
    },
    {
      resource_id: 'RES-WATER-01',
      name: 'Potable Drinking Water Tankers',
      category: 'drinking_water',
      quantity: 5,
      available_quantity: 5,
      capacity_per_unit: 20,
      availability_status: 'AVAILABLE',
      location: 'JNTU',
      coordinates: { lat: 17.4975, lng: 78.3914 },
      operational_status: 'OPERATIONAL',
      capabilities: ['potable_water', 'purification'],
      last_updated: now,
      assigned_incident_id: null,
      source: 'Water Board Emergency Unit'
    },
    {
      resource_id: 'RES-SHELTER-01',
      name: 'Kukatpally Community Relief Shelter',
      category: 'temporary_shelters',
      quantity: 150,
      available_quantity: 150,
      capacity_per_unit: 1,
      availability_status: 'AVAILABLE',
      location: 'Kukatpally',
      coordinates: { lat: 17.4947, lng: 78.4111 },
      operational_status: 'OPERATIONAL',
      capabilities: ['beds', 'sanitation', 'power_backup'],
      last_updated: now,
      assigned_incident_id: null,
      source: 'District Relief Office'
    },
    {
      resource_id: 'RES-MEDSUP-01',
      name: 'Emergency Trauma & Burn Kits',
      category: 'medical_supplies',
      quantity: 40,
      available_quantity: 40,
      capacity_per_unit: 1,
      availability_status: 'AVAILABLE',
      location: 'Erragadda',
      coordinates: { lat: 17.4552, lng: 78.4357 },
      operational_status: 'OPERATIONAL',
      capabilities: ['trauma_kit', 'burn_dressing', 'oxygen'],
      last_updated: now,
      assigned_incident_id: null,
      source: 'Central Medical Store'
    },
    {
      resource_id: 'RES-VEH-01',
      name: 'Heavy Extrication & Clearance Vehicles',
      category: 'emergency_vehicles',
      quantity: 2,
      available_quantity: 2,
      capacity_per_unit: 1,
      availability_status: 'AVAILABLE',
      location: 'Ameerpet',
      coordinates: { lat: 17.4375, lng: 78.4482 },
      operational_status: 'OPERATIONAL',
      capabilities: ['off_road', 'debris_clearance', 'tree_clearance'],
      last_updated: now,
      assigned_incident_id: null,
      source: 'Municipal Engineering'
    },
    {
      resource_id: 'RES-POL-01',
      name: 'Traffic Police & Perimeter Unit',
      category: 'police_traffic',
      quantity: 4,
      available_quantity: 4,
      capacity_per_unit: 1,
      availability_status: 'AVAILABLE',
      location: 'Kukatpally',
      coordinates: { lat: 17.4947, lng: 78.4111 },
      operational_status: 'OPERATIONAL',
      capabilities: ['traffic_clearance', 'perimeter_control', 'crowd_safety'],
      last_updated: now,
      assigned_incident_id: null,
      source: 'Traffic Police Command'
    },
    {
      resource_id: 'RES-HAZ-01',
      name: 'HAZMAT & Protective Response Unit',
      category: 'other',
      quantity: 2,
      available_quantity: 2,
      capacity_per_unit: 1,
      availability_status: 'AVAILABLE',
      location: 'Erragadda',
      coordinates: { lat: 17.4552, lng: 78.4357 },
      operational_status: 'OPERATIONAL',
      capabilities: ['hazmat', 'chemical_containment', 'ppe'],
      last_updated: now,
      assigned_incident_id: null,
      source: 'Industrial Safety Directorate'
    }
  ];
}

function classifyIncidentDomain(incident) {
  const text = `${incident.incident_type || ''} ${incident.original_message || ''}`.toLowerCase();
  if (/chemical|toxic|gas\s*leak|industrial|hazmat|acid|fume/.test(text)) return 'CHEMICAL';
  if (/collapse|collapsed|rubble|debris\s*under|building\s*fell/.test(text)) return 'BUILDING_COLLAPSE';
  if (/fire|blaze|flames|smoke\s*is\s*spreading|aag|agun|आग|আগুন|🔥/.test(text)) return 'FIRE';
  if (/bus|truck|car|highway|collision|collided|road\s*accident|vehicle\s*crash/.test(text)) return 'ROAD_ACCIDENT';
  if (/flood|floodwater|waterlog|submerged|bonna|baadh|jol|বন্যা|बाढ़/.test(text)) return 'FLOOD';
  if (/cyclone|storm|hurricane|typhoon|gale|tree\s*fell/.test(text)) return 'CYCLONE';
  if (/breathing|chest\s*pain|cardiac|unconscious|medical|asthma|sick/.test(text)) return 'MEDICAL';
  return 'GENERAL';
}

function buildRequirementPlan(incident, options = {}) {
  const domain = classifyIncidentDomain(incident);
  const text = `${incident.original_message || ''} ${(incident.reasons || []).join(' ')}`.toLowerCase();
  const injured = typeof incident.injured_count === 'number' ? incident.injured_count : null;
  const trapped = typeof incident.people_trapped === 'number' ? incident.people_trapped : null;
  const affected = typeof incident.people_affected === 'number' ? incident.people_affected : null;
  const ambCap = options.ambulanceCapacity || DEFAULT_AMBULANCE_CAPACITY;

  const fireSpreading = /spreading|major\s*fire|large\s*fire|out\s*of\s*control/.test(text);
  const occupiedOrCommercial = /commercial|building|mall|school|hospital|office|apartment|occupied/.test(text);
  const trafficOrRoad = /traffic|road|highway|jam|block|access/.test(text);
  const fuelOrFireRisk = /fire|fuel\s*leak|smoke|spark|explosion/.test(text);
  const hazmatRisk = /chemical|gas|toxic|fume|smell/.test(text);
  const waterShortage = /drinking\s*water|water\s*unavailable|no\s*water|thirst/.test(text);
  const foodShortage = /food|hungry|ration|khabar|khana/.test(text);

  const reqs = [];
  const addReq = (category, qty, rule, reason) => {
    if (!reqs.some(r => r.category === category)) {
      reqs.push({ category, desired_quantity: qty, calculation_rule: rule, reason });
    }
  };

  if (domain === 'FIRE') {
    const fireUnits = fireSpreading || (trapped && trapped > 0) ? 2 : 1;
    addReq('fire_teams', fireUnits, `fireSpreading=${fireSpreading}, trapped=${trapped ?? 0}`,
      fireSpreading ? 'Fire response is recommended because an active spreading fire is reported.' : 'Fire response is recommended to suppress the reported fire.');
    if (injured && injured > 0) {
      const ambQty = Math.ceil(injured / ambCap);
      addReq('ambulances', ambQty, `ceil(${injured} injured / ${ambCap} transport capacity)`,
        `Medical transport (${ambQty} ambulance unit(s) at ${ambCap} patients/unit capacity) is recommended because ${injured} injuries are reported.`);
      addReq('medical_teams', Math.max(1, Math.ceil(injured / 4)), `ceil(${injured} injured / 4)`,
        `Medical team & triage support recommended for ${injured} injured people.`);
      addReq('medical_supplies', Math.max(1, injured), `1 kit per injured person (${injured})`,
        'Emergency burn & trauma kits recommended for reported injuries.');
    }
    if (trapped && trapped > 0) {
      addReq('rescue_teams', Math.max(1, Math.ceil(trapped / 4)), `ceil(${trapped} trapped / 4)`,
        `Specialized rescue team recommended because ${trapped} people are reported trapped.`);
    }
    if (fireSpreading || occupiedOrCommercial || trafficOrRoad || (injured && injured > 0)) {
      addReq('police_traffic', 1, 'perimeter/traffic access required for fire & medical vehicles',
        'Police traffic-control support is suggested to maintain emergency vehicle access and perimeter safety.');
    }
  } else if (domain === 'FLOOD') {
    if ((trapped && trapped > 0) || /boat|stranded|water/.test(text)) {
      const boatQty = trapped ? Math.max(1, Math.ceil(trapped / 6)) : 1;
      addReq('rescue_boats', boatQty, `ceil(${trapped ?? 1} trapped / 6 per boat)`,
        `Rescue boats recommended for water rescue${trapped ? ` (${trapped} people trapped)` : ''}.`);
      addReq('rescue_teams', trapped ? Math.max(1, Math.ceil(trapped / 4)) : 1, `ceil(${trapped ?? 1} / 4)`,
        'Water rescue team recommended for flood evacuation.');
    }
    if (waterShortage) {
      addReq('drinking_water', Math.max(1, Math.ceil((affected || 20) / 20)), `ceil(${affected ?? 20} affected / 20)`,
        'Drinking water supplies recommended because drinking water is reported unavailable.');
    }
    if (foodShortage) {
      addReq('food_supplies', Math.max(1, affected || 10), `affected=${affected ?? 'unspecified'}`,
        'Food supplies recommended based on reported food shortage.');
    }
    if ((trapped && trapped > 0) || /evacuate|shelter|elderly|children/.test(text)) {
      addReq('temporary_shelters', Math.max(1, affected || trapped || 10), `evacuation capacity`,
        'Temporary shelter support recommended for displaced/vulnerable residents.');
    }
    if (injured && injured > 0) {
      addReq('ambulances', Math.ceil(injured / ambCap), `ceil(${injured} / ${ambCap})`,
        `Ambulances recommended for ${injured} injured people.`);
      addReq('medical_teams', 1, 'medical care for flood injuries', 'Medical team recommended for reported injuries.');
    }
  } else if (domain === 'ROAD_ACCIDENT') {
    if (injured && injured > 0) {
      const ambQty = Math.ceil(injured / ambCap);
      addReq('ambulances', ambQty, `ceil(${injured} injured / ${ambCap} capacity)`,
        `Ambulances (${ambQty} unit(s) at ${ambCap} patients/unit) recommended for ${injured} injured people.`);
      addReq('medical_teams', Math.max(1, Math.ceil(injured / 4)), `ceil(${injured} / 4)`,
        'Emergency medical team recommended for crash triage.');
      addReq('medical_supplies', injured, `1 kit per injured`, 'Trauma kits recommended.');
    }
    if (trapped && trapped > 0) {
      addReq('rescue_teams', Math.max(1, Math.ceil(trapped / 4)), `ceil(${trapped} trapped / 4)`,
        `Extrication rescue team recommended for ${trapped} trapped inside vehicle.`);
    }
    if (fuelOrFireRisk) {
      addReq('fire_teams', 1, 'fire/fuel hazard reported', 'Fire & rescue support recommended due to fire/fuel hazard.');
    }
    addReq('police_traffic', 1, 'highway/road crash traffic clearance',
      'Police traffic-control officers recommended for road clearance and accident perimeter.');
  } else if (domain === 'BUILDING_COLLAPSE') {
    addReq('rescue_teams', trapped ? Math.max(1, Math.ceil(trapped / 4)) : 2, `USAR team for collapse`,
      'Urban Search & Rescue team recommended for structural collapse extrication.');
    addReq('emergency_vehicles', 1, 'heavy debris/structural equipment',
      'Heavy rescue & structural support vehicle recommended.');
    if ((injured && injured > 0) || /injur/.test(text)) {
      const injCount = injured || 1;
      addReq('ambulances', Math.ceil(injCount / ambCap), `ceil(${injCount} / ${ambCap})`,
        `Ambulances recommended for ${injured ?? 'reported'} injured people.`);
      addReq('medical_teams', 1, 'trauma triage', 'Medical team recommended on scene.');
    }
    addReq('police_traffic', 1, 'collapse perimeter & crowd control',
      'Police perimeter and crowd-control support recommended around unstable structure.');
    if (fuelOrFireRisk) {
      addReq('fire_teams', 1, 'secondary fire/gas hazard', 'Fire service recommended for reported fire/gas risk.');
    }
  } else if (domain === 'MEDICAL') {
    const qty = injured ? Math.ceil(injured / ambCap) : 1;
    addReq('medical_teams', 1, 'medical emergency triage', 'Emergency medical team recommended.');
    addReq('ambulances', qty, injured ? `ceil(${injured} / ${ambCap})` : '1 baseline unit (patient count unspecified)',
      'Ambulance transport support recommended.');
    if (hazmatRisk) {
      addReq('other', 1, 'chemical/gas exposure PPE & hazmat check',
        'Hazardous-material & protective equipment recommended due to chemical smell/exposure.');
      addReq('police_traffic', 1, 'building evacuation perimeter', 'Police perimeter support recommended.');
    }
  } else if (domain === 'CYCLONE') {
    addReq('rescue_teams', 1, 'storm search & rescue', 'Search and rescue team recommended for cyclone impact.');
    addReq('temporary_shelters', Math.max(1, affected || 20), 'cyclone shelter', 'Emergency shelter recommended.');
    addReq('emergency_vehicles', 1, 'tree & road clearance', 'Road & tree clearance vehicle recommended.');
    if (waterShortage) addReq('drinking_water', 2, 'storm water supply', 'Drinking water supplies recommended.');
    if (foodShortage) addReq('food_supplies', Math.max(1, affected || 20), 'storm food supply', 'Food supplies recommended.');
    if (injured && injured > 0) addReq('ambulances', Math.ceil(injured / ambCap), `ceil(${injured} / ${ambCap})`, 'Ambulances recommended.');
  } else if (domain === 'CHEMICAL') {
    addReq('other', 1, 'specialized hazmat response', 'Specialized hazardous-material response team recommended.');
    addReq('medical_teams', 1, 'chemical exposure triage', 'Medical team with protective equipment recommended.');
    addReq('ambulances', injured ? Math.ceil(injured / ambCap) : 1, 'hazmat patient transport', 'Ambulances recommended.');
    addReq('police_traffic', 1, 'exclusion zone perimeter', 'Police perimeter management recommended.');
    if (fuelOrFireRisk) addReq('fire_teams', 1, 'fire/explosion risk', 'Fire service recommended due to fire risk.');
  } else {
    addReq('rescue_teams', 1, 'baseline emergency assessment', 'General rescue team recommended pending clarification.');
  }

  return { domain, requirements: reqs };
}

class ResourceRecommendationService {
  constructor() {
    this.reset();
  }

  reset() {
    this.inventory = getInitialInventory();
    this.recommendations = [];
    this.assignments = [];
    this.assignmentAuditLog = [];
  }

  getInventory() {
    return this.inventory.map(r => ({
      ...r,
      availability_display: r.available_quantity === null || r.available_quantity === undefined
        ? 'Resource availability unknown'
        : r.assigned_incident_id
          ? `Already Assigned (${r.assigned_incident_id})`
          : r.available_quantity === 0
            ? 'Required resource unavailable – additional support needed'
            : `${r.available_quantity} / ${r.quantity} available`
    }));
  }

  addOrUpdateResource(resource) {
    const idx = this.inventory.findIndex(r => r.resource_id === resource.resource_id);
    const record = { ...resource, last_updated: new Date().toISOString() };
    if (idx >= 0) this.inventory[idx] = record;
    else this.inventory.push(record);
    return record;
  }

  generateRecommendation(incident, options = {}) {
    if (!incident) return { success: false, error: 'Incident is required.' };
    if (incident.resource_allocation_locked) {
      return { success: false, error: 'Incident is merged into a primary incident; resource allocation is locked.' };
    }

    const { domain, requirements } = buildRequirementPlan(incident, options);
    const items = [];
    const limitations = [];
    const availableResources = [];
    const unavailableResources = [];
    const unknownAvailabilityResources = [];
    const alreadyAssignedResources = [];

    if (!incident.coordinates || incident.coordinates.lat == null) {
      limitations.push('Incident location/coordinates unavailable; distance and ETA cannot be reliably calculated.');
    }
    if (incident.injured_count === null || incident.injured_count === undefined) {
      limitations.push('Injury count not specified; patient transport requirements need triage.');
    }

    for (const req of requirements) {
      const allInCategory = this.inventory.filter(r => r.category === req.category);

      const unknownUnits = allInCategory.filter(r => r.available_quantity === null || r.available_quantity === undefined);
      const assignedElsewhere = allInCategory.filter(r => r.assigned_incident_id && r.assigned_incident_id !== incident.incident_id);
      const unavailableUnits = allInCategory.filter(r => (r.available_quantity === 0 || r.operational_status !== 'OPERATIONAL') && !r.assigned_incident_id);
      const eligible = allInCategory
        .filter(r => r.operational_status === 'OPERATIONAL' && typeof r.available_quantity === 'number' && r.available_quantity > 0 && (!r.assigned_incident_id || r.assigned_incident_id === incident.incident_id))
        .map(r => {
          let distanceKm = null;
          let etaMin = null;
          if (incident.coordinates?.lat != null && r.coordinates?.lat != null) {
            distanceKm = Number(haversineKm(incident.coordinates, r.coordinates).toFixed(1));
            etaMin = Math.max(3, Math.round(distanceKm * 2.5));
          }
          const score = distanceKm !== null ? Math.max(10, 100 - distanceKm * 3) : 60;
          return { resource: r, distanceKm, etaMin, score };
        })
        .sort((a, b) => b.score - a.score);

      unknownUnits.forEach(u => unknownAvailabilityResources.push({ resource_id: u.resource_id, name: u.name, category: u.category, status: 'Resource availability unknown' }));
      assignedElsewhere.forEach(u => alreadyAssignedResources.push({ resource_id: u.resource_id, name: u.name, category: u.category, assigned_to: u.assigned_incident_id }));
      unavailableUnits.forEach(u => unavailableResources.push({ resource_id: u.resource_id, name: u.name, category: u.category, status: 'Required resource unavailable – additional support needed' }));

      if (eligible.length === 0) {
        const statusMsg = unknownUnits.length > 0
          ? 'Resource availability unknown'
          : 'Required resource unavailable – additional support needed';
        limitations.push(`${req.category}: ${statusMsg}.`);
        items.push({
          resource_id: null,
          resource_name: `Unfulfilled (${req.category})`,
          category: req.category,
          desired_quantity: req.desired_quantity,
          recommended_quantity: 0,
          available_quantity: 0,
          availability_status: statusMsg,
          distance_km: null,
          eta_minutes: null,
          calculation_rule: req.calculation_rule,
          reason: req.reason
        });
        continue;
      }

      const best = eligible[0];
      availableResources.push({
        resource_id: best.resource.resource_id,
        name: best.resource.name,
        category: best.resource.category,
        available_quantity: best.resource.available_quantity,
        location: best.resource.location
      });

      const safeQty = Math.min(req.desired_quantity, best.resource.available_quantity);
      if (safeQty < req.desired_quantity) {
        limitations.push(`Insufficient ${req.category} capacity: needed ${req.desired_quantity}, only ${best.resource.available_quantity} available.`);
      }

      items.push({
        resource_id: best.resource.resource_id,
        resource_name: best.resource.name,
        category: req.category,
        desired_quantity: req.desired_quantity,
        recommended_quantity: safeQty,
        available_quantity: best.resource.available_quantity,
        availability_status: best.resource.availability_status,
        distance_km: best.distanceKm,
        eta_minutes: best.etaMin,
        calculation_rule: req.calculation_rule,
        reason: req.reason
      });
    }

    const previousRec = this.recommendations.find(r => r.incident_id === incident.incident_id);
    const changesFromPrevious = [];
    if (previousRec) {
      if ((previousRec.incident_snapshot?.injured_count ?? null) !== (incident.injured_count ?? null)) {
        changesFromPrevious.push(`injured_count: ${previousRec.incident_snapshot?.injured_count ?? 'null'} -> ${incident.injured_count ?? 'null'}`);
      }
      if ((previousRec.incident_snapshot?.people_trapped ?? null) !== (incident.people_trapped ?? null)) {
        changesFromPrevious.push(`people_trapped: ${previousRec.incident_snapshot?.people_trapped ?? 'null'} -> ${incident.people_trapped ?? 'null'}`);
      }
    }

    const rec = {
      recommendation_id: `REC-V2-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
      incident_id: incident.incident_id,
      incident_domain: domain,
      incident_priority: incident.priority || 'MEDIUM',
      rule_version: RULE_VERSION,
      incident_snapshot: {
        injured_count: incident.injured_count ?? null,
        people_trapped: incident.people_trapped ?? null,
        people_affected: incident.people_affected ?? null,
        location: incident.location ?? null
      },
      previous_recommendation_id: previousRec ? previousRec.recommendation_id : null,
      changes_from_previous: changesFromPrevious,
      suggested_items: items,
      available_resources: availableResources,
      unavailable_resources: unavailableResources,
      unknown_availability_resources: unknownAvailabilityResources,
      already_assigned_resources: alreadyAssignedResources,
      limitations,
      status: 'PROPOSED',
      assignment_status: 'NOT_ASSIGNED',
      requires_operator_approval: true,
      created_at: new Date().toISOString()
    };

    this.recommendations.unshift(rec);
    return { success: true, recommendation: rec };
  }

  getRecommendationsForIncident(incidentId) {
    return this.recommendations.filter(r => r.incident_id === incidentId);
  }

  editRecommendationQuantity(recommendationId, category, newQuantity, operator = {}) {
    const rec = this.recommendations.find(r => r.recommendation_id === recommendationId);
    if (!rec) return { success: false, statusCode: 404, error: 'Recommendation not found.' };
    if (rec.status === 'APPROVED') return { success: false, statusCode: 400, error: 'Cannot edit an already approved recommendation.' };

    const item = rec.suggested_items.find(i => i.category === category);
    if (!item) return { success: false, statusCode: 404, error: `Category ${category} not found in recommendation.` };

    const qty = parseInt(newQuantity, 10);
    if (Number.isNaN(qty) || qty < 0) return { success: false, statusCode: 400, error: 'Quantity must be a non-negative integer.' };
    if (item.available_quantity !== undefined && qty > item.available_quantity) {
      return { success: false, statusCode: 409, error: `Requested quantity (${qty}) exceeds available inventory (${item.available_quantity}).` };
    }

    item.recommended_quantity = qty;
    item.edited_by = operator.name || 'Control Room Operator';
    return { success: true, recommendation: rec };
  }

  approveRecommendation(recommendationId, { operator = {}, note = '' } = {}) {
    const rec = this.recommendations.find(r => r.recommendation_id === recommendationId);
    if (!rec) return { success: false, statusCode: 404, error: 'Recommendation not found.' };
    if (rec.status === 'APPROVED') return { success: false, statusCode: 400, error: 'Recommendation has already been approved.' };
    if (rec.status === 'REJECTED') return { success: false, statusCode: 400, error: 'Cannot approve a rejected recommendation.' };

    for (const item of rec.suggested_items) {
      if (!item.resource_id || item.recommended_quantity <= 0) continue;
      const inv = this.inventory.find(r => r.resource_id === item.resource_id);
      if (!inv || inv.available_quantity === null || inv.available_quantity < item.recommended_quantity) {
        return {
          success: false,
          statusCode: 409,
          error: `Insufficient inventory for ${item.resource_name} (requested ${item.recommended_quantity}, available ${inv?.available_quantity ?? 'Unknown'}).`
        };
      }
      if (inv.assigned_incident_id && inv.assigned_incident_id !== rec.incident_id) {
        return {
          success: false,
          statusCode: 409,
          error: `${inv.name} is already assigned to ${inv.assigned_incident_id}. Double allocation prevented.`
        };
      }
    }

    const assignedResources = [];
    for (const item of rec.suggested_items) {
      if (!item.resource_id || item.recommended_quantity <= 0) continue;
      const inv = this.inventory.find(r => r.resource_id === item.resource_id);
      inv.available_quantity -= item.recommended_quantity;
      inv.assigned_incident_id = rec.incident_id;
      inv.last_updated = new Date().toISOString();
      inv.availability_status = inv.available_quantity === 0 ? 'UNAVAILABLE' : 'PARTIALLY_AVAILABLE';
      assignedResources.push({ resource_id: inv.resource_id, quantity_assigned: item.recommended_quantity });
    }

    rec.status = 'APPROVED';
    rec.assignment_status = 'Assigned in ResQFlow';
    rec.approved_by = operator.name || 'Control Room Operator';
    rec.approval_note = sanitizeText(note);
    rec.approved_at = new Date().toISOString();

    const assignment = {
      assignment_id: `ASG-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      recommendation_id: recommendationId,
      incident_id: rec.incident_id,
      assigned_resources: assignedResources,
      status: 'Assigned in ResQFlow',
      operator_name: rec.approved_by,
      note: rec.approval_note,
      created_at: rec.approved_at
    };
    this.assignments.unshift(assignment);

    const auditEntry = {
      audit_id: `RES-AUD-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      recommendation_id: recommendationId,
      assignment_id: assignment.assignment_id,
      incident_id: rec.incident_id,
      action: 'OPERATOR_APPROVED_ASSIGNMENT',
      operator_id: operator.id || 'OPERATOR_1',
      operator_name: rec.approved_by,
      assigned_resources: assignedResources,
      note: rec.approval_note,
      timestamp: rec.approved_at
    };
    this.assignmentAuditLog.unshift(auditEntry);

    return { success: true, recommendation: rec, assignment, audit: auditEntry };
  }

  cancelAssignment(assignmentId, operator = {}) {
    const asg = this.assignments.find(a => a.assignment_id === assignmentId);
    if (!asg) return { success: false, statusCode: 404, error: 'Assignment not found.' };
    if (asg.status === 'CANCELLED') return { success: false, statusCode: 400, error: 'Assignment already cancelled.' };

    for (const item of asg.assigned_resources) {
      const inv = this.inventory.find(r => r.resource_id === item.resource_id);
      if (inv) {
        inv.available_quantity = Math.min(inv.quantity, (inv.available_quantity || 0) + item.quantity_assigned);
        inv.assigned_incident_id = null;
        inv.availability_status = inv.available_quantity === inv.quantity ? 'AVAILABLE' : 'PARTIALLY_AVAILABLE';
        inv.last_updated = new Date().toISOString();
      }
    }

    asg.status = 'CANCELLED';
    asg.cancelled_by = operator.name || 'Control Room Operator';
    asg.cancelled_at = new Date().toISOString();

    const rec = this.recommendations.find(r => r.recommendation_id === asg.recommendation_id);
    if (rec) rec.assignment_status = 'CANCELLED';

    this.assignmentAuditLog.unshift({
      audit_id: `RES-CAN-${Date.now()}`,
      assignment_id: assignmentId,
      incident_id: asg.incident_id,
      action: 'OPERATOR_CANCELLED_ASSIGNMENT',
      operator_name: asg.cancelled_by,
      timestamp: asg.cancelled_at
    });

    return { success: true, assignment: asg };
  }

  rejectRecommendation(recommendationId, { operator = {}, note = '' } = {}) {
    const rec = this.recommendations.find(r => r.recommendation_id === recommendationId);
    if (!rec) return { success: false, statusCode: 404, error: 'Recommendation not found.' };
    if (rec.status === 'APPROVED') return { success: false, statusCode: 400, error: 'Cannot reject an already approved recommendation.' };
    rec.status = 'REJECTED';
    rec.approved_by = operator.name || 'Control Room Operator';
    rec.approval_note = sanitizeText(note || 'Rejected by operator');
    rec.approved_at = new Date().toISOString();
    return { success: true, recommendation: rec };
  }
}

const resourceRecommendationService = new ResourceRecommendationService();

module.exports = {
  ResourceRecommendationService,
  resourceRecommendationService,
  RESOURCE_CATEGORIES,
  RULE_VERSION,
  DEFAULT_AMBULANCE_CAPACITY,
  classifyIncidentDomain,
  buildRequirementPlan
};
