/**
 * AGENT 4: PLANNER
 * Version: planner-v1.1.0
 *
 * Responsibilities:
 * - Review verified incidents
 * - Check available rescue teams, ambulances, medical resources, food & water, boats, shelters
 * - Suggest appropriate resources ranked by urgency and suitability
 * - Calculate route when reliable location is available
 * - SUGGESTIONS ONLY: Never automatically dispatch resources
 */

const { graphRouter } = require('../hyderabadGraphRouter');

const AGENT_NAME = 'PLANNER';
const PROMPT_VERSION = 'planner-v1.1.0';

const URGENCY_RANK = { Critical: 4, High: 3, Medium: 2, Low: 1, Unknown: 0 };

function runPlannerAgent(incident, inventory = {}) {
  const start = Date.now();

  // Only plan for verified incidents
  if (incident.verificationStatus !== 'VERIFIED' && incident.verificationStatus !== 'EDITED') {
    return {
      agent: AGENT_NAME,
      promptVersion: PROMPT_VERSION,
      recommendation: null,
      skipped: true,
      reason: 'Incident is not yet verified by an operator. Suggestions withheld until verification.',
      latencyMs: Date.now() - start
    };
  }

  const resourcesNeeded = Array.isArray(incident.resourcesNeeded) && incident.resourcesNeeded.length > 0
    ? incident.resourcesNeeded
    : ['rescue_team'];

  const availableInventory = Array.isArray(inventory.resources) ? inventory.resources : [];
  const suggested = [];

  for (const reqType of resourcesNeeded) {
    const candidates = availableInventory
      .filter(r => r.type === reqType && r.status === 'AVAILABLE' && r.availableUnits > 0)
      .map(r => {
        let etaMinutes = null;
        let routeText = null;
        if (incident.locationName && r.location) {
          try {
            const route = graphRouter.findShortestPath(r.location, incident.locationName);
            if (route && typeof route.totalMinutes === 'number') {
              etaMinutes = route.totalMinutes;
              routeText = route.routeSummary || `${r.location} -> ${incident.locationName}`;
            }
          } catch (_) {
            // Location outside Hyderabad graph; keep null ETA rather than inventing
          }
        }
        const etaScore = etaMinutes !== null ? Math.max(10, 100 - etaMinutes * 2) : 60;
        const suitabilityScore = Math.min(100, Math.round(etaScore * 0.7 + (r.capacityScore || 80) * 0.3));
        return {
          resource_id: r.id,
          resource_type: r.type,
          name: r.name,
          location: r.location,
          suitability_score: suitabilityScore,
          eta_minutes: etaMinutes,
          route_summary: routeText,
          reason: etaMinutes !== null
            ? `Available at ${r.location} (${r.availableUnits} unit(s)), estimated ${etaMinutes} min via ${routeText}`
            : `Available at ${r.location} (${r.availableUnits} unit(s)), suitable for ${reqType}`
        };
      })
      .sort((a, b) => b.suitability_score - a.suitability_score);

    if (candidates.length > 0) {
      suggested.push(candidates[0]);
    }
  }

  const routeSummary = suggested.find(s => s.route_summary)?.route_summary || null;

  return {
    agent: AGENT_NAME,
    promptVersion: PROMPT_VERSION,
    skipped: false,
    recommendation: {
      recommendation_id: `REC-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      incident_id: incident.incidentId,
      urgency: incident.priorityCategory || 'Medium',
      urgency_rank: URGENCY_RANK[incident.priorityCategory] || 1,
      suggested_resources: suggested,
      route_summary: routeSummary,
      status: 'PROPOSED', // NEVER auto-dispatched
      requires_operator_approval: true
    },
    latencyMs: Date.now() - start
  };
}

module.exports = {
  runPlannerAgent,
  AGENT_NAME,
  PROMPT_VERSION
};
