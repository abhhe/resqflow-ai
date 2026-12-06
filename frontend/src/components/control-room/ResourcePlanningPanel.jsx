import React from 'react';

const ResourcePlanningPanel = ({
  v1Recs,
  v1Inventory,
  v1ResAudit,
  expandedRuleId,
  setExpandedRuleId,
  onRefreshResources,
  onEditQty,
  onPlanDecision,
  legacyRecommendations,
  legacyResources,
  onLegacyDecision,
  lang,
  t
}) => {
  return (
    <div className="space-y-5">
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-white">AI-SUGGESTED RESPONSE PLAN (Operator Approval Required)</h2>
          <button
            type="button"
            onClick={onRefreshResources}
            className="px-3 py-1 rounded bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 border border-slate-700"
          >
            Refresh Inventory
          </button>
        </div>

        {v1Recs.length === 0 ? (
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 text-xs text-slate-400">
            No AI-suggested response plans yet. Open <strong>Ranked Queue</strong> and click <strong>AI Response Plan</strong> on any incident.
          </div>
        ) : (
          <div className="space-y-4">
            {v1Recs.map(rec => (
              <div key={rec.recommendation_id} className="bg-slate-900 border border-blue-500/30 rounded-xl p-4 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono font-bold text-white">{rec.recommendation_id}</span>
                    <span className="px-2 py-0.5 rounded bg-blue-900/70 text-blue-200 font-bold">{rec.incident_domain}</span>
                    <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-200">Priority: {rec.incident_priority}</span>
                    <span className="text-slate-400">
                      Injured: <strong>{rec.incident_snapshot?.injured_count ?? 'Unknown'}</strong> •
                      Trapped: <strong>{rec.incident_snapshot?.people_trapped ?? 'Unknown'}</strong> •
                      Affected: <strong>{rec.incident_snapshot?.people_affected ?? 'Unknown'}</strong>
                    </span>
                  </div>
                  <span className={`px-2.5 py-0.5 rounded font-bold text-white ${
                    rec.status === 'APPROVED' ? 'bg-emerald-600' :
                    rec.status === 'REJECTED' ? 'bg-red-600' : 'bg-amber-600'
                  }`}>
                    {rec.assignment_status === 'Assigned in ResQFlow' ? 'Assigned in ResQFlow' : rec.status}
                  </span>
                </div>

                {rec.changes_from_previous?.length > 0 && (
                  <div className="bg-purple-950/40 border border-purple-500/40 rounded p-2 text-purple-200">
                    <strong>Updated from previous plan:</strong> {rec.changes_from_previous.join(' • ')}
                  </div>
                )}

                <div className="space-y-2">
                  {rec.suggested_items.map((item, idx) => (
                    <div key={idx} className="bg-slate-950 border border-slate-800 rounded-lg p-3 space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <strong className="text-white">{item.resource_name}</strong>{' '}
                          <span className="text-slate-400">({item.category})</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className={`px-2 py-0.5 rounded font-semibold ${
                            item.recommended_quantity > 0 ? 'bg-emerald-900/70 text-emerald-300' : 'bg-amber-900/70 text-amber-300'
                          }`}>
                            {item.recommended_quantity > 0 ? `Suggested Qty: ${item.recommended_quantity} (Avail: ${item.available_quantity})` : item.availability_status}
                          </span>
                          {rec.status === 'PROPOSED' && item.resource_id && (
                            <input
                              type="number"
                              min={0}
                              max={item.available_quantity}
                              defaultValue={item.recommended_quantity}
                              aria-label={`Edit quantity for ${item.category}`}
                              onBlur={e => {
                                const val = Number(e.target.value);
                                if (!Number.isNaN(val) && val !== item.recommended_quantity) {
                                  onEditQty(rec.recommendation_id, item.category, val);
                                }
                              }}
                              className="w-16 bg-slate-900 border border-slate-700 rounded px-2 py-0.5 text-white"
                            />
                          )}
                          <button
                            type="button"
                            onClick={() => setExpandedRuleId(expandedRuleId === `${rec.recommendation_id}-${idx}` ? null : `${rec.recommendation_id}-${idx}`)}
                            className="text-blue-400 hover:underline"
                          >
                            {expandedRuleId === `${rec.recommendation_id}-${idx}` ? 'Hide Rule' : 'Explain'}
                          </button>
                        </div>
                      </div>
                      <div className="text-slate-300">{item.reason}</div>
                      {expandedRuleId === `${rec.recommendation_id}-${idx}` && (
                        <div className="text-[11px] text-slate-400 bg-slate-900 rounded p-2 border border-slate-800">
                          <strong>Calculation Rule:</strong> {item.calculation_rule} •
                          {item.distance_km !== null ? ` Distance: ${item.distance_km} km (~${item.eta_minutes} min ETA)` : ' Distance/ETA unavailable'}
                        </div>
                      )}
                    </div>
                  ))}
                </div>

                {rec.limitations?.length > 0 && (
                  <div className="bg-amber-950/40 border border-amber-500/30 rounded p-2 text-amber-200">
                    <strong>Limitations:</strong> {rec.limitations.join(' • ')}
                  </div>
                )}

                {rec.status === 'PROPOSED' && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => onPlanDecision(rec.recommendation_id, 'APPROVE')}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 font-semibold text-white"
                    >
                      Approve &amp; Assign in ResQFlow
                    </button>
                    <button
                      type="button"
                      onClick={() => onPlanDecision(rec.recommendation_id, 'REJECT')}
                      className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 font-semibold text-white"
                    >
                      Reject Plan
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      <div>
        <h3 className="text-base font-bold text-white mb-2">Live Resource Inventory ({v1Inventory.length} Units)</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {v1Inventory.map(res => (
            <div key={res.resource_id} className="bg-slate-900 border border-slate-800 rounded-xl p-3 text-xs space-y-1">
              <div className="flex justify-between items-center gap-2">
                <span className="font-bold text-white">{res.name}</span>
                <span className={`px-2 py-0.5 rounded font-semibold shrink-0 ${
                  res.available_quantity > 0 && !res.assigned_incident_id
                    ? 'bg-emerald-900/70 text-emerald-300'
                    : 'bg-amber-900/70 text-amber-300'
                }`}>
                  {res.availability_display}
                </span>
              </div>
              <div className="text-slate-400">Category: {res.category} • Base: {res.location || 'Unknown'}</div>
            </div>
          ))}
        </div>
      </div>

      {v1ResAudit.length > 0 && (
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-2">
          <h3 className="text-sm font-bold text-white">Assignment Audit Trail</h3>
          {v1ResAudit.map(a => (
            <div key={a.audit_id} className="bg-slate-950 border border-slate-800 rounded px-3 py-2 text-xs flex justify-between">
              <span><strong>{a.action}</strong> for {a.incident_id} by {a.operator_name}</span>
              <span className="text-slate-500">{new Date(a.timestamp).toLocaleTimeString()}</span>
            </div>
          ))}
        </div>
      )}

      {legacyRecommendations.length > 0 && (
        <div>
          <h3 className="text-base font-bold text-white mb-2">Pipeline Recommendations</h3>
          <div className="space-y-3">
            {legacyRecommendations.map(rec => (
              <div key={rec.recommendation_id} className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-2.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-mono font-bold text-white">{rec.recommendation_id} ({rec.incident_id})</span>
                  <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-200">{rec.status}</span>
                </div>
                {rec.status === 'PROPOSED' && (
                  <div className="flex gap-2">
                    <button type="button" onClick={() => onLegacyDecision(rec.recommendation_id, 'APPROVE')} className="px-3 py-1 rounded bg-emerald-600 text-white font-semibold">
                      {t(lang, 'approvePlan')}
                    </button>
                    <button type="button" onClick={() => onLegacyDecision(rec.recommendation_id, 'REJECT')} className="px-3 py-1 rounded bg-red-600 text-white font-semibold">
                      {t(lang, 'rejectPlan')}
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {legacyResources.length > 0 && (
        <div className="text-xs text-slate-500">
          Pipeline reserve inventory: {legacyResources.length} unit group(s) active.
        </div>
      )}
    </div>
  );
};

export default ResourcePlanningPanel;
