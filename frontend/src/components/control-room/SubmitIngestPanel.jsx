import React from 'react';
import { Mic, MicOff, Upload } from 'lucide-react';
import { t } from '../../i18n/translations';

const SubmitIngestPanel = ({
  lang,
  singleMessage,
  setSingleMessage,
  reporterPhone,
  setReporterPhone,
  bulkText,
  setBulkText,
  submitting,
  submitFeedback,
  isRecording,
  voiceLang,
  setVoiceLang,
  onToggleVoice,
  onSingleSubmit,
  onBulkSubmit,
  extractLoading,
  extractResults,
  extractError,
  onGeminiExtract
}) => {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
      <form onSubmit={onSingleSubmit} className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-3">
        <h2 className="text-base font-bold text-white">{t(lang, 'submitReport')}</h2>
        <p className="text-xs text-slate-400">{t(lang, 'voiceNotice')}</p>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Voice Recognition Language"
            value={voiceLang}
            onChange={e => setVoiceLang(e.target.value)}
            className="bg-slate-950 border border-slate-700 rounded px-2.5 py-1.5 text-xs text-white"
          >
            <option value="en-IN">Voice: English (IN)</option>
            <option value="hi-IN">Voice: Hindi (IN)</option>
            <option value="bn-IN">Voice: Bengali (IN)</option>
          </select>
          <button
            type="button"
            onClick={onToggleVoice}
            aria-label={isRecording ? t(lang, 'voiceStop') : t(lang, 'voiceStart')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold ${
              isRecording ? 'bg-red-600 text-white' : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700'
            }`}
          >
            {isRecording ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
            {isRecording ? t(lang, 'voiceStop') : t(lang, 'voiceStart')}
          </button>
        </div>

        <textarea
          rows={4}
          aria-label="Emergency message text"
          value={singleMessage}
          onChange={e => setSingleMessage(e.target.value)}
          placeholder="Enter emergency message in English, Hindi, Bengali, or Romanized Bengali..."
          className="w-full bg-slate-950 border border-slate-700 rounded-lg p-3 text-sm text-white"
        />

        <input
          type="text"
          aria-label="Optional reporter phone number"
          value={reporterPhone}
          onChange={e => setReporterPhone(e.target.value)}
          placeholder="Optional Phone (masked automatically)"
          className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white"
        />

        <div className="flex flex-col sm:flex-row gap-2">
          <button
            type="submit"
            disabled={submitting || !singleMessage.trim()}
            className="flex-1 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-sm font-semibold text-white disabled:opacity-50"
          >
            {submitting ? 'Processing...' : t(lang, 'submitReport')}
          </button>
          <button
            type="button"
            onClick={() => onGeminiExtract({ message: singleMessage, source: isRecording ? 'VOICE' : 'CITIZEN' })}
            disabled={extractLoading || !singleMessage.trim()}
            className="flex-1 py-2.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-sm font-semibold text-white disabled:opacity-50"
          >
            {extractLoading ? 'Extracting...' : 'Gemini AI Extract'}
          </button>
        </div>
      </form>

      <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-3">
        <h2 className="text-base font-bold text-white flex items-center gap-2">
          <Upload className="w-4 h-4 text-blue-400" /> {t(lang, 'submitBulk')}
        </h2>
        <p className="text-xs text-slate-400">Paste one emergency report per line to ingest in bulk.</p>
        <textarea
          rows={6}
          aria-label="Bulk emergency messages"
          value={bulkText}
          onChange={e => setBulkText(e.target.value)}
          placeholder={"Flood in Kukatpally, 4 trapped, need boat\nSalt Lake e bonna, 2 ahoto, ambulance dorkar\nNeed drinking water urgently"}
          className="w-full bg-slate-950 border border-slate-700 rounded-lg p-3 text-sm text-white"
        />
        <div className="flex flex-col sm:flex-row gap-2">
          <button
            type="button"
            onClick={onBulkSubmit}
            disabled={submitting || !bulkText.trim()}
            className="flex-1 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-sm font-semibold text-white disabled:opacity-50"
          >
            {submitting ? 'Processing Batch...' : t(lang, 'submitBulk')}
          </button>
          <button
            type="button"
            onClick={() => {
              const lines = bulkText.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
              if (lines.length > 0) onGeminiExtract({ messages: lines });
            }}
            disabled={extractLoading || !bulkText.trim()}
            className="flex-1 py-2.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-sm font-semibold text-white disabled:opacity-50"
          >
            {extractLoading ? 'Extracting Batch...' : 'Gemini Bulk Extract'}
          </button>
        </div>
      </div>

      {extractError && (
        <div role="alert" className="md:col-span-2 bg-red-950/60 border border-red-500/40 text-red-200 px-4 py-3 rounded-lg text-xs">
          {extractError}
        </div>
      )}

      {extractResults.length > 0 && (
        <div className="md:col-span-2 bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-3">
          <h3 className="text-sm font-bold text-white">Gemini Structured Extraction Results ({extractResults.length})</h3>
          <div className="space-y-3">
            {extractResults.map((item, idx) => (
              <div key={item.message_id || idx} className="bg-slate-950 border border-slate-800 rounded-lg p-3.5 space-y-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono font-bold text-white">{item.message_id}</span>
                    <span className={`px-2 py-0.5 rounded font-semibold ${
                      item.status === 'EXTRACTED' ? 'bg-emerald-700 text-white' :
                      item.status === 'PENDING' ? 'bg-amber-700 text-white' : 'bg-red-700 text-white'
                    }`}>{item.status}</span>
                    {item.needs_human_verification && (
                      <span className="px-2 py-0.5 rounded bg-amber-600 text-white font-bold">Needs Human Verification</span>
                    )}
                    {item.extracted?.detected_language && (
                      <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-200">Lang: {item.extracted.detected_language}</span>
                    )}
                    {typeof item.extracted?.extraction_confidence === 'number' && (
                      <span className="px-2 py-0.5 rounded bg-blue-900 text-blue-200">
                        Confidence: {Math.round(item.extracted.extraction_confidence * 100)}%
                      </span>
                    )}
                  </div>
                  {item.retryable && (
                    <button
                      type="button"
                      onClick={() => onGeminiExtract({ message: item.original_message, message_id: item.message_id })}
                      className="px-2.5 py-1 rounded bg-blue-600 hover:bg-blue-500 text-white font-semibold"
                    >
                      Retry Extraction
                    </button>
                  )}
                </div>
                <div className="text-slate-300 bg-slate-900 p-2 rounded border border-slate-800">
                  <strong>Original Message:</strong> {item.original_message}
                </div>
                {item.error && (
                  <div className="text-red-300 bg-red-950/40 border border-red-500/30 p-2 rounded">{item.error}</div>
                )}
                {item.extracted && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-slate-300 pt-1">
                    <div>Incident: <strong>{item.extracted.incident_type || 'Unknown'}</strong></div>
                    <div>Location: <strong>{item.extracted.location || 'null (Missing)'}</strong></div>
                    <div>Affected: <strong>{item.extracted.people_affected ?? 'null (Unknown)'}</strong></div>
                    <div>Trapped / Injured: <strong>{item.extracted.people_trapped ?? 'null'} / {item.extracted.injured_count ?? 'null'}</strong></div>
                    {item.extracted.missing_information?.length > 0 && (
                      <div className="col-span-2 sm:col-span-4 text-amber-300">
                        <strong>Missing Info:</strong> {item.extracted.missing_information.join(', ')}
                      </div>
                    )}
                    <div className="col-span-2 sm:col-span-4 text-slate-300">
                      <strong>Explanation:</strong> {item.extracted.explanation}
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {submitFeedback && (
        <div role="status" className={`md:col-span-2 px-4 py-3 rounded-lg text-xs font-medium ${
          submitFeedback.type === 'success' ? 'bg-emerald-950/60 border border-emerald-500/40 text-emerald-200' : 'bg-red-950/60 border border-red-500/40 text-red-200'
        }`}>
          {submitFeedback.text}
        </div>
      )}
    </div>
  );
};

export default SubmitIngestPanel;
