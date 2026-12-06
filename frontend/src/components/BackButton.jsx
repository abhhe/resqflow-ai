import { ArrowLeft } from 'lucide-react';
import { useNavigate, useLocation } from 'react-router-dom';

/**
 * Pure helper to determine Back navigation target safely.
 * - If locationState?.from is set, navigates to that route.
 * - If historyIdx > 0 (user navigated within app), goes back (-1).
 * - Otherwise (direct URL open with no history), falls back to fallbackTo.
 */
export function resolveBackAction(historyIdx, locationState, fallbackTo = '/dashboard') {
  if (locationState && typeof locationState.from === 'string' && locationState.from.startsWith('/')) {
    return { type: 'PATH', target: locationState.from, state: locationState.preservedState || undefined };
  }
  if (typeof historyIdx === 'number' && historyIdx > 0) {
    return { type: 'HISTORY_BACK', target: -1 };
  }
  return { type: 'FALLBACK', target: fallbackTo };
}

const BackButton = ({ fallbackTo = '/dashboard', label = 'Back', className = '' }) => {
  const navigate = useNavigate();
  const location = useLocation();

  const handleBack = () => {
    const historyIdx = window.history?.state?.idx ?? 0;
    const action = resolveBackAction(historyIdx, location.state, fallbackTo);
    if (action.type === 'HISTORY_BACK') {
      navigate(-1);
    } else {
      navigate(action.target, { state: action.state });
    }
  };

  return (
    <button
      type="button"
      onClick={handleBack}
      aria-label={`${label} to previous page`}
      className={`inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-200 transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500 ${className}`}
    >
      <ArrowLeft className="w-4 h-4 shrink-0" />
      <span>{label}</span>
    </button>
  );
};

export default BackButton;
