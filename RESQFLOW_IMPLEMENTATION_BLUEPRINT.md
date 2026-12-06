# RESQFLOW AI — Deep Codebase Audit & Implementation Blueprint

> **Disclaimer:** ResQFlow AI is an experimental disaster-response decision-support prototype. It is not an official emergency service. All recommendations require human verification and authorization.

---

## 1. Existing Architecture Summary

The repository is organized as a three-tier monorepo:

- **Frontend (`frontend/`)**: React 19 + Vite 8 + TailwindCSS v4 + React Router 7 + Zustand (`authStore.js`, `incidentStore.js`, `demoStore.js`) + Leaflet (`react-leaflet` v5) + Socket.IO Client + Axios.
  - Serves the public landing/reporting/tracking pages (`/`, `/report`, `/track`), dispatcher console (`/dashboard/*`, including `/dashboard` `CommandDashboard.jsx` and `/dashboard/control-room` `DisasterControlRoom.jsx`), and driver MDT (`/driver`, `/driver/route`).
  - Configured with Esri World Street Map tiles (`server.arcgisonline.com`) across `MapComponent.jsx`, `DisasterControlRoom.jsx`, `FoodDeliveryTrackingView.jsx`, and `DriverDashboard.jsx`.
- **Backend (`backend/`)**: Node.js + Express 5 + Mongoose 9 + Socket.IO 4 + Helmet 8 + CORS + `express-rate-limit` + JWT (`jsonwebtoken`) + `bcrypt` + `multer`.
  - Runs a hybrid persistence model: MongoDB via Mongoose (`backend/src/config/db.js`) with an in-memory operational store (`resQFlowStore.js` and `disasterPipelineService.js`) when MongoDB is unavailable in development.
  - Serves `frontend/dist` statically when built (`backend/server.js`).
- **AI Microservice (`ai-service/`)**: Python FastAPI (`app/main.py`, `app/routes/analysis.py`, `app/services/gemini_service.py`, `app/services/nlp_extractor.py`) with `google-generativeai` and deterministic fallback. Currently secondary to the Node.js backend's direct Gemini + 5-agent pipeline.
- **Deployment Config**: Multi-stage `Dockerfile`, `docker-compose.yml`, `render.yaml`, `vercel.json`, `netlify.toml`.

---

## 2. Complete Feature Audit

| # | Feature | Exists? | Implementing Files | Works? | Real Logic vs Mock | Tests | Needs Improvement |
|---|---|---|---|---|---|---|---|
| 1 | **Emergency reporting** | Yes | `CitizenReport.jsx`, `DisasterControlRoom.jsx`, `incidentController.js`, `disasterController.js` | Yes | Real Express REST + Socket.IO + MongoDB/in-memory | `resqflow_e2e.test.js`, `disaster_platform.test.js` | Add schema-validated file upload for bulk CSV/JSON in addition to text paste. |
| 2 | **NLP extraction** | Yes | `extractorAgent.js`, `geminiClient.js`, `nlpExtractor.js`, `ai-service/app/services/nlp_extractor.py` | Yes | Real Gemini REST + deterministic multilingual parser (EN/HI/BN/Romanized BN/Mixed) | `disaster_platform.test.js` | Devanagari/Bengali transliterated city names (e.g., `कुकटपल्ली`) rely on Gemini or expanded transliteration map. |
| 3 | **Emergency severity classification** | Yes | `severityAssessmentEngine.js`, `prioritizerAgent.js` | Yes | Rule-based + evidence-weighted clinical/disaster scoring | `resqflow.test.js`, `disaster_platform.test.js` | Calibrate thresholds against larger regional disaster corpus. |
| 4 | **Priority scoring** | Yes | `prioritizerAgent.js`, `severityAssessmentEngine.js` | Yes | Real weighted scoring (injuries, trapped, hazards, resources) with plain-English reason | `disaster_platform.test.js`, `resqflow.test.js` | Unify `CommandDashboard` and `DisasterControlRoom` priority badges. |
| 5 | **Resource allocation** | Yes | `globalAllocationEngine.js`, `hungarianOptimizer.js`, `multiAgencyAllocationEngine.js`, `plannerAgent.js` | Yes | Real Hungarian algorithm + constraint solver + operator-approved `PROPOSED` plans | `resqflow.test.js`, `multi_agency_test.js`, `disaster_platform.test.js` | Sync `disasterPipelineService` resource inventory with `resQFlowStore` ambulance fleet. |
| 6 | **Hospital management** | Yes | `hospitalController.js`, `hospitalEligibilityService.js`, `hospitalLoadForecaster.js`, `HospitalsList.jsx` | Yes | Real ICU capacity checks, specialist matching, surge forecasting | `resqflow.test.js`, `ps10_advanced_ai_test.js` | Connect live hospital bed updates to `DisasterControlRoom` resource view. |
| 7 | **Route calculation** | Yes | `hyderabadGraphRouter.js`, `routingService.js`, `gnnRoadNetworkPredictor.js`, `plannerAgent.js` | Yes | Real offline Dijkstra/A* graph router + weather/closure multipliers | `resqflow_advanced.test.js`, `ps10_advanced_ai_test.js` | Extend road graph beyond Hyderabad nodes for national disaster hubs (e.g., Kolkata/Salt Lake). |
| 8 | **Emergency mapping** | Yes | `MapComponent.jsx`, `DisasterControlRoom.jsx`, `DriverDashboard.jsx`, `FoodDeliveryTrackingView.jsx` | Yes | Real Leaflet + Esri World Street Map tiles; `DisasterControlRoom` plots verified coordinates only | Verified via build & live server | Add route polylines between approved resources and verified incident markers on `DisasterControlRoom` map. |
| 9 | **Dashboard analytics** | Yes | `analyticsController.js`, `AnalyticsDashboard.jsx`, `DisasterControlRoom.jsx` | Yes | Real backend-computed KPIs, trends, and activity feed (no hardcoded dashboard counters) | Verified via `/api/disaster/state` | Add time-series incident trend chart widget on `DisasterControlRoom`. |
| 10 | **Scenario simulation** | Yes | `scenarioController.js`, `mutationController.js`, `disasterPipelineService.js` (`Simulate Night`) | Yes | Real deterministic 10:30 AM scenario + 8-step `Simulate Night` replay (`SIMULATED` tagged) | `resqflow.test.js`, `disaster_platform.test.js` | Persist simulation session state to `SimulationSession` MongoDB collection when DB is connected. |
| 11 | **Offline functionality** | Yes | `resQFlowStore.js`, `extractorAgent.js`, `hyderabadGraphRouter.js` | Yes | Deterministic NLP fallback, offline Dijkstra router, in-memory store when DB/Gemini unavailable | All 6 backend test suites run offline | Add Service Worker / IndexedDB queue in frontend if citizen submits while browser is offline. |
| 12 | **Error handling** | Yes | `error.js`, `geminiClient.js`, `disasterController.js` | Yes | Express global error handler, Gemini retry + safe fallback | `disaster_platform.test.js` | Ensure `errorHandler` never leaks stack traces outside `development` (already gated on `NODE_ENV`). |
| 13 | **Security** | Partial | `auth.js`, `securityService.js`, `server.js` | Partial | Helmet, rate-limit, JWT, RBAC, XSS strip, PII masking, prompt injection detection | `disaster_platform.test.js` | Fix `App.jsx` `ProtectedRoute` bypass, `server.js` CORS fallback, and `docker-compose.yml` hardcoded `JWT_SECRET`. |
| 14 | **Database persistence** | Partial | `backend/src/models/*.js`, `db.js` | Partial | Mongoose schemas & indexes exist; `disasterPipelineService` writes to MongoDB when `readyState === 1` | Models verified; tests run in-memory | Add Mongoose read-back hydration on startup so server restarts reload persisted `CitizenReport` records. |

---

## 3. Requirement Gap Analysis

| Requirement | Current Status | Existing Files | Required Changes | Priority |
|---|---|---|---|---|
| **Gemini integration** | Fully Implemented | `backend/src/services/geminiClient.js` | Configure `GEMINI_API_KEY` in production env; optional live API integration test | P0 |
| **Hindi extraction** | Fully Implemented | `backend/src/services/agents/extractorAgent.js` | Expand Devanagari city/district transliteration dictionary for offline mode | P1 |
| **Bengali extraction** | Fully Implemented | `backend/src/services/agents/extractorAgent.js` | Expand Bangla script location dictionary for offline mode | P1 |
| **Romanized Bengali** | Fully Implemented | `backend/src/services/agents/extractorAgent.js` | Add more colloquial flood/cyclone phrases (`pani`, `bheshe`, `chhad`) | P1 |
| **Mixed-language understanding** | Fully Implemented | `backend/src/services/agents/extractorAgent.js` | Tested across Hinglish and Banglish + English | P1 |
| **Bulk message processing** | Fully Implemented | `disasterController.js`, `DisasterControlRoom.jsx` | Add CSV/JSON file upload parser in addition to bulk text paste | P2 |
| **Schema validation** | Fully Implemented | `geminiClient.js` (`validateExtractedSchema`), `auditorAgent.js` | None (strictly validates types, enums, nullability, bounds) | P0 |
| **Five-agent architecture** | Fully Implemented | `backend/src/services/agents/{extractor,prioritizer,deduplicator,planner,auditor}Agent.js` | Persist `AIProcessingLog` queries to a dedicated Audit Logs UI drawer | P1 |
| **Duplicate detection with location safeguards** | Fully Implemented | `deduplicatorAgent.js` | None (strictly refuses merge when location is `null` on either report) | P0 |
| **Human verification workflow** | Fully Implemented | `disasterPipelineService.js`, `DisasterControlRoom.jsx`, `VerificationRecord.js` | Add confirmation dialog before `REJECT` action | P1 |
| **Explainable priority queue** | Fully Implemented | `prioritizerAgent.js`, `DisasterControlRoom.jsx` | None (displays `Critical`/`High`/`Medium`/`Low`, plain-English reason, search & filters) | P0 |
| **Resource recommendations** | Fully Implemented | `plannerAgent.js`, `ResourceRecommendation.js`, `DisasterControlRoom.jsx` | Add route polyline visualization for approved plans | P1 |
| **Verified-location-only mapping** | Fully Implemented | `disasterPipelineService.js` (`verifiedMapIncidents`), `DisasterControlRoom.jsx` | None (unverified/missing/AI-guessed coordinates strictly excluded) | P0 |
| **Simulation replay** | Fully Implemented | `simulationNightData.js`, `disasterPipelineService.js`, `DisasterControlRoom.jsx` | Add speed selector (1x / 2x) | P2 |
| **Trust dashboard** | Fully Implemented | `evaluationDataset.js`, `disasterPipelineService.js`, `DisasterControlRoom.jsx` | Expand labelled dataset from 12 to 30+ cases | P1 |
| **Hallucination evaluation** | Fully Implemented | `auditorAgent.js`, `disasterPipelineService.js` (`runEvaluationSuite`) | Track false-positive hallucination flags separately | P1 |
| **Voice input** | Fully Implemented | `DisasterControlRoom.jsx`, `CitizenReport.jsx` | Show explicit browser-compatibility fallback message when `SpeechRecognition` is absent | P2 |
| **PII masking** | Fully Implemented | `securityService.js` (`maskPII`, `maskPhone`) | Apply `maskPII` to `incidentController.js` reporter fields as well | P1 |
| **Prompt injection protection** | Fully Implemented | `securityService.js`, `geminiClient.js`, `auditorAgent.js` | Continuously update pattern list | P0 |
| **XSS prevention** | Fully Implemented | `securityService.js` (`sanitizeText`), React JSX escaping | Add `sanitizeText` middleware on legacy `/api/incidents` route | P1 |
| **Automated testing** | Fully Implemented | `backend/tests/disaster_platform.test.js` + 5 existing suites | Add HTTP integration tests (`supertest` or `http` against Express app) and frontend component tests | P1 |

---

## 4. Architecture Blueprint

```
Citizen / Operator UI (React 19 + Vite)
  ├── Single Report / Voice Input (editable transcript) / Bulk Upload
  ├── Disaster Control Room (/dashboard/control-room)
  │     ├── Live Verified Emergency Map (Leaflet + Esri World Street Map)
  │     ├── Explainable Priority Queue (Critical / High / Medium / Low)
  │     ├── Human Verification Panel (CONFIRM / EDIT / REJECT)
  │     ├── Resource Planning Panel (Suggestions + Operator Approval)
  │     ├── Simulate Night Replay & Trust/AI Evaluation Panel
  │     └── Multilingual Switcher (EN / HI / BN)
  └── Legacy Command Dashboard (/dashboard) & Driver MDT (/driver)
          │
          ▼  HTTPS / REST + Socket.IO (/api/disaster/*, /api/*)
Express 5 Backend (backend/server.js)
  ├── Security Layer: Helmet, CORS, Rate Limit, JWT + RBAC, XSS Sanitize, PII Masking
  ├── 5-Agent Pipeline (disasterPipelineService.js)
  │     1. Extractor Agent   -> Gemini REST (with retry) or Deterministic Multilingual NLP
  │     2. Deduplicator Agent -> Location-guarded similarity & timestamp matching
  │     3. Prioritizer Agent  -> Evidence-based severity score + human-readable reason
  │     4. Auditor Agent      -> Schema, missing location, confidence, hallucination, injection checks
  │     5. Planner Agent      -> Verified-only resource suggestions (NEVER auto-dispatched)
  └── Persistence: Mongoose (MongoDB) + Hybrid In-Memory Store + Hyderabad Graph Router
```

**Data Flow (Citizen Message → Operator Action Queue):**
1. Citizen or operator submits raw message (`POST /api/disaster/report` or `/bulk`).
2. `securityService` strips XSS payloads, masks PII (`maskPII`, `maskPhone`), and checks prompt injection.
3. **Agent 1 (Extractor)** extracts strict JSON schema (`location: null` and `people_affected: null` if absent).
4. **Agent 3 (Deduplicator)** checks active incidents; merges **only** if both have reliable location evidence, preserving `sourceReports` links.
5. **Agent 2 (Prioritizer)** computes urgency (`Critical`/`High`/`Medium`/`Low`) and plain-language `reason`.
6. **Agent 5 (Auditor)** verifies schema, flags missing location / low confidence / injection / hallucination risk, and sets `verification_status`.
7. **Agent 4 (Planner)** runs only once verified (`VERIFIED` or `EDITED`), proposing `PROPOSED` resource assignments that require explicit operator `APPROVE` / `REJECT`.
8. Socket.IO broadcasts `disaster:update` to connected control-room clients.

---

## 5. Database Gap Analysis

### Reusable Existing Models (`backend/src/models/`)
- `Incident.js`, `Ambulance.js`, `Hospital.js`, `Dispatch.js`, `Route.js`, `User.js`, `Alert.js`, `RoadCondition.js`, `IncidentHistory.js`, `AIAnalysis.js`, `Notification.js`.

### Disaster-Platform Models (Implemented)
- `CitizenReport.js`: Raw + masked message, source, `is_simulated`, extracted schema, `verification_status`, `incident_id`, `duplicate_of_incident_id`.
- `VerificationRecord.js`: Immutable operator `CONFIRM` / `EDIT` / `REJECT` audit trail with `original_extracted` and `updated_extracted`.
- `AIProcessingLog.js`: Per-agent `prompt_version`, `model_used`, `fallback_used`, `latency_ms`, `flags`.
- `ResourceRecommendation.js`: `PROPOSED` / `APPROVED` / `REJECTED` resource plans with operator attribution.
- `SimulationSession.js` & `EvaluationRun.js`: Simulation state and labelled evaluation metrics.

### Remaining Database Gap
- Add startup hydration in `disasterPipelineService.js` to load existing `CitizenReport`, `VerificationRecord`, and `ResourceRecommendation` documents from MongoDB when `mongoose.connection.readyState === 1`.
- Add `ResourceInventory` Mongoose model if persistent cross-restart inventory counts are required in production.

---

## 6. API Blueprint

### Existing Preserved Endpoints
- `/api/auth/*`, `/api/incidents/*`, `/api/ambulances/*`, `/api/dispatch/*`, `/api/routes/*`, `/api/hospitals/*`, `/api/analytics/*`, `/api/scenario/*`, `/api/mutate/*`, `/api/resqflow/*`, `/api/override/*`, `/api/health`.

### Disaster Intelligence Endpoints (`/api/disaster`)

| Method | Endpoint | Auth | Request Body / Params | Response |
|---|---|---|---|---|
| `GET` | `/api/disaster/state` | Public | — | `{ success, data: { kpis, priorityQueue, incidents, verifiedMapIncidents, reports, verificationQueue, verificationHistory, recommendations, resources, activityFeed, aiLogs, simulation, systemHealth } }` |
| `POST` | `/api/disaster/report` | Public | `{ message, reporter_name?, reporter_phone?, source? }` | `{ success, data: { report, incident, pipeline } }` |
| `POST` | `/api/disaster/bulk` | `DISPATCHER`, `ADMIN` | `{ messages: string[] \| string }` | `{ success, count, data: [...] }` |
| `POST` | `/api/disaster/verify/:messageId` | `DISPATCHER`, `ADMIN` | `{ action: "CONFIRM"\|"EDIT"\|"REJECT", reason?, updatedFields? }` | `{ success, data: { report, incident, verificationRecord, recommendation } }` |
| `POST` | `/api/disaster/recommendations/:recommendationId/decision` | `DISPATCHER`, `ADMIN` | `{ action: "APPROVE"\|"REJECT", note? }` | `{ success, data: { recommendation } }` |
| `POST` | `/api/disaster/simulation/start\|pause\|reset\|step` | `DISPATCHER`, `ADMIN` | — | `{ success, data: simulationStatus }` |
| `GET` | `/api/disaster/evaluation` | Public | — | `{ success, data: { run_id, dataset_size, metrics, incorrect_predictions, executed_at } }` |
| `GET` | `/api/disaster/logs` | `DISPATCHER`, `ADMIN` | — | `{ success, count, data: aiLogs }` |

---

## 7. Security Risks

1. **Hardcoded `JWT_SECRET` in `docker-compose.yml` (`HIGH`)**: Line 13 sets `JWT_SECRET=resqflow_secret_production_key_2026`. Must be replaced with `${JWT_SECRET}` env variable injection before production deployment.
2. **Frontend `ProtectedRoute` Bypass (`HIGH`)**: `frontend/src/App.jsx` lines 23-26 return `children` unconditionally. In production, `ProtectedRoute` should enforce `useAuthStore` token + role check and redirect unauthenticated users to `/login`.
3. **Permissive CORS Fallback in `backend/server.js` (`MEDIUM`)**: Line 36 `return callback(null, true);` allows any origin even when `NODE_ENV === 'production'`. Restrict fallback in production to explicit allowlisted origins.
4. **In-Memory Rate Limiter (`LOW`)**: `express-rate-limit` uses default memory store; for multi-instance horizontal scaling, bind a Redis store.
5. **Legacy Route Sanitization (`MEDIUM`)**: Apply `securityService.sanitizeText` and `maskPII` to `incidentController.js` in addition to `disasterController.js`.

---

## 8. File-by-File Modification Plan (Hardening & Remaining Gaps)

| File | Action | Purpose |
|---|---|---|
| `docker-compose.yml` | Modify | Remove hardcoded `JWT_SECRET`; reference `.env` variables |
| `frontend/src/App.jsx` | Modify | Enforce `ProtectedRoute` auth check in production builds |
| `backend/server.js` | Modify | Tighten `isOriginAllowed` CORS fallback when `NODE_ENV === 'production'` |
| `backend/src/controllers/incidentController.js` | Modify | Apply `sanitizeText` and `maskPhone` to incoming citizen reports |
| `backend/src/services/disasterPipelineService.js` | Modify | Add MongoDB startup hydration (`hydrateFromDB`) when DB is connected |
| `frontend/src/pages/DisasterControlRoom.jsx` | Modify | Add reject confirmation dialog, CSV/JSON bulk file upload, and AI logs drawer |
| `backend/tests/disaster_api_integration.test.js` | Create | End-to-end HTTP tests against Express routes (`401`/`403`/rate-limit/XSS) |

---

## 9. Prioritized Implementation Roadmap

- **Phase A — Security Hardening (P0)**
  - Objective: Eliminate hardcoded secrets, enforce production CORS & `ProtectedRoute`, sanitize legacy incident inputs.
  - Files: `docker-compose.yml`, `backend/server.js`, `frontend/src/App.jsx`, `incidentController.js`.
  - Completion Criteria: Production mode blocks unauthorized origins/routes; zero secrets in repo.
- **Phase B — Database Hydration & Persistence Verification (P1)**
  - Objective: Ensure `CitizenReport`, `VerificationRecord`, and `ResourceRecommendation` hydrate from MongoDB on startup.
  - Files: `disasterPipelineService.js`.
  - Completion Criteria: Restarting server with live MongoDB preserves all reports and audit logs.
- **Phase C — Operator UX & Evaluation Polish (P1–P2)**
  - Objective: Add bulk file upload (CSV/JSON), confirmation dialog on `REJECT`, and expand `evaluationDataset.js` to 30+ labelled cases.
  - Files: `DisasterControlRoom.jsx`, `evaluationDataset.js`.
  - Completion Criteria: Operators can upload CSV/JSON batches and inspect expanded evaluation metrics.
- **Phase D — HTTP Integration & Frontend Tests (P1)**
  - Objective: Verify full Express HTTP lifecycle and React UI rendering.
  - Files: `backend/tests/disaster_api_integration.test.js`.
  - Completion Criteria: `npm --prefix backend test` and `npm --prefix frontend run build` pass 100%.

---

## 10. Technical Risks & Dependencies

- **Gemini API Quota / Latency**: External Gemini calls may rate-limit or fail during disaster spikes. Mitigated by `geminiClient.js` retry + deterministic multilingual fallback, ensuring manual operator workflows never block.
- **Map Tile Availability**: Volunteer OSM servers block `localhost` with HTTP 403 and CARTO requires an API key. Mitigated by Esri World Street Map (`server.arcgisonline.com`).
- **Browser Speech Recognition**: Web Speech API (`SpeechRecognition`) is browser-dependent (best in Chromium); mitigated by editable text input and clear fallback messaging.
- **Database Availability**: Environments without MongoDB rely on in-memory state; production deployments must provision `MONGODB_URI`.
