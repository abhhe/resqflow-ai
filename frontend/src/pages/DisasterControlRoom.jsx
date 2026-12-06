import { useState, useEffect, useRef } from 'react';
import {
  AlertTriangle, CheckCircle2, XCircle, Edit3, ShieldAlert, Play, Pause,
  RotateCcw, Search, Mic, MicOff, Send, Upload, MapPin, Users, Activity,
  Truck, ShieldCheck, BarChart3, Globe, Clock, RefreshCw, Info
} from 'lucide-react';
import BackButton from '../components/BackButton';
import TrustEvaluationPanel from '../components/control-room/TrustEvaluationPanel';
import SubmitIngestPanel from '../components/control-room/SubmitIngestPanel';
import { MapContainer, TileLayer, Marker, Popup, useMap } from 'react-leaflet';
import L from 'leaflet';
import { apiService } from '../services/apiService';
import { socketService } from '../services/socket';
import useAuthStore from '../stores/authStore';
import { t } from '../i18n/translations';

const PRIORITY_STYLES = {
  Critical: {
    border: 'border-red-500/70',
    bg: 'bg-red-950/30',
    badge: 'bg-red-600 text-white',
    dot: 'bg-red-500',
    header: 'text-red-400'
  },
  High: {
    border: 'border-orange-500/70',
    bg: 'bg-orange-950/25',
    badge: 'bg-orange-600 text-white',
    dot: 'bg-orange-500',
    header: 'text-orange-400'
  },
  Medium: {
    border: 'border-blue-500/70',
    bg: 'bg-blue-950/25',
    badge: 'bg-blue-600 text-white',
    dot: 'bg-blue-500',
    header: 'text-blue-400'
  },
  Low: {
    border: 'border-emerald-500/70',
    bg: 'bg-emerald-950/25',
    badge: 'bg-emerald-600 text-white',
    dot: 'bg-emerald-500',
    header: 'text-emerald-400'
  }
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

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [filterPriority, setFilterPriority] = useState('ALL');
  const [filterLanguage, setFilterLanguage] = useState('ALL');
  const [filterVerification, setFilterVerification] = useState('ALL');
  const [filterDisaster, setFilterDisaster] = useState('ALL');

  // Map filters
  const [mapPriorityFilter, setMapPriorityFilter] = useState('ALL');
  const [mapDisasterFilter, setMapDisasterFilter] = useState('ALL');

  // Verification edit/reject state
  const [editingReport, setEditingReport] = useState(null);
  const [editForm, setEditForm] = useState({ location: '', people_affected: '', injuries: '', urgency: 'Medium', reason: '' });
  const [rejectingId, setRejectingId] = useState(null);
  const [rejectReason, setRejectReason] = useState('');

  // Submit & Voice state
  const [singleMessage, setSingleMessage] = useState('');
  const [reporterPhone, setReporterPhone] = useState('');
  const [bulkText, setBulkText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitFeedback, setSubmitFeedback] = useState(null);
  const [isRecording, setIsRecording] = useState(false);
  const [voiceLang, setVoiceLang] = useState('en-IN');
  const recognitionRef = useRef(null);

  // Simulation speed
  const [simSpeed, setSimSpeed] = useState(1);

  // Evaluation state
  const [evalData, setEvalData] = useState(null);
  const [evalLoading, setEvalLoading] = useState(false);

  // Gemini v1 Structured Extraction state
  const [extractLoading, setExtractLoading] = useState(false);
  const [extractResults, setExtractResults] = useState([]);
  const [extractError, setExtractError] = useState(null);

  // v1 Explainable Priority Queue & Manual Override state
  const [v1Queue, setV1Queue] = useState({ counts: { CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0, total: 0 }, items: [] });
  const [v1FilterPri, setV1FilterPri] = useState('ALL');
  const [v1FilterVer, setV1FilterVer] = useState('ALL');
  const [v1Search, setV1Search] = useState('');
  const [overrideTargetId, setOverrideTargetId] = useState(null);
  const [overrideNewPriority, setOverrideNewPriority] = useState('CRITICAL');
  const [overrideReasonText, setOverrideReasonText] = useState('');

  // v1 Resource Recommendations & Inventory state
  const [v1Inventory, setV1Inventory] = useState([]);
  const [v1Recs, setV1Recs] = useState([]);
  const [v1ResAudit, setV1ResAudit] = useState([]);
  const [expandedRuleId, setExpandedRuleId] = useState(null);

  const fetchV1Resources = async () => {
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
    } catch (_) {}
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
      if (action === 'APPROVE') {
        await apiService.approveResourcePlanV1(recId, 'Operator approved in Control Room', token);
      } else {
        await apiService.rejectResourcePlanV1(recId, 'Operator rejected in Control Room', token);
      }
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

  // Duplicate Review state
  const [duplicatesState, setDuplicatesState] = useState({ pending_count: 0, data: [], audit_log: [] });
  const [confirmMergeId, setConfirmMergeId] = useState(null);
  const [dupActionReason, setDupActionReason] = useState('');

  const fetchDuplicates = async () => {
    try {
      const res = await apiService.getDuplicatesV1('ALL');
      if (res?.success) {
        setDuplicatesState({
          pending_count: res.pending_count || 0,
          data: res.data || [],
          audit_log: res.audit_log || []
        });
      }
    } catch (_) {}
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

  const fetchV1Queue = async () => {
    try {
      const res = await apiService.getPriorityQueueV1({
        priority: v1FilterPri,
        verification_status: v1FilterVer,
        search: v1Search
      });
      if (res?.success && res.data) {
        setV1Queue(res.data);
      }
    } catch (_) {}
  };

  const handleOverrideV1Priority = async (incidentId) => {
    if (!overrideReasonText.trim()) return;
    try {
      await apiService.overridePriorityV1(incidentId, {
        new_priority: overrideNewPriority,
        reason: overrideReasonText
      }, token);
      setOverrideTargetId(null);
      setOverrideReasonText('');
      await fetchV1Queue();
    } catch (err) {
      setError(err.response?.data?.message || err.message);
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

  const fetchState = async () => {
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
  };

  const [socketConnected, setSocketConnected] = useState(false);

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
    fetchState();
    fetchV1Queue();
    fetchDuplicates();
    fetchV1Resources();
    const socket = socketService.connect();
    setSocketConnected(Boolean(socket?.connected));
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
    // Only poll as a fallback when WebSocket is disconnected
    const interval = setInterval(() => {
      if (!socket?.connected) {
        fetchState();
        fetchV1Queue();
      }
    }, 10000);
    return () => {
      socket?.off('connect', onConnect);
      socket?.off('disconnect', onDisconnect);
      socket?.off('disaster:update', onUpdate);
      socket?.off('priorityQueue:update', onQueueUpdate);
      clearInterval(interval);
    };
  }, [v1FilterPri, v1FilterVer, v1Search]);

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

  const handleRecommendationDecision = async (recId, action) => {
    try {
      await apiService.decideDisasterRecommendation(recId, { action }, token);
      await fetchState();
    } catch (err) {
      setError(err.message);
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
    totalIncomingReports: 0,
    criticalEmergencies: 0,
    highPriorityIncidents: 0,
    awaitingVerification: 0,
    verifiedIncidents: 0,
    duplicateReports: 0,
    availableResponseTeams: 0,
    totalResponseTeams: 0,
    resourceUtilizationPct: 0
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

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-4 md:p-6 space-y-5">
      {/* Prototype Disclaimer */}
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

      {/* Header & Controls */}
      <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4 bg-slate-900/90 border border-slate-800 rounded-xl p-4">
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
            <span>• Simulation: <strong>{simStatus}</strong> ({state?.simulation?.current_step || 0}/{state?.simulation?.total_steps || 0})</span>
          </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {/* Language Selector */}
          <div className="flex items-center gap-1 bg-slate-800 rounded-lg p-1 border border-slate-700" role="group" aria-label="Interface Language">
            <Globe className="w-3.5 h-3.5 text-slate-400 ml-1.5" />
            {['en', 'hi', 'bn'].map(code => (
              <button
                key={code}
                onClick={() => setLang(code)}
                className={`px-2.5 py-1 rounded text-xs font-semibold transition ${
                  lang === code ? 'bg-blue-600 text-white' : 'text-slate-300 hover:bg-slate-700'
                }`}
              >
                {code === 'en' ? 'EN' : code === 'hi' ? 'हिन्दी' : 'বাংলা'}
              </button>
            ))}
          </div>

          {/* Simulate Night Controls */}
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
                onClick={() => apiService.startDisasterSimulation(token, simSpeed).then(fetchState)}
                className="flex items-center gap-1 px-2.5 py-1 rounded bg-purple-600 hover:bg-purple-500 text-xs font-semibold text-white"
              >
                <Play className="w-3 h-3" /> {simStatus === 'PAUSED' ? t(lang, 'resumeSim') : t(lang, 'startSim')}
              </button>
            ) : (
              <button
                onClick={() => apiService.pauseDisasterSimulation(token).then(fetchState)}
                className="flex items-center gap-1 px-2.5 py-1 rounded bg-amber-600 hover:bg-amber-500 text-xs font-semibold text-white"
              >
                <Pause className="w-3 h-3" /> {t(lang, 'pauseSim')}
              </button>
            )}
            <button
              onClick={() => apiService.resetDisasterSimulation(token).then(fetchState)}
              className="flex items-center gap-1 px-2 py-1 rounded bg-slate-700 hover:bg-slate-600 text-xs font-semibold text-slate-200"
            >
              <RotateCcw className="w-3 h-3" /> {t(lang, 'resetSim')}
            </button>
          </div>

          <button
            onClick={fetchState}
            aria-label="Refresh Dashboard"
            className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {error && (
        <div className="bg-red-950/60 border border-red-500/50 text-red-200 px-4 py-3 rounded-lg text-sm">
          {error}
        </div>
      )}

      {/* Real-Time KPI Bar */}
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

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-800 pb-2">
        {[
          { id: 'queue', label: t(lang, 'tabQueue'), icon: AlertTriangle },
          { id: 'v1queue', label: `Ranked Queue (${v1Queue.counts?.total || 0})`, icon: ShieldAlert },
          { id: 'duplicates', label: `Duplicates (${duplicatesState.pending_count || 0})`, icon: Users },
          { id: 'verification', label: `${t(lang, 'tabVerification')} (${kpis.awaitingVerification})`, icon: ShieldCheck },
          { id: 'resources', label: t(lang, 'tabResources'), icon: Truck },
          { id: 'map', label: t(lang, 'tabMap'), icon: MapPin },
          { id: 'trust', label: t(lang, 'tabTrust'), icon: BarChart3 },
          { id: 'submit', label: t(lang, 'tabSubmit'), icon: Send }
        ].map(tab => (
          <button
            key={tab.id}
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
      </div>

      {/* Main Content + Activity Feed */}
      <div className="grid grid-cols-1 xl:grid-cols-4 gap-5">
        <div className="xl:col-span-3 space-y-5">
          {/* TAB 1: PRIORITY QUEUE + LIVE MAP */}
          {activeTab === 'queue' && (
            <div className="space-y-4">
              {/* Always-visible Live Verified Emergency Map */}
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
                      <Marker
                        key={inc.incidentId}
                        position={[inc.coordinates.lat, inc.coordinates.lng]}
                        icon={MAP_ICONS[inc.priorityCategory] || MAP_ICONS.Medium}
                      >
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
                    value={searchQuery}
                    onChange={e => setSearchQuery(e.target.value)}
                    placeholder={t(lang, 'searchPlaceholder')}
                    className="w-full pl-9 pr-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-sm text-white"
                  />
                </div>
                <select value={filterPriority} onChange={e => setFilterPriority(e.target.value)} className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-slate-200">
                  <option value="ALL">All Priorities</option>
                  <option value="Critical">Critical</option>
                  <option value="High">High</option>
                  <option value="Medium">Medium</option>
                  <option value="Low">Low</option>
                </select>
                <select value={filterLanguage} onChange={e => setFilterLanguage(e.target.value)} className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-slate-200">
                  <option value="ALL">All Languages</option>
                  <option value="English">English</option>
                  <option value="Hindi">Hindi</option>
                  <option value="Bengali">Bengali</option>
                  <option value="Mixed">Mixed</option>
                </select>
                <select value={filterVerification} onChange={e => setFilterVerification(e.target.value)} className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-slate-200">
                  <option value="ALL">All Verification</option>
                  <option value="PENDING_VERIFICATION">Pending Verification</option>
                  <option value="VERIFIED">Verified</option>
                  <option value="EDITED">Edited</option>
                  <option value="REJECTED">Rejected</option>
                </select>
                <select value={filterDisaster} onChange={e => setFilterDisaster(e.target.value)} className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-slate-200">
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

                              <p className="text-sm text-slate-100 bg-slate-950/60 rounded-lg p-2.5 border border-slate-800">
                                {inc.originalMessage}
                              </p>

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

          {/* TAB 1B: EXPLAINABLE PRIORITY QUEUE (v1) */}
          {activeTab === 'v1queue' && (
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
                  value={v1Search}
                  onChange={e => setV1Search(e.target.value)}
                  placeholder="Search ranked incidents..."
                  className="flex-1 min-w-[200px] bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white"
                />
                <select value={v1FilterPri} onChange={e => setV1FilterPri(e.target.value)} className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-white">
                  <option value="ALL">All Priorities</option>
                  <option value="CRITICAL">CRITICAL</option>
                  <option value="HIGH">HIGH</option>
                  <option value="MEDIUM">MEDIUM</option>
                  <option value="LOW">LOW</option>
                </select>
                <select value={v1FilterVer} onChange={e => setV1FilterVer(e.target.value)} className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-white">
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
                            item.verification_status === 'VERIFIED' ? 'bg-emerald-900/80 text-emerald-300' : 'bg-amber-900/80 text-amber-300'
                          }`}>
                            {item.verification_status === 'VERIFIED' ? 'Verified' : 'Needs Human Verification'}
                          </span>
                        </div>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => handleGenerateV1Plan(item.incident_id)}
                            className="px-2.5 py-1 rounded bg-emerald-700 hover:bg-emerald-600 text-white font-semibold"
                          >
                            AI Response Plan
                          </button>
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
                          <select value={overrideNewPriority} onChange={e => setOverrideNewPriority(e.target.value)} className="bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-xs text-white">
                            <option value="CRITICAL">CRITICAL</option>
                            <option value="HIGH">HIGH</option>
                            <option value="MEDIUM">MEDIUM</option>
                            <option value="LOW">LOW</option>
                          </select>
                          <input
                            type="text"
                            value={overrideReasonText}
                            onChange={e => setOverrideReasonText(e.target.value)}
                            placeholder="Operator reason for manual override..."
                            className="flex-1 min-w-[200px] bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-xs text-white"
                          />
                          <button
                            type="button"
                            onClick={() => handleOverrideV1Priority(item.incident_id)}
                            className="px-3 py-1.5 rounded bg-purple-600 hover:bg-purple-500 text-white font-semibold"
                          >
                            Save Override
                          </button>
                          <button type="button" onClick={() => setOverrideTargetId(null)} className="px-2.5 py-1.5 rounded bg-slate-800 text-slate-300">Cancel</button>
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
          )}

          {/* TAB 1C: DUPLICATE REVIEW & SAFE MERGE */}
          {activeTab === 'duplicates' && (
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
                  onClick={handleDetectDuplicates}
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

                      {/* Side-by-side comparison */}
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
                                value={dupActionReason}
                                onChange={e => setDupActionReason(e.target.value)}
                                placeholder="Reason for confirming merge..."
                                className="flex-1 min-w-[200px] bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-white"
                              />
                              <button
                                type="button"
                                onClick={() => handleDuplicateAction(cand.candidate_id, 'confirm')}
                                className="px-3 py-1.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-semibold"
                              >
                                Confirm Merge Now
                              </button>
                              <button type="button" onClick={() => setConfirmMergeId(null)} className="px-2.5 py-1.5 rounded bg-slate-800 text-slate-300">Cancel</button>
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
                              onClick={() => handleDuplicateAction(cand.candidate_id, 'reject')}
                              className="px-3 py-1.5 rounded bg-red-600 hover:bg-red-500 text-white font-semibold"
                            >
                              Reject Duplicate
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDuplicateAction(cand.candidate_id, 'keep-both')}
                              className="px-3 py-1.5 rounded bg-blue-600 hover:bg-blue-500 text-white font-semibold"
                            >
                              Keep Both
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDuplicateAction(cand.candidate_id, 'request-info')}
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
          )}

          {/* TAB 2: HUMAN VERIFICATION */}
          {activeTab === 'verification' && (
            <div className="space-y-4">
              <h2 className="text-lg font-bold text-white">Reports Awaiting Human Verification</h2>
              {(state?.verificationQueue || []).length === 0 ? (
                <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 text-center text-slate-400 text-sm">
                  All incoming reports have been verified.
                </div>
              ) : (
                <div className="space-y-3">
                  {state.verificationQueue.map(rep => (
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
                              placeholder="Location"
                              value={editForm.location}
                              onChange={e => setEditForm({ ...editForm, location: e.target.value })}
                              className="bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-xs text-white"
                            />
                            <input
                              type="number"
                              placeholder="People affected"
                              value={editForm.people_affected}
                              onChange={e => setEditForm({ ...editForm, people_affected: e.target.value })}
                              className="bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-xs text-white"
                            />
                            <input
                              type="number"
                              placeholder="Injuries"
                              value={editForm.injuries}
                              onChange={e => setEditForm({ ...editForm, injuries: e.target.value })}
                              className="bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-xs text-white"
                            />
                            <select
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
                              onClick={() => handleVerifyAction(rep.message_id, 'EDIT', {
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
                              Save & Verify
                            </button>
                            <button onClick={() => setEditingReport(null)} className="px-3 py-1.5 rounded bg-slate-800 text-xs text-slate-300">Cancel</button>
                          </div>
                        </div>
                      ) : rejectingId === rep.message_id ? (
                        <div className="bg-slate-950 border border-red-500/40 rounded-lg p-3 flex flex-wrap gap-2">
                          <input
                            placeholder="Reason for rejection (e.g. spam, hoax, duplicate)"
                            value={rejectReason}
                            onChange={e => setRejectReason(e.target.value)}
                            className="flex-1 bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-xs text-white"
                          />
                          <button
                            onClick={() => handleVerifyAction(rep.message_id, 'REJECT', { reason: rejectReason || 'Invalid/hoax report' })}
                            className="px-3 py-1.5 rounded bg-red-600 hover:bg-red-500 text-xs font-semibold text-white"
                          >
                            Confirm Reject
                          </button>
                          <button onClick={() => setRejectingId(null)} className="px-3 py-1.5 rounded bg-slate-800 text-xs text-slate-300">Cancel</button>
                        </div>
                      ) : (
                        <div className="flex flex-wrap gap-2">
                          <button
                            onClick={() => handleVerifyAction(rep.message_id, 'CONFIRM', { reason: 'Operator confirmed report' })}
                            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" /> {t(lang, 'confirmBtn')}
                          </button>
                          <button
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

              {/* Verification Audit History */}
              {(state?.verificationHistory || []).length > 0 && (
                <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-2">
                  <h3 className="text-sm font-bold text-slate-200">Verification Audit Trail</h3>
                  <div className="space-y-1.5 max-h-56 overflow-y-auto text-xs">
                    {state.verificationHistory.map(v => (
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
          )}

          {/* TAB 3: RESOURCE PLANNING */}
          {activeTab === 'resources' && (
            <div className="space-y-5">
              {/* AI-SUGGESTED RESPONSE PLAN (v2 Incident-Specific Engine) */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-lg font-bold text-white">AI-SUGGESTED RESPONSE PLAN (Operator Approval Required)</h2>
                  <button
                    type="button"
                    onClick={fetchV1Resources}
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
                                          handleEditV1Qty(rec.recommendation_id, item.category, val);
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
                              onClick={() => handleV1PlanDecision(rec.recommendation_id, 'APPROVE')}
                              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 font-semibold text-white"
                            >
                              Approve & Assign in ResQFlow
                            </button>
                            <button
                              type="button"
                              onClick={() => handleV1PlanDecision(rec.recommendation_id, 'REJECT')}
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

              <div>
                <h2 className="text-lg font-bold text-white mb-2">Legacy Pipeline Recommendations</h2>
                {(state?.recommendations || []).length === 0 ? (
                  <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 text-sm text-slate-400">
                    No resource recommendations yet. Verify an incident first to generate AI Planner suggestions.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {state.recommendations.map(rec => (
                      <div key={rec.recommendation_id} className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-2.5">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-xs font-bold text-white">{rec.recommendation_id}</span>
                            <span className="text-xs text-slate-400">for {rec.incident_id}</span>
                          </div>
                          <span className={`text-xs font-bold px-2.5 py-0.5 rounded ${
                            rec.status === 'APPROVED' ? 'bg-emerald-700 text-white' :
                            rec.status === 'REJECTED' ? 'bg-red-700 text-white' :
                            'bg-amber-600 text-white'
                          }`}>{rec.status}</span>
                        </div>
                        <div className="space-y-1.5">
                          {rec.suggested_resources.map((sr, i) => (
                            <div key={i} className="text-xs bg-slate-950 border border-slate-800 rounded p-2.5 flex justify-between items-center">
                              <div>
                                <strong className="text-white">{sr.name}</strong> ({sr.resource_type}) — {sr.reason}
                              </div>
                              <span className="text-blue-400 font-semibold">Suitability: {sr.suitability_score}%</span>
                            </div>
                          ))}
                        </div>
                        {rec.status === 'PROPOSED' && (
                          <div className="flex gap-2">
                            <button
                              onClick={() => handleRecommendationDecision(rec.recommendation_id, 'APPROVE')}
                              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white"
                            >
                              {t(lang, 'approvePlan')}
                            </button>
                            <button
                              onClick={() => handleRecommendationDecision(rec.recommendation_id, 'REJECT')}
                              className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-xs font-semibold text-white"
                            >
                              {t(lang, 'rejectPlan')}
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <h2 className="text-lg font-bold text-white mb-2">Available Response Resource Inventory</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {(state?.resources || []).map(res => (
                    <div key={res.id} className="bg-slate-900 border border-slate-800 rounded-xl p-3.5 text-xs space-y-1">
                      <div className="flex justify-between items-center">
                        <span className="font-bold text-white">{res.name}</span>
                        <span className={`px-2 py-0.5 rounded font-semibold ${res.availableUnits > 0 ? 'bg-emerald-900/70 text-emerald-300' : 'bg-red-900/70 text-red-300'}`}>
                          {res.availableUnits}/{res.totalUnits} Free
                        </span>
                      </div>
                      <div className="text-slate-400">Type: {res.type} • Base: {res.location}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: VERIFIED EMERGENCY MAP */}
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
                    <Marker
                      key={inc.incidentId}
                      position={[inc.coordinates.lat, inc.coordinates.lng]}
                      icon={MAP_ICONS[inc.priorityCategory] || MAP_ICONS.Medium}
                    >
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

          {/* TAB 5: TRUST & AI EVALUATION */}
          {activeTab === 'trust' && (
            <TrustEvaluationPanel
              lang={lang}
              evalData={evalData}
              evalLoading={evalLoading}
              onRunEvaluation={handleRunEvaluation}
            />
          )}

          {/* TAB 6: SUBMIT & BULK INGEST + VOICE */}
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

        {/* Right Sidebar: Recent Activity Feed */}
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
