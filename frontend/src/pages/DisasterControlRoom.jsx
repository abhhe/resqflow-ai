import { useState, useEffect, useRef, useCallback } from 'react';
import {
  AlertTriangle, ShieldAlert, Play, Pause, RotateCcw, Search,
  Send, MapPin, Users, Activity, Truck, ShieldCheck, BarChart3,
  Globe, RefreshCw, Info
} from 'lucide-react';
import { MapContainer, TileLayer, Marker, Popup, useMap } from 'react-leaflet';
import L from 'leaflet';
import { apiService } from '../services/apiService';
import { socketService } from '../services/socket';
import useAuthStore from '../stores/authStore';
import { t } from '../i18n/translations';
import BackButton from '../components/BackButton';
import TrustEvaluationPanel from '../components/control-room/TrustEvaluationPanel';
import SubmitIngestPanel from '../components/control-room/SubmitIngestPanel';
import RankedQueuePanel from '../components/control-room/RankedQueuePanel';
import DuplicateReviewPanel from '../components/control-room/DuplicateReviewPanel';
import VerificationPanel from '../components/control-room/VerificationPanel';
import ResourcePlanningPanel from '../components/control-room/ResourcePlanningPanel';

const PRIORITY_STYLES = {
  Critical: { border: 'border-red-500/70', bg: 'bg-red-950/30', badge: 'bg-red-600 text-white', dot: 'bg-red-500', header: 'text-red-400' },
  High: { border: 'border-orange-500/70', bg: 'bg-orange-950/25', badge: 'bg-orange-600 text-white', dot: 'bg-orange-500', header: 'text-orange-400' },
  Medium: { border: 'border-blue-500/70', bg: 'bg-blue-950/25', badge: 'bg-blue-600 text-white', dot: 'bg-blue-500', header: 'text-blue-400' },
  Low: { border: 'border-emerald-500/70', bg: 'bg-emerald-950/25', badge: 'bg-emerald-600 text-white', dot: 'bg-emerald-500', header: 'text-emerald-400' }
};

const createColoredIcon = (color) => new L.Icon({
  iconUrl: `https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-2x-${color}.png`,
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/0.7.7/images/marker-shadow.png',
  iconSize: [25, 41],
  iconAnchor: [12, 41],
  popupAnchor: [1, -34]
});

const MAP_ICONS = {
  Critical: createColoredIcon('red'),
  High: createColoredIcon('orange'),
  Medium: createColoredIcon('blue'),
  Low: createColoredIcon('green'),
  Resource: createColoredIcon('violet')
};

const MapAutoResize = () => {
  const map = useMap();
  useEffect(() => {
    const timer = setTimeout(() => map.invalidateSize(), 150);
    return () => clearTimeout(timer);
  }, [map]);
  return null;
};

const RESOURCE_COORDS = {
  Kukatpally: [17.4947, 78.4111],
  Ameerpet: [17.4375, 78.4482],
  Erragadda: [17.4552, 78.4357],
  Miyapur: [17.4969, 78.3578],
  JNTU: [17.4975, 78.3914],
  KPHB: [17.4932, 78.3995],
  'Salt Lake': [22.5867, 88.4173]
};

const DisasterControlRoom = () => {
  const token = useAuthStore(s => s.token);
  const [lang, setLang] = useState('en');
  const [activeTab, setActiveTab] = useState('queue');
  const [state, setState] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [socketConnected, setSocketConnected] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [filterPriority, setFilterPriority] = useState('ALL');
  const [filterLanguage, setFilterLanguage] = useState('ALL');
  const [filterVerification, setFilterVerification] = useState('ALL');
  const [filterDisaster, setFilterDisaster] = useState('ALL');
  const [mapPriorityFilter, setMapPriorityFilter] = useState('ALL');
  const [mapDisasterFilter, setMapDisasterFilter] = useState('ALL');

  const [editingReport, setEditingReport] = useState(null);
  const [editForm, setEditForm] = useState({ location: '', people_affected: '', injuries: '', urgency: 'Medium', reason: '' });
  const [rejectingId, setRejectingId] = useState(null);
  const [rejectReason, setRejectReason] = useState('');

  const [singleMessage, setSingleMessage] = useState('');
  const [reporterPhone, setReporterPhone] = useState('');
  const [bulkText, setBulkText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitFeedback, setSubmitFeedback] = useState(null);
  const [isRecording, setIsRecording] = useState(false);
  const [voiceLang, setVoiceLang] = useState('en-IN');
  const recognitionRef = useRef(null);

  const [simSpeed, setSimSpeed] = useState(1);
  const [evalData, setEvalData] = useState(null);
  const [evalLoading, setEvalLoading] = useState(false);

  const [extractLoading, setExtractLoading] = useState(false);
  const [extractResults, setExtractResults] = useState([]);
  const [extractError, setExtractError] = useState(null);

  const [v1Queue, setV1Queue] = useState({ counts: { CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0, total: 0 }, items: [] });
  const [v1FilterPri, setV1FilterPri] = useState('ALL');
  const [v1FilterVer, setV1FilterVer] = useState('ALL');
  const [v1Search, setV1Search] = useState('');
  const [overrideTargetId, setOverrideTargetId] = useState(null);
  const [overrideNewPriority, setOverrideNewPriority] = useState('CRITICAL');
  const [overrideReasonText, setOverrideReasonText] = useState('');

  const [v1Inventory, setV1Inventory] = useState([]);
  const [v1Recs, setV1Recs] = useState([]);
  const [v1ResAudit, setV1ResAudit] = useState([]);
  const [expandedRuleId, setExpandedRuleId] = useState(null);

  const [duplicatesState, setDuplicatesState] = useState({ pending_count: 0, data: [], audit_log: [] });
  const [confirmMergeId, setConfirmMergeId] = useState(null);
  const [dupActionReason, setDupActionReason] = useState('');

  const fetchState = useCallback(async () => {
    try {
      const res = await apiService.getDisasterState();
      if (res?.success) {
        setState(res.data);
        setError(null);
      }
    } catch (err) {
      setError(err.message || 'Unable to reach backend control room API.');
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchV1Queue = useCallback(async () => {
    try {
      const res = await apiService.getPriorityQueueV1({
        priority: v1FilterPri,
        verification_status: v1FilterVer,
        search: v1Search
      });
      if (res?.success && res.data) setV1Queue(res.data);
    } catch (err) {
      console.warn('Priority queue fetch notice:', err.message);
    }
  }, [v1FilterPri, v1FilterVer, v1Search]);

  const fetchV1Resources = useCallback(async () => {
    try {
      const [invRes, recRes] = await Promise.all([
        apiService.getResourcesV1(),
        apiService.getResourceRecommendationsV1()
      ]);
      if (invRes?.success) setV1Inventory(invRes.data || []);
      if (recRes?.success) {
        setV1Recs(recRes.data || []);
        setV1ResAudit(recRes.audit_log || []);
      }
    } catch (err) {
      console.warn('Resource fetch notice:', err.message);
    }
  }, []);

  const fetchDuplicates = useCallback(async () => {
    try {
      const res = await apiService.getDuplicatesV1('ALL');
      if (res?.success) {
        setDuplicatesState({
          pending_count: res.pending_count || 0,
          data: res.data || [],
          audit_log: res.audit_log || []
        });
      }
    } catch (err) {
      console.warn('Duplicates fetch notice:', err.message);
    }
  }, []);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        setEditingReport(null);
        setRejectingId(null);
        setOverrideTargetId(null);
        setConfirmMergeId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchState();
      fetchV1Queue();
      fetchDuplicates();
      fetchV1Resources();
    }, 0);

    const socket = socketService.connect();
    const onConnect = () => setSocketConnected(true);
    const onDisconnect = () => setSocketConnected(false);
    const onUpdate = (newState) => {
      if (newState && newState.kpis) setState(newState);
    };
    const onQueueUpdate = (qData) => {
      if (qData && qData.counts) setV1Queue(qData);
    };
    socket?.on('connect', onConnect);
    socket?.on('disconnect', onDisconnect);
    socket?.on('disaster:update', onUpdate);
    socket?.on('priorityQueue:update', onQueueUpdate);

    const interval = setInterval(() => {
      if (!socket?.connected) {
        fetchState();
        fetchV1Queue();
      }
    }, 10000);

    return () => {
      clearTimeout(timer);
      socket?.off('connect', onConnect);
      socket?.off('disconnect', onDisconnect);
      socket?.off('disaster:update', onUpdate);
      socket?.off('priorityQueue:update', onQueueUpdate);
      clearInterval(interval);
    };
  }, [fetchState, fetchV1Queue, fetchDuplicates, fetchV1Resources]);

  const handleToggleVoice = () => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setSubmitFeedback({ type: 'error', text: 'Browser SpeechRecognition is not supported in this browser.' });
      return;
    }
    if (isRecording && recognitionRef.current) {
      recognitionRef.current.stop();
      setIsRecording(false);
      return;
    }
    const recognition = new SpeechRecognition();
    recognition.lang = voiceLang;
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.onresult = (e) => {
      const transcript = e.results?.[0]?.[0]?.transcript || '';
      setSingleMessage(prev => (prev ? `${prev} ${transcript}` : transcript).trim());
      setIsRecording(false);
    };
    recognition.onerror = () => setIsRecording(false);
    recognition.onend = () => setIsRecording(false);
    recognitionRef.current = recognition;
    setIsRecording(true);
    recognition.start();
  };

  const handleSingleSubmit = async (e) => {
    e.preventDefault();
    if (!singleMessage.trim()) return;
    setSubmitting(true);
    setSubmitFeedback(null);
    try {
      const res = await apiService.submitDisasterReport({
        message: singleMessage,
        reporter_phone: reporterPhone,
        source: isRecording ? 'VOICE' : 'CITIZEN'
      });
      setSingleMessage('');
      setReporterPhone('');
      setSubmitFeedback({
        type: 'success',
        text: `Processed ${res.data.report.message_id} -> Priority: ${res.data.incident.priorityCategory} | Verification: ${res.data.report.verification_status}`
      });
      await fetchState();
    } catch (err) {
      setSubmitFeedback({ type: 'error', text: err.message });
    } finally {
      setSubmitting(false);
    }
  };

  const handleBulkSubmit = async () => {
    const lines = bulkText.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
    if (lines.length === 0) return;
    setSubmitting(true);
    setSubmitFeedback(null);
    try {
      const res = await apiService.submitBulkDisasterReports(lines, token);
      setBulkText('');
      setSubmitFeedback({ type: 'success', text: `Processed ${res.count} bulk messages through 5-agent pipeline.` });
      await fetchState();
    } catch (err) {
      setSubmitFeedback({ type: 'error', text: err.message });
    } finally {
      setSubmitting(false);
    }
  };

  const handleGeminiExtract = async (payload) => {
    setExtractLoading(true);
    setExtractError(null);
    try {
      const res = await apiService.extractMessagesV1(payload, token);
      const list = Array.isArray(res.data) ? res.data : [res.data];
      setExtractResults(list);
      await fetchV1Queue();
    } catch (err) {
      setExtractError(err.response?.data?.message || err.message || 'Gemini extraction API request failed.');
    } finally {
      setExtractLoading(false);
    }
  };

  const handleVerifyAction = async (messageId, action, payload = {}) => {
    try {
      await apiService.verifyDisasterReport(messageId, { action, ...payload }, token);
      setEditingReport(null);
      setRejectingId(null);
      setRejectReason('');
      await fetchState();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleVerifyV1Incident = async (incidentId, action, reason) => {
    try {
      await apiService.verifyIncidentV1(incidentId, { action, reason }, token);
      await Promise.all([fetchV1Queue(), fetchV1Resources()]);
    } catch (err) {
      setError(err.response?.data?.message || err.message);
    }
  };

  const handleOverrideV1Priority = async (incidentId) => {
    if (!overrideReasonText.trim()) return;
    try {
      await apiService.overridePriorityV1(incidentId, { new_priority: overrideNewPriority, reason: overrideReasonText }, token);
      setOverrideTargetId(null);
      setOverrideReasonText('');
      await fetchV1Queue();
    } catch (err) {
      setError(err.response?.data?.message || err.message);
    }
  };

  const handleGenerateV1Plan = async (incidentId) => {
    try {
      await apiService.generateResourcePlanV1(incidentId, token);
      await fetchV1Resources();
      setActiveTab('resources');
    } catch (err) {
      setError(err.response?.data?.message || err.message);
    }
  };

  const handleV1PlanDecision = async (recId, action) => {
    try {
      if (action === 'APPROVE') await apiService.approveResourcePlanV1(recId, 'Operator approved in Control Room', token);
      else await apiService.rejectResourcePlanV1(recId, 'Operator rejected in Control Room', token);
      await fetchV1Resources();
    } catch (err) {
      setError(err.response?.data?.message || err.message);
    }
  };

  const handleEditV1Qty = async (recId, category, qty) => {
    try {
      await apiService.editResourceQtyV1(recId, category, qty, token);
      await fetchV1Resources();
    } catch (err) {
      setError(err.response?.data?.message || err.message);
    }
  };

  const handleRecommendationDecision = async (recId, action) => {
    try {
      await apiService.decideDisasterRecommendation(recId, { action }, token);
      await fetchState();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleDetectDuplicates = async () => {
    try {
      await apiService.detectDuplicatesV1(token);
      await fetchDuplicates();
    } catch (err) {
      setError(err.response?.data?.message || err.message);
    }
  };

  const handleDuplicateAction = async (candidateId, action) => {
    try {
      await apiService.actOnDuplicateV1(candidateId, action, dupActionReason, token);
      setConfirmMergeId(null);
      setDupActionReason('');
      await Promise.all([fetchDuplicates(), fetchV1Queue()]);
    } catch (err) {
      setError(err.response?.data?.message || err.message);
    }
  };

  const handleRunEvaluation = async () => {
    setEvalLoading(true);
    try {
      const res = await apiService.getDisasterEvaluation();
      if (res?.success) setEvalData(res.data);
    } catch (err) {
      setError(err.message);
    } finally {
      setEvalLoading(false);
    }
  };

  const kpis = state?.kpis || {
    totalIncomingReports: 0, criticalEmergencies: 0, highPriorityIncidents: 0,
    awaitingVerification: 0, verifiedIncidents: 0, duplicateReports: 0,
    availableResponseTeams: 0, totalResponseTeams: 0, resourceUtilizationPct: 0
  };
  const simStatus = state?.simulation?.status || 'IDLE';

  const filterIncident = (inc) => {
    if (filterPriority !== 'ALL' && inc.priorityCategory !== filterPriority) return false;
    if (filterLanguage !== 'ALL' && inc.language !== filterLanguage) return false;
    if (filterVerification !== 'ALL' && inc.verificationStatus !== filterVerification) return false;
    if (filterDisaster !== 'ALL' && inc.disasterType !== filterDisaster) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const hay = `${inc.incidentId} ${inc.locationName || ''} ${inc.language} ${inc.disasterType} ${inc.originalMessage}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  };

  const mapIncidents = (state?.verifiedMapIncidents || []).filter(inc => {
    if (mapPriorityFilter !== 'ALL' && inc.priorityCategory !== mapPriorityFilter) return false;
    if (mapDisasterFilter !== 'ALL' && inc.disasterType !== mapDisasterFilter) return false;
    return true;
  });

  const tabs = [
    { id: 'queue', label: t(lang, 'tabQueue'), icon: AlertTriangle },
    { id: 'v1queue', label: `Ranked Queue (${v1Queue.counts?.total || 0})`, icon: ShieldAlert },
    { id: 'duplicates', label: `Duplicates (${duplicatesState.pending_count || 0})`, icon: Users },
    { id: 'verification', label: `${t(lang, 'tabVerification')} (${kpis.awaitingVerification})`, icon: ShieldCheck },
    { id: 'resources', label: t(lang, 'tabResources'), icon: Truck },
    { id: 'map', label: t(lang, 'tabMap'), icon: MapPin },
    { id: 'trust', label: t(lang, 'tabTrust'), icon: BarChart3 },
    { id: 'submit', label: t(lang, 'tabSubmit'), icon: Send }
  ];

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-4 md:p-6 space-y-5">
      <div className="bg-amber-950/40 border border-amber-500/40 rounded-lg px-4 py-2.5 flex items-center gap-3 text-xs text-amber-200">
        <Info className="w-4 h-4 text-amber-400 shrink-0" />
        <span>{t(lang, 'disclaimer')}</span>
      </div>

      {(simStatus === 'RUNNING' || simStatus === 'PAUSED') && (
        <div className="bg-purple-950/60 border border-purple-500/60 rounded-lg px-4 py-2 flex items-center justify-between text-xs text-purple-200 font-semibold">
          <span>SIMULATION MODE ACTIVE — Synthetic replay data is strictly isolated from real operational records.</span>
          <span>Step {state?.simulation?.current_step || 0}/{state?.simulation?.total_steps || 0} ({simSpeed}x)</span>
        </div>
      )}

      <header className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4 bg-slate-900/90 border border-slate-800 rounded-xl p-4">
        <div className="min-w-0 flex items-start gap-3">
          <BackButton fallbackTo="/dashboard" className="mt-0.5 shrink-0" />
          <div className="min-w-0">
            <h1 className="text-lg md:text-xl font-bold tracking-tight text-white flex items-center gap-2">
              <ShieldAlert className="w-5 h-5 text-red-500 shrink-0" />
              <span>{t(lang, 'appTitle')}</span>
            </h1>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1 text-xs text-slate-400">
              <span className="flex items-center gap-1.5">
                <span className={`w-2 h-2 rounded-full ${state?.systemHealth?.geminiConfigured ? 'bg-emerald-400' : 'bg-amber-400'}`} />
                AI Engine: {state?.systemHealth?.geminiConfigured ? 'Gemini Connected' : 'Deterministic Multilingual Fallback'}
              </span>
              <span>• 5 Agents Online</span>
              <span>• {socketConnected ? 'Live WebSocket' : 'Auto-Sync'}</span>
              <span>• Simulation: <strong>{simStatus}</strong> ({state?.simulation?.current_step || 0}/{state?.simulation?.total_steps || 0})</span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="flex items-center gap-1 bg-slate-800 rounded-lg p-1 border border-slate-700" role="group" aria-label="Interface Language">
            <Globe className="w-3.5 h-3.5 text-slate-400 ml-1.5" />
            {['en', 'hi', 'bn'].map(code => (
              <button
                key={code}
                type="button"
                onClick={() => setLang(code)}
                className={`px-2.5 py-1 rounded text-xs font-semibold transition ${
                  lang === code ? 'bg-blue-600 text-white' : 'text-slate-300 hover:bg-slate-700'
                }`}
              >
                {code === 'en' ? 'EN' : code === 'hi' ? 'हिन्दी' : 'বাংলা'}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5 bg-slate-800/80 border border-slate-700 rounded-lg px-2.5 py-1">
            <span className="text-xs font-semibold text-purple-300 mr-1">{t(lang, 'simulateNight')}:</span>
            <select
              aria-label="Simulation Replay Speed"
              value={simSpeed}
              onChange={e => setSimSpeed(Number(e.target.value))}
              className="bg-slate-900 border border-slate-700 rounded px-1.5 py-0.5 text-[11px] text-slate-200"
            >
              <option value={0.5}>0.5x</option>
              <option value={1}>1x</option>
              <option value={2}>2x</option>
            </select>
            {simStatus !== 'RUNNING' ? (
              <button
                type="button"
                onClick={() => apiService.startDisasterSimulation(token, simSpeed).then(fetchState)}
                className="flex items-center gap-1 px-2.5 py-1 rounded bg-purple-600 hover:bg-purple-500 text-xs font-semibold text-white"
              >
                <Play className="w-3 h-3" /> {simStatus === 'PAUSED' ? t(lang, 'resumeSim') : t(lang, 'startSim')}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => apiService.pauseDisasterSimulation(token).then(fetchState)}
                className="flex items-center gap-1 px-2.5 py-1 rounded bg-amber-600 hover:bg-amber-500 text-xs font-semibold text-white"
              >
                <Pause className="w-3 h-3" /> {t(lang, 'pauseSim')}
              </button>
            )}
            <button
              type="button"
              onClick={() => apiService.resetDisasterSimulation(token).then(fetchState)}
              className="flex items-center gap-1 px-2 py-1 rounded bg-slate-700 hover:bg-slate-600 text-xs font-semibold text-slate-200"
            >
              <RotateCcw className="w-3 h-3" /> {t(lang, 'resetSim')}
            </button>
          </div>

          <button
            type="button"
            onClick={fetchState}
            aria-label="Refresh Dashboard"
            className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </header>

      {error && (
        <div role="alert" className="bg-red-950/60 border border-red-500/50 text-red-200 px-4 py-3 rounded-lg text-sm">
          {error}
        </div>
      )}

      <div aria-live="polite" className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { label: t(lang, 'totalReports'), val: kpis.totalIncomingReports, color: 'text-white' },
          { label: t(lang, 'criticalEmergencies'), val: kpis.criticalEmergencies, color: 'text-red-400' },
          { label: t(lang, 'highPriority'), val: kpis.highPriorityIncidents, color: 'text-orange-400' },
          { label: t(lang, 'awaitingVerification'), val: kpis.awaitingVerification, color: 'text-amber-400' },
          { label: t(lang, 'verifiedIncidents'), val: kpis.verifiedIncidents, color: 'text-emerald-400' },
          { label: t(lang, 'duplicateReports'), val: kpis.duplicateReports, color: 'text-cyan-400' },
          { label: t(lang, 'availableTeams'), val: `${kpis.availableResponseTeams}/${kpis.totalResponseTeams}`, color: 'text-blue-400' },
          { label: t(lang, 'resourceUtilization'), val: `${kpis.resourceUtilizationPct}%`, color: 'text-purple-400' }
        ].map((kpi, idx) => (
          <div key={idx} className="bg-slate-900 border border-slate-800 rounded-xl p-3.5">
            <div className="text-xs font-medium text-slate-400">{kpi.label}</div>
            <div className={`text-2xl font-bold mt-1 ${kpi.color}`}>{kpi.val}</div>
          </div>
        ))}
      </div>

      <nav role="tablist" aria-label="Control Room Views" className="flex flex-wrap gap-2 border-b border-slate-800 pb-2">
        {tabs.map(tab => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition ${
              activeTab === tab.id
                ? 'bg-blue-600 text-white'
                : 'bg-slate-900 text-slate-300 hover:bg-slate-800 border border-slate-800'
            }`}
          >
            <tab.icon className="w-4 h-4" />
            {tab.label}
          </button>
        ))}
      </nav>

      <div className="grid grid-cols-1 xl:grid-cols-4 gap-5">
        <div className="xl:col-span-3 space-y-5">
          {activeTab === 'queue' && (
            <div className="space-y-4">
              <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
                <div className="px-4 py-2.5 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-white uppercase tracking-wider">
                    <MapPin className="w-4 h-4 text-blue-400" />
                    Live Operational Map ({mapIncidents.length} Verified Incident(s) • {(state?.resources || []).length} Resource Bases)
                  </div>
                  <span className="text-[11px] text-slate-400">
                    Only verified locations are plotted; unverified or missing locations are withheld.
                  </span>
                </div>
                <div className="h-[280px] w-full relative z-0">
                  <MapContainer center={[17.465, 78.41]} zoom={11} style={{ height: '100%', width: '100%' }}>
                    <MapAutoResize />
                    <TileLayer
                      url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}"
                      attribution='Tiles &copy; Esri'
                    />
                    {mapIncidents.map(inc => (
                      <Marker key={inc.incidentId} position={[inc.coordinates.lat, inc.coordinates.lng]} icon={MAP_ICONS[inc.priorityCategory] || MAP_ICONS.Medium}>
                        <Popup>
                          <div className="text-xs space-y-1 text-slate-900">
                            <div className="font-bold">{inc.incidentId} — {inc.priorityCategory}</div>
                            <div><strong>Location:</strong> {inc.locationName}</div>
                            <div><strong>Disaster:</strong> {inc.disasterType}</div>
                            <div>{inc.originalMessage}</div>
                          </div>
                        </Popup>
                      </Marker>
                    ))}
                    {(state?.resources || []).map(res => {
                      const coord = RESOURCE_COORDS[res.location];
                      if (!coord) return null;
                      return (
                        <Marker key={res.id} position={coord} icon={MAP_ICONS.Resource}>
                          <Popup>
                            <div className="text-xs text-slate-900">
                              <strong>{res.name}</strong><br />
                              Type: {res.type}<br />
                              Available: {res.availableUnits}/{res.totalUnits}
                            </div>
                          </Popup>
                        </Marker>
                      );
                    })}
                  </MapContainer>
                </div>
              </div>

              <div className="bg-slate-900 border border-slate-800 rounded-xl p-3 flex flex-wrap gap-2 items-center">
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    aria-label="Search priority queue"
                    value={searchQuery}
                    onChange={e => setSearchQuery(e.target.value)}
                    placeholder={t(lang, 'searchPlaceholder')}
                    className="w-full pl-9 pr-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-sm text-white"
                  />
                </div>
                <select aria-label="Filter by priority" value={filterPriority} onChange={e => setFilterPriority(e.target.value)} className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-slate-200">
                  <option value="ALL">All Priorities</option>
                  <option value="Critical">Critical</option>
                  <option value="High">High</option>
                  <option value="Medium">Medium</option>
                  <option value="Low">Low</option>
                </select>
                <select aria-label="Filter by language" value={filterLanguage} onChange={e => setFilterLanguage(e.target.value)} className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-slate-200">
                  <option value="ALL">All Languages</option>
                  <option value="English">English</option>
                  <option value="Hindi">Hindi</option>
                  <option value="Bengali">Bengali</option>
                  <option value="Mixed">Mixed</option>
                </select>
                <select aria-label="Filter by verification status" value={filterVerification} onChange={e => setFilterVerification(e.target.value)} className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-slate-200">
                  <option value="ALL">All Verification</option>
                  <option value="PENDING_VERIFICATION">Pending Verification</option>
                  <option value="VERIFIED">Verified</option>
                  <option value="EDITED">Edited</option>
                  <option value="REJECTED">Rejected</option>
                </select>
                <select aria-label="Filter by disaster type" value={filterDisaster} onChange={e => setFilterDisaster(e.target.value)} className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-slate-200">
                  <option value="ALL">All Disasters</option>
                  <option value="Flood">Flood</option>
                  <option value="Cyclone">Cyclone</option>
                  <option value="Earthquake">Earthquake</option>
                  <option value="Landslide">Landslide</option>
                  <option value="Fire">Fire</option>
                  <option value="Other">Other</option>
                </select>
              </div>

              {loading ? (
                <div className="p-8 text-center text-slate-400">Loading emergency queue...</div>
              ) : (
                ['Critical', 'High', 'Medium', 'Low'].map(level => {
                  const list = (state?.priorityQueue?.[level] || []).filter(filterIncident);
                  const style = PRIORITY_STYLES[level];
                  return (
                    <section key={level} className="space-y-2">
                      <h2 className={`text-sm font-bold uppercase tracking-wider flex items-center gap-2 ${style.header}`}>
                        <span className={`w-2.5 h-2.5 rounded-full ${style.dot}`} />
                        {level} ({list.length})
                      </h2>
                      {list.length === 0 ? (
                        <div className="text-xs text-slate-500 bg-slate-900/50 border border-slate-800/70 rounded-lg p-3">
                          No {level.toLowerCase()} incidents matching filters.
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          {list.map(inc => (
                            <div key={inc.incidentId} className={`rounded-xl border p-4 space-y-2.5 ${style.border} ${style.bg}`}>
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="font-mono text-xs font-bold text-white">{inc.incidentId}</span>
                                  <span className={`text-[11px] font-bold px-2 py-0.5 rounded ${style.badge}`}>{inc.priorityCategory}</span>
                                  {inc.isSimulated && (
                                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-purple-700 text-purple-100">{t(lang, 'simulatedBadge')}</span>
                                  )}
                                  {inc.duplicateCount > 0 && (
                                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-cyan-800 text-cyan-100">+{inc.duplicateCount} Duplicate(s)</span>
                                  )}
                                </div>
                                <span className={`text-[11px] font-semibold px-2 py-0.5 rounded ${
                                  inc.verificationStatus === 'VERIFIED' || inc.verificationStatus === 'EDITED'
                                    ? 'bg-emerald-900/70 text-emerald-300'
                                    : 'bg-amber-900/70 text-amber-300'
                                }`}>
                                  {inc.verificationStatus}
                                </span>
                              </div>
                              <p className="text-sm text-slate-100 bg-slate-950/60 rounded-lg p-2.5 border border-slate-800">{inc.originalMessage}</p>
                              <div className="grid grid-cols-2 gap-2 text-xs text-slate-300">
                                <div><span className="text-slate-400">Language:</span> {inc.language}</div>
                                <div><span className="text-slate-400">Location:</span> {inc.locationName || <span className="text-amber-400">{t(lang, 'locationUnknown')}</span>}</div>
                                <div><span className="text-slate-400">Affected:</span> {inc.peopleAffected ?? t(lang, 'unknown')}</div>
                                <div><span className="text-slate-400">Injuries:</span> {inc.injuries ?? t(lang, 'unknown')}</div>
                                <div><span className="text-slate-400">Confidence:</span> {Math.round((inc.confidence || 0) * 100)}%</div>
                                <div><span className="text-slate-400">Time:</span> {new Date(inc.reportedAt).toLocaleTimeString()}</div>
                              </div>
                              {inc.resourcesNeeded?.length > 0 && (
                                <div className="flex flex-wrap gap-1.5">
                                  {inc.resourcesNeeded.map(r => (
                                    <span key={r} className="text-[11px] px-2 py-0.5 rounded bg-slate-800 text-slate-200 border border-slate-700">{r}</span>
                                  ))}
                                </div>
                              )}
                              <div className="text-xs text-slate-300 bg-slate-900/80 rounded p-2 border border-slate-800">
                                <strong className="text-slate-200">Reason:</strong> {inc.priorityReason}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </section>
                  );
                })
              )}
            </div>
          )}

          {activeTab === 'v1queue' && (
            <RankedQueuePanel
              v1Queue={v1Queue}
              v1Search={v1Search}
              setV1Search={setV1Search}
              v1FilterPri={v1FilterPri}
              setV1FilterPri={setV1FilterPri}
              v1FilterVer={v1FilterVer}
              setV1FilterVer={setV1FilterVer}
              overrideTargetId={overrideTargetId}
              setOverrideTargetId={setOverrideTargetId}
              overrideNewPriority={overrideNewPriority}
              setOverrideNewPriority={setOverrideNewPriority}
              overrideReasonText={overrideReasonText}
              setOverrideReasonText={setOverrideReasonText}
              onOverridePriority={handleOverrideV1Priority}
              onGeneratePlan={handleGenerateV1Plan}
              onVerifyV1Incident={handleVerifyV1Incident}
            />
          )}

          {activeTab === 'duplicates' && (
            <DuplicateReviewPanel
              duplicatesState={duplicatesState}
              confirmMergeId={confirmMergeId}
              setConfirmMergeId={setConfirmMergeId}
              dupActionReason={dupActionReason}
              setDupActionReason={setDupActionReason}
              onDetectDuplicates={handleDetectDuplicates}
              onDuplicateAction={handleDuplicateAction}
            />
          )}

          {activeTab === 'verification' && (
            <VerificationPanel
              lang={lang}
              verificationQueue={state?.verificationQueue || []}
              verificationHistory={state?.verificationHistory || []}
              editingReport={editingReport}
              setEditingReport={setEditingReport}
              editForm={editForm}
              setEditForm={setEditForm}
              rejectingId={rejectingId}
              setRejectingId={setRejectingId}
              rejectReason={rejectReason}
              setRejectReason={setRejectReason}
              onVerifyAction={handleVerifyAction}
            />
          )}

          {activeTab === 'resources' && (
            <ResourcePlanningPanel
              v1Recs={v1Recs}
              v1Inventory={v1Inventory}
              v1ResAudit={v1ResAudit}
              expandedRuleId={expandedRuleId}
              setExpandedRuleId={setExpandedRuleId}
              onRefreshResources={fetchV1Resources}
              onEditQty={handleEditV1Qty}
              onPlanDecision={handleV1PlanDecision}
              legacyRecommendations={state?.recommendations || []}
              legacyResources={state?.resources || []}
              onLegacyDecision={handleRecommendationDecision}
              lang={lang}
              t={t}
            />
          )}

          {activeTab === 'map' && (
            <div className="space-y-3">
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs text-slate-300">
                  Showing <strong>{mapIncidents.length}</strong> verified incident(s). Unverified, missing, or AI-guessed locations are strictly excluded.
                </div>
                <div className="flex gap-2">
                  <select aria-label="Filter map by priority" value={mapPriorityFilter} onChange={e => setMapPriorityFilter(e.target.value)} className="bg-slate-950 border border-slate-700 rounded px-2.5 py-1 text-xs text-white">
                    <option value="ALL">All Priorities</option>
                    <option value="Critical">Critical</option>
                    <option value="High">High</option>
                    <option value="Medium">Medium</option>
                    <option value="Low">Low</option>
                  </select>
                  <select aria-label="Filter map by disaster type" value={mapDisasterFilter} onChange={e => setMapDisasterFilter(e.target.value)} className="bg-slate-950 border border-slate-700 rounded px-2.5 py-1 text-xs text-white">
                    <option value="ALL">All Disasters</option>
                    <option value="Flood">Flood</option>
                    <option value="Fire">Fire</option>
                    <option value="Cyclone">Cyclone</option>
                    <option value="Landslide">Landslide</option>
                  </select>
                </div>
              </div>
              <div className="h-[480px] rounded-xl overflow-hidden border border-slate-800">
                <MapContainer center={[17.465, 78.41]} zoom={11} style={{ height: '100%', width: '100%' }}>
                  <MapAutoResize />
                  <TileLayer
                    url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}"
                    attribution='Tiles &copy; Esri'
                  />
                  {mapIncidents.map(inc => (
                    <Marker key={inc.incidentId} position={[inc.coordinates.lat, inc.coordinates.lng]} icon={MAP_ICONS[inc.priorityCategory] || MAP_ICONS.Medium}>
                      <Popup>
                        <div className="text-xs space-y-1 text-slate-900">
                          <div className="font-bold">{inc.incidentId} — {inc.priorityCategory}</div>
                          <div><strong>Location:</strong> {inc.locationName}</div>
                          <div><strong>Disaster:</strong> {inc.disasterType}</div>
                          <div><strong>People Affected:</strong> {inc.peopleAffected ?? 'Unknown'}</div>
                          <div>{inc.originalMessage}</div>
                        </div>
                      </Popup>
                    </Marker>
                  ))}
                  {(state?.resources || []).map(res => {
                    const coord = RESOURCE_COORDS[res.location];
                    if (!coord) return null;
                    return (
                      <Marker key={res.id} position={coord} icon={MAP_ICONS.Resource}>
                        <Popup>
                          <div className="text-xs text-slate-900">
                            <strong>{res.name}</strong><br />
                            Type: {res.type}<br />
                            Available: {res.availableUnits}/{res.totalUnits}
                          </div>
                        </Popup>
                      </Marker>
                    );
                  })}
                </MapContainer>
              </div>
            </div>
          )}

          {activeTab === 'trust' && (
            <TrustEvaluationPanel
              lang={lang}
              evalData={evalData}
              evalLoading={evalLoading}
              onRunEvaluation={handleRunEvaluation}
            />
          )}

          {activeTab === 'submit' && (
            <SubmitIngestPanel
              lang={lang}
              singleMessage={singleMessage}
              setSingleMessage={setSingleMessage}
              reporterPhone={reporterPhone}
              setReporterPhone={setReporterPhone}
              bulkText={bulkText}
              setBulkText={setBulkText}
              submitting={submitting}
              submitFeedback={submitFeedback}
              isRecording={isRecording}
              voiceLang={voiceLang}
              setVoiceLang={setVoiceLang}
              onToggleVoice={handleToggleVoice}
              onSingleSubmit={handleSingleSubmit}
              onBulkSubmit={handleBulkSubmit}
              extractLoading={extractLoading}
              extractResults={extractResults}
              extractError={extractError}
              onGeminiExtract={handleGeminiExtract}
            />
          )}
        </div>

        <aside className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-3 h-fit">
          <h2 className="text-sm font-bold text-white flex items-center gap-2">
            <Activity className="w-4 h-4 text-blue-400" /> Recent Activity Feed
          </h2>
          <div className="space-y-2 max-h-[520px] overflow-y-auto">
            {(state?.activityFeed || []).length === 0 ? (
              <div className="text-xs text-slate-500">No activity yet. Submit a report or start Simulate Night.</div>
            ) : (
              state.activityFeed.map(act => (
                <div key={act.id} className="bg-slate-950 border border-slate-800 rounded-lg p-2.5 text-xs space-y-1">
                  <div className="flex justify-between text-[10px] text-slate-400">
                    <span className="font-semibold text-blue-400">{act.type}</span>
                    <span>{new Date(act.timestamp).toLocaleTimeString()}</span>
                  </div>
                  <div className="text-slate-200">{act.message}</div>
                </div>
              ))
            )}
          </div>
        </aside>
      </div>
    </div>
  );
};

export default DisasterControlRoom;
