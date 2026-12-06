import React from 'react';

const RankedQueuePanel = ({
  v1Queue,
  v1Search,
  setV1Search,
  v1FilterPri,
  setV1FilterPri,
  v1FilterVer,
  setV1FilterVer,
  overrideTargetId,
  setOverrideTargetId,
  overrideNewPriority,
  setOverrideNewPriority,
  overrideReasonText,
  setOverrideReasonText,
  onOverridePriority,
  onGeneratePlan,
  onVerifyV1Incident
}) => {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { label: 'CRITICAL', val: v1Queue.counts?.CRITICAL || 0, color: 'text-red-400 border-red-500/40' },
          { label: 'HIGH', val: v1Queue.counts?.HIGH || 0, color: 'text-orange-400 border-orange-500/40' },
          { label: 'MEDIUM', val: v1Queue.counts?.MEDIUM || 0, color: 'text-blue-400 border-blue-500/40' },
          { label: 'LOW', val: v1Queue.counts?.LOW || 0, color: 'text-emerald-400 border-emerald-500/40' }
        ].map(c => (
          <div key={c.label} className={`bg-slate-900 border rounded-xl p-3 ${c.color}`}>
            <div className="text-xs font-bold">{c.label}</div>
            <div className="text-2xl font-bold mt-1">{c.val}</div>
          </div>
        ))}
      </div>

      <div className="bg-slate-900 border border-slate-800 rounded-xl p-3 flex flex-wrap gap-2 items-center">
        <input
          type="text"
          aria-label="Search ranked incidents"
          value={v1Search}
          onChange={e => setV1Search(e.target.value)}
          placeholder="Search ranked incidents..."
          className="flex-1 min-w-[200px] bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white"
        />
        <select
          aria-label="Filter ranked queue by priority"
          value={v1FilterPri}
          onChange={e => setV1FilterPri(e.target.value)}
          className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-white"
        >
          <option value="ALL">All Priorities</option>
          <option value="CRITICAL">CRITICAL</option>
          <option value="HIGH">HIGH</option>
          <option value="MEDIUM">MEDIUM</option>
          <option value="LOW">LOW</option>
        </select>
        <select
          aria-label="Filter ranked queue by verification status"
          value={v1FilterVer}
          onChange={e => setV1FilterVer(e.target.value)}
          className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-white"
        >
          <option value="ALL">All Verification</option>
          <option value="NEEDS_VERIFICATION">Needs Verification</option>
          <option value="VERIFIED">Verified</option>
        </select>
      </div>

      {v1Queue.items.length === 0 ? (
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 text-center text-xs text-slate-400">
          No extracted incidents in the v1 Ranked Queue yet. Use Submit / Bulk Ingest → Gemini AI Extract to rank incoming messages.
        </div>
      ) : (
        <div className="space-y-3">
          {v1Queue.items.map(item => (
            <div key={item.incident_id} className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-2.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono font-bold text-white">{item.incident_id}</span>
                  <span className={`px-2 py-0.5 rounded font-bold text-white ${
                    item.priority === 'CRITICAL' ? 'bg-red-600' :
                    item.priority === 'HIGH' ? 'bg-orange-600' :
                    item.priority === 'MEDIUM' ? 'bg-blue-600' : 'bg-emerald-600'
                  }`}>
                    {item.priority} (Score: {item.score})
                  </span>
                  {item.is_overridden && (
                    <span className="px-2 py-0.5 rounded bg-purple-700 text-white font-semibold">
                      OVERRIDDEN (AI: {item.ai_generated_priority})
                    </span>
                  )}
                  <span className={`px-2 py-0.5 rounded font-semibold ${
                    item.verification_state === 'REJECTED' ? 'bg-red-900/80 text-red-200' :
                    item.verification_status === 'VERIFIED' ? 'bg-emerald-900/80 text-emerald-300' : 'bg-amber-900/80 text-amber-300'
                  }`}>
                    {item.verification_state || (item.verification_status === 'VERIFIED' ? 'VERIFIED' : 'PENDING_VERIFICATION')}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => onGeneratePlan(item.incident_id)}
                    className="px-2.5 py-1 rounded bg-emerald-700 hover:bg-emerald-600 text-white font-semibold"
                  >
                    AI Response Plan
                  </button>
                  {item.verification_state !== 'VERIFIED' && item.verification_state !== 'REJECTED' && (
                    <>
                      <button
                        type="button"
                        onClick={() => onVerifyV1Incident(item.incident_id, 'CONFIRM', 'Verified in Ranked Queue')}
                        className="px-2.5 py-1 rounded bg-blue-700 hover:bg-blue-600 text-white font-semibold"
                      >
                        Confirm
                      </button>
                      <button
                        type="button"
                        onClick={() => onVerifyV1Incident(item.incident_id, 'REQUEST_MORE_INFORMATION', 'More location/injury details requested')}
                        className="px-2.5 py-1 rounded bg-amber-700 hover:bg-amber-600 text-white font-semibold"
                      >
                        Request Info
                      </button>
                    </>
                  )}
                  {item.verification_state === 'REJECTED' && (
                    <button
                      type="button"
                      onClick={() => onVerifyV1Incident(item.incident_id, 'RESTORE', 'Restored by authorized operator')}
                      className="px-2.5 py-1 rounded bg-cyan-700 hover:bg-cyan-600 text-white font-semibold"
                    >
                      Restore
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => { setOverrideTargetId(item.incident_id); setOverrideNewPriority(item.priority); }}
                    className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-semibold"
                  >
                    Override Priority
                  </button>
                </div>
              </div>

              <div className="bg-slate-950 border border-slate-800 rounded p-2.5 text-slate-200">
                <strong>Original Message:</strong> {item.original_message}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-slate-300">
                <div>
                  <strong>Priority Reasons:</strong>
                  <ul className="list-disc list-inside text-slate-400 mt-0.5">
                    {item.reasons.map((r, i) => <li key={i}>{r}</li>)}
                  </ul>
                </div>
                <div className="space-y-1">
                  <div><strong>Recommended Next Action:</strong> <span className="text-blue-300">{item.recommended_next_action}</span></div>
                  <div><strong>Location:</strong> {item.location || 'Missing (null)'}</div>
                  {item.risk_factors.length > 0 && (
                    <div><strong>Risk Factors:</strong> {item.risk_factors.join(', ')}</div>
                  )}
                  {item.missing_information.length > 0 && (
                    <div className="text-amber-300"><strong>Missing Info:</strong> {item.missing_information.join(', ')}</div>
                  )}
                </div>
              </div>

              {overrideTargetId === item.incident_id && (
                <div className="bg-slate-950 border border-purple-500/40 rounded-lg p-3 flex flex-wrap gap-2 items-center">
                  <select
                    aria-label="New override priority level"
                    value={overrideNewPriority}
                    onChange={e => setOverrideNewPriority(e.target.value)}
                    className="bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-xs text-white"
                  >
                    <option value="CRITICAL">CRITICAL</option>
                    <option value="HIGH">HIGH</option>
                    <option value="MEDIUM">MEDIUM</option>
                    <option value="LOW">LOW</option>
                  </select>
                  <input
                    type="text"
                    aria-label="Reason for manual priority override"
                    value={overrideReasonText}
                    onChange={e => setOverrideReasonText(e.target.value)}
                    placeholder="Operator reason for manual override..."
                    className="flex-1 min-w-[200px] bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-xs text-white"
                  />
                  <button
                    type="button"
                    onClick={() => onOverridePriority(item.incident_id)}
                    className="px-3 py-1.5 rounded bg-purple-600 hover:bg-purple-500 text-white font-semibold"
                  >
                    Save Override
                  </button>
                  <button type="button" onClick={() => setOverrideTargetId(null)} className="px-2.5 py-1.5 rounded bg-slate-800 text-slate-300">
                    Cancel
                  </button>
                </div>
              )}

              {item.override_history?.length > 0 && (
                <div className="bg-purple-950/30 border border-purple-500/30 rounded p-2 text-[11px] text-purple-200">
                  <strong>Override Audit:</strong> {item.override_history[0].previous_priority} → {item.override_history[0].new_priority} by {item.override_history[0].operator_name} ({item.override_history[0].reason})
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default RankedQueuePanel;
