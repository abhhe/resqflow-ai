import React from 'react';
import { t } from '../../i18n/translations';

const TrustEvaluationPanel = ({ lang, evalData, evalLoading, onRunEvaluation }) => {
  return (
    <div className="space-y-4">
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-white">Trust &amp; AI Evaluation Panel</h2>
          <p className="text-xs text-slate-400">
            Computes real metrics on a labelled multilingual disaster dataset (no invented percentages).
          </p>
        </div>
        <button
          type="button"
          onClick={onRunEvaluation}
          disabled={evalLoading}
          className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white disabled:opacity-50"
        >
          {evalLoading ? 'Evaluating...' : t(lang, 'runEvaluation')}
        </button>
      </div>

      {!evalData && !evalLoading && (
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 text-center text-xs text-slate-400">
          Click &ldquo;{t(lang, 'runEvaluation')}&rdquo; to evaluate extraction, language detection, location accuracy, duplicate precision/recall, and hallucination rate.
        </div>
      )}

      {evalData && (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            {Object.entries(evalData.metrics).map(([key, val]) => (
              <div key={key} className="bg-slate-900 border border-slate-800 rounded-xl p-3">
                <div className="text-[11px] text-slate-400 uppercase">{key.replace(/_/g, ' ')}</div>
                <div className="text-xl font-bold text-white mt-1">{val}%</div>
              </div>
            ))}
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-2">
            <h3 className="text-sm font-bold text-white">
              Incorrect / Mismatched Predictions ({evalData.incorrect_predictions.length} of {evalData.dataset_size})
            </h3>
            {evalData.incorrect_predictions.length === 0 ? (
              <div className="text-xs text-emerald-400">All labelled cases matched expected outputs!</div>
            ) : (
              <div className="space-y-2">
                {evalData.incorrect_predictions.map(item => (
                  <div key={item.id} className="bg-slate-950 border border-slate-800 rounded-lg p-3 text-xs space-y-1">
                    <div className="font-bold text-amber-300">{item.id} — Mismatch: {item.mismatches.join(', ')}</div>
                    <div className="text-slate-300">{item.message}</div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-slate-400 pt-1">
                      <div>Expected: {JSON.stringify(item.expected)}</div>
                      <div>Predicted: {JSON.stringify(item.predicted)}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};

export default TrustEvaluationPanel;
