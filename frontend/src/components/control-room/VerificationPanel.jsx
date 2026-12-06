import React from 'react';
import { CheckCircle2, Edit3, XCircle } from 'lucide-react';
import { t } from '../../i18n/translations';

const VerificationPanel = ({
  lang,
  verificationQueue,
  verificationHistory,
  editingReport,
  setEditingReport,
  editForm,
  setEditForm,
  rejectingId,
  setRejectingId,
  rejectReason,
  setRejectReason,
  onVerifyAction
}) => {
  return (
    <div className="space-y-4">
      <h2 className="text-lg font-bold text-white">Reports Awaiting Human Verification</h2>
      {verificationQueue.length === 0 ? (
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 text-center text-slate-400 text-sm">
          All incoming reports have been verified.
        </div>
      ) : (
        <div className="space-y-3">
          {verificationQueue.map(rep => (
            <div key={rep.message_id} className="bg-slate-900 border border-amber-500/40 rounded-xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-bold text-white">{rep.message_id}</span>
                  <span className="text-xs px-2 py-0.5 rounded bg-slate-800 text-slate-300">{rep.extracted_data.language}</span>
                  {rep.extracted_data.suspicious && (
                    <span className="text-xs px-2 py-0.5 rounded bg-red-600 text-white font-bold">SUSPICIOUS</span>
                  )}
                  {rep.is_simulated && (
                    <span className="text-xs px-2 py-0.5 rounded bg-purple-700 text-white font-bold">{t(lang, 'simulatedBadge')}</span>
                  )}
                </div>
                <span className="text-xs text-slate-400">{new Date(rep.submitted_at).toLocaleString()}</span>
              </div>

              <p className="text-sm text-slate-100 bg-slate-950 p-3 rounded-lg border border-slate-800">{rep.masked_message}</p>

              {rep.verification_reasons?.length > 0 && (
                <div className="text-xs text-amber-300 bg-amber-950/40 border border-amber-500/30 rounded-lg p-2.5">
                  <strong>Flagged Reasons:</strong> {rep.verification_reasons.join(' • ')}
                </div>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs text-slate-300">
                <div>Location: <strong>{rep.extracted_data.location || t(lang, 'locationUnknown')}</strong></div>
                <div>Affected: <strong>{rep.extracted_data.people_affected ?? t(lang, 'unknown')}</strong></div>
                <div>Injuries: <strong>{rep.extracted_data.injuries ?? t(lang, 'unknown')}</strong></div>
                <div>Urgency: <strong>{rep.extracted_data.urgency}</strong></div>
              </div>

              {editingReport === rep.message_id ? (
                <div className="bg-slate-950 border border-slate-700 rounded-lg p-3 space-y-2">
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                    <input
                      aria-label="Corrected location"
                      placeholder="Location"
                      value={editForm.location}
                      onChange={e => setEditForm({ ...editForm, location: e.target.value })}
                      className="bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-xs text-white"
                    />
                    <input
                      type="number"
                      aria-label="Corrected people affected"
                      placeholder="People affected"
                      value={editForm.people_affected}
                      onChange={e => setEditForm({ ...editForm, people_affected: e.target.value })}
                      className="bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-xs text-white"
                    />
                    <input
                      type="number"
                      aria-label="Corrected injuries"
                      placeholder="Injuries"
                      value={editForm.injuries}
                      onChange={e => setEditForm({ ...editForm, injuries: e.target.value })}
                      className="bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-xs text-white"
                    />
                    <select
                      aria-label="Corrected urgency"
                      value={editForm.urgency}
                      onChange={e => setEditForm({ ...editForm, urgency: e.target.value })}
                      className="bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-xs text-white"
                    >
                      <option value="Critical">Critical</option>
                      <option value="High">High</option>
                      <option value="Medium">Medium</option>
                      <option value="Low">Low</option>
                    </select>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => onVerifyAction(rep.message_id, 'EDIT', {
                        reason: 'Operator corrected extracted fields',
                        updatedFields: {
                          location: editForm.location || null,
                          people_affected: editForm.people_affected !== '' ? Number(editForm.people_affected) : null,
                          injuries: editForm.injuries !== '' ? Number(editForm.injuries) : null,
                          urgency: editForm.urgency
                        }
                      })}
                      className="px-3 py-1.5 rounded bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white"
                    >
                      Save &amp; Verify
                    </button>
                    <button type="button" onClick={() => setEditingReport(null)} className="px-3 py-1.5 rounded bg-slate-800 text-xs text-slate-300">
                      Cancel
                    </button>
                  </div>
                </div>
              ) : rejectingId === rep.message_id ? (
                <div className="bg-slate-950 border border-red-500/40 rounded-lg p-3 flex flex-wrap gap-2">
                  <input
                    aria-label="Reason for rejection"
                    placeholder="Reason for rejection (e.g. spam, hoax, duplicate)"
                    value={rejectReason}
                    onChange={e => setRejectReason(e.target.value)}
                    className="flex-1 bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-xs text-white"
                  />
                  <button
                    type="button"
                    onClick={() => onVerifyAction(rep.message_id, 'REJECT', { reason: rejectReason || 'Invalid/hoax report' })}
                    className="px-3 py-1.5 rounded bg-red-600 hover:bg-red-500 text-xs font-semibold text-white"
                  >
                    Confirm Reject
                  </button>
                  <button type="button" onClick={() => setRejectingId(null)} className="px-3 py-1.5 rounded bg-slate-800 text-xs text-slate-300">
                    Cancel
                  </button>
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => onVerifyAction(rep.message_id, 'CONFIRM', { reason: 'Operator confirmed report' })}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" /> {t(lang, 'confirmBtn')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingReport(rep.message_id);
                      setEditForm({
                        location: rep.extracted_data.location || '',
                        people_affected: rep.extracted_data.people_affected ?? '',
                        injuries: rep.extracted_data.injuries ?? '',
                        urgency: rep.extracted_data.urgency === 'Unknown' ? 'Medium' : rep.extracted_data.urgency,
                        reason: ''
                      });
                    }}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white"
                  >
                    <Edit3 className="w-3.5 h-3.5" /> {t(lang, 'editBtn')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setRejectingId(rep.message_id)}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-xs font-semibold text-white"
                  >
                    <XCircle className="w-3.5 h-3.5" /> {t(lang, 'rejectBtn')}
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {verificationHistory.length > 0 && (
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-2">
          <h3 className="text-sm font-bold text-slate-200">Verification Audit Trail</h3>
          <div className="space-y-1.5 max-h-56 overflow-y-auto text-xs">
            {verificationHistory.map(v => (
              <div key={v.verification_id} className="flex justify-between items-center bg-slate-950 px-3 py-2 rounded border border-slate-800">
                <span>
                  <strong>{v.action}</strong> on <span className="font-mono">{v.message_id}</span> ({v.new_status}) — {v.reason}
                </span>
                <span className="text-slate-500">{new Date(v.timestamp).toLocaleTimeString()}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export default VerificationPanel;
