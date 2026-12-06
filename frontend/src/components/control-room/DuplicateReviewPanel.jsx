import React from 'react';

const DuplicateReviewPanel = ({
  duplicatesState,
  confirmMergeId,
  setConfirmMergeId,
  dupActionReason,
  setDupActionReason,
  onDetectDuplicates,
  onDuplicateAction
}) => {
  return (
    <div className="space-y-4">
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-white">Duplicate Incident Review ({duplicatesState.pending_count} Pending)</h2>
          <p className="text-xs text-slate-400">
            Incidents are never auto-merged. Missing or conflicting location evidence blocks merging.
          </p>
        </div>
        <button
          type="button"
          onClick={onDetectDuplicates}
          className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white"
        >
          Scan Queue for Duplicates
        </button>
      </div>

      {duplicatesState.data.length === 0 ? (
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 text-center text-xs text-slate-400">
          No duplicate candidates found. Click &ldquo;Scan Queue for Duplicates&rdquo; after ingesting messages.
        </div>
      ) : (
        <div className="space-y-4">
          {duplicatesState.data.map(cand => (
            <div key={cand.candidate_id} className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono font-bold text-white">{cand.candidate_id}</span>
                  <span className={`px-2 py-0.5 rounded font-bold text-white ${
                    cand.classification === 'STRONG_DUPLICATE_CANDIDATE' ? 'bg-cyan-600' :
                    cand.classification === 'LOCATION_EVIDENCE_INSUFFICIENT' ? 'bg-amber-600' :
                    'bg-slate-700'
                  }`}>{cand.classification}</span>
                  <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-200">
                    Similarity Index: {Math.round(cand.similarity_score * 100)}%
                  </span>
                  <span className={`px-2 py-0.5 rounded font-semibold ${
                    cand.review_status === 'CONFIRMED_MERGE' ? 'bg-emerald-800 text-emerald-200' :
                    cand.review_status === 'PENDING' ? 'bg-amber-900 text-amber-200' : 'bg-slate-800 text-slate-300'
                  }`}>{cand.review_status}</span>
                </div>
                <span className="text-amber-300 font-semibold">{cand.location_status_label}</span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {[
                  { title: 'Primary Incident', snap: cand.primary_snapshot },
                  { title: 'Candidate Incident', snap: cand.candidate_snapshot }
                ].map((col, idx) => (
                  <div key={idx} className="bg-slate-950 border border-slate-800 rounded-lg p-3 space-y-1.5">
                    <div className="flex justify-between font-bold text-white">
                      <span>{col.title}: {col.snap.incident_id}</span>
                      <span>{col.snap.priority} • {col.snap.verification_status}</span>
                    </div>
                    <p className="text-slate-200 bg-slate-900 p-2 rounded border border-slate-800">{col.snap.original_message}</p>
                    <div className="text-slate-400">
                      Location: <strong className="text-slate-200">{col.snap.location || 'Missing (null)'}</strong> •
                      Affected: <strong>{col.snap.people_affected ?? 'null'}</strong> •
                      Injured: <strong>{col.snap.injured_count ?? 'null'}</strong>
                    </div>
                    <div className="text-slate-500">Reported: {new Date(col.snap.reported_at).toLocaleString()}</div>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {cand.matching_evidence?.length > 0 && (
                  <div className="bg-emerald-950/30 border border-emerald-500/30 rounded p-2 text-emerald-200">
                    <strong>Matching Evidence:</strong> {cand.matching_evidence.join(' • ')}
                  </div>
                )}
                {cand.conflicting_evidence?.length > 0 && (
                  <div className="bg-red-950/30 border border-red-500/30 rounded p-2 text-red-200">
                    <strong>Conflicting Evidence:</strong> {cand.conflicting_evidence.join(' • ')}
                  </div>
                )}
              </div>

              {cand.review_status === 'PENDING' && (
                confirmMergeId === cand.candidate_id ? (
                  <div className="bg-amber-950/40 border border-amber-500/50 rounded-lg p-3 space-y-2">
                    <div className="text-amber-200 font-semibold">
                      Warning: Merging attaches {cand.candidate_incident_id} to {cand.primary_incident_id} and locks duplicate resource allocation on {cand.candidate_incident_id}. Original messages are preserved.
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <input
                        type="text"
                        aria-label="Reason for confirming duplicate merge"
                        value={dupActionReason}
                        onChange={e => setDupActionReason(e.target.value)}
                        placeholder="Reason for confirming merge..."
                        className="flex-1 min-w-[200px] bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-white"
                      />
                      <button
                        type="button"
                        onClick={() => onDuplicateAction(cand.candidate_id, 'confirm')}
                        className="px-3 py-1.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-semibold"
                      >
                        Confirm Merge Now
                      </button>
                      <button type="button" onClick={() => setConfirmMergeId(null)} className="px-2.5 py-1.5 rounded bg-slate-800 text-slate-300">
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={!cand.location_reliable || cand.location_conflict}
                      onClick={() => setConfirmMergeId(cand.candidate_id)}
                      className="px-3 py-1.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-semibold disabled:opacity-40"
                    >
                      Confirm Merge
                    </button>
                    <button
                      type="button"
                      onClick={() => onDuplicateAction(cand.candidate_id, 'reject')}
                      className="px-3 py-1.5 rounded bg-red-600 hover:bg-red-500 text-white font-semibold"
                    >
                      Reject Duplicate
                    </button>
                    <button
                      type="button"
                      onClick={() => onDuplicateAction(cand.candidate_id, 'keep-both')}
                      className="px-3 py-1.5 rounded bg-blue-600 hover:bg-blue-500 text-white font-semibold"
                    >
                      Keep Both
                    </button>
                    <button
                      type="button"
                      onClick={() => onDuplicateAction(cand.candidate_id, 'request-info')}
                      className="px-3 py-1.5 rounded bg-amber-600 hover:bg-amber-500 text-white font-semibold"
                    >
                      Request More Info
                    </button>
                  </div>
                )
              )}
            </div>
          ))}
        </div>
      )}

      {duplicatesState.audit_log?.length > 0 && (
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-2">
          <h3 className="text-sm font-bold text-white">Merge Audit Trail</h3>
          {duplicatesState.audit_log.map(a => (
            <div key={a.merge_audit_id} className="bg-slate-950 border border-slate-800 rounded px-3 py-2 text-xs flex justify-between">
              <span>Merged <strong>{a.secondary_incident_id}</strong> → <strong>{a.primary_incident_id}</strong> by {a.operator_name} ({a.reason})</span>
              <span className="text-slate-500">{new Date(a.timestamp).toLocaleTimeString()}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default DuplicateReviewPanel;
