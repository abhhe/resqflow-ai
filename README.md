# ResQFlow AI — Intelligent Disaster Response & Emergency Management Platform

> **Disclaimer:** ResQFlow AI is an experimental disaster-response decision-support prototype. It is not an official emergency service. All recommendations require human verification and authorization.

---

## 1. Project Overview

**ResQFlow AI** is a full-stack, multi-agent disaster response decision-support platform that transforms unstructured, multilingual citizen emergency messages (English, Hindi, Bengali, Romanized Bengali, mixed-language text, typos, and emojis) into a ranked, explainable, and human-verifiable action queue. It integrates directly with ResQFlow's existing emergency dispatch, Dijkstra/A* routing, Hungarian global allocation, and hospital/fleet management engine.

## 2. Problem Statement

During floods, cyclones, earthquakes, landslides, and fires, emergency control rooms are overwhelmed by noisy, incomplete, duplicate, and multilingual citizen messages. Operators need a reliable system that:
- Extracts structured facts without fabricating missing locations or casualty counts.
- Ranks emergencies by explainable life-safety criteria rather than message length or emotional language.
- Flags uncertain, suspicious, or prompt-injected reports for human verification.
- Never auto-dispatches resources or plots unverified locations on the map.

## 3. Features

- **Single & Bulk Citizen Message Ingestion** with voice input (Web Speech API, editable transcript before submission).
- **Gemini-Powered Message Intelligence** (backend-only API access, strict JSON schema validation, retry logic, and deterministic multilingual fallback).
- **Five-Agent Processing Pipeline** (`Extractor`, `Deduplicator`, `Prioritizer`, `Auditor`, `Planner`) with versioned prompts and audit logs.
- **Human Verification System** (`CONFIRM`, `EDIT`, `REJECT`) with full audit trail.
- **Intelligent Priority Queue** (`Critical`, `High`, `Medium`, `Low`) with search and multi-facet filtering.
- **Resource Planning & Dispatch Support** across 7 resource categories (`rescue_team`, `ambulance`, `medical_team`, `food_team`, `drinking_water`, `boat`, `emergency_shelter`) — suggestions only, requiring operator approval.
- **Verified Emergency Map** (Leaflet) plotting only verified incident coordinates.
- **Simulate Night** interactive disaster replay (Start, Pause/Resume, Reset, `SIMULATED` badges).
- **Trust & AI Evaluation Panel** computing real metrics on a labelled multilingual dataset, with inspection of mismatched predictions.
- **Multilingual UI** in English (`EN`), Hindi (`हिन्दी`), and Bengali (`বাংলা`).

## 4. Architecture Diagram

```
+-------------------------------------------------------------------+
|                   REACT 19 / VITE FRONTEND                        |
|  - Disaster Control Room (/dashboard/control-room)                |
|  - Priority Queue, Verification Panel, Resource Planner, Map      |
|  - Simulate Night, Trust & AI Evaluation, Multilingual UI & Voice |
+-------------------------------------------------------------------+
                          |  REST / Socket.IO
                          v
+-------------------------------------------------------------------+
|                 EXPRESS 5 NODE.JS BACKEND                         |
|  - /api/disaster/* (Pipeline, Verify, Resources, Sim, Eval)       |
|  - /api/incidents, /api/dispatch, /api/scenario, /api/resqflow    |
|  - Security: Helmet, CORS, Rate Limit, JWT Auth, PII Masking, XSS |
+-------------------------------------------------------------------+
          |                                       |
          v                                       v
+---------------------------+       +-------------------------------+
|  5-AGENT PIPELINE         |       |  STORAGE & GRAPH ROUTER       |
|  1. Extractor (Gemini/NLP)|       |  - MongoDB/Mongoose Models    |
|  2. Deduplicator          |       |  - Hybrid In-Memory Fallback  |
|  3. Prioritizer           |       |  - Hyderabad Dijkstra Router  |
|  4. Auditor               |       +-------------------------------+
|  5. Planner (Suggestions) |
+---------------------------+
```

## 5. Five-Agent Workflow

1. **Extractor (`extractor-v1.2.0`)**: Detects language, extracts explicit location (`null` if missing), counts (`null` if unknown), resources needed, and disaster type; validates strict JSON schema.
2. **Deduplicator (`deduplicator-v1.1.0`)**: Matches reports by location, disaster type, text similarity, and timestamp. **Never merges reports without reliable location evidence** and preserves all original messages.
3. **Prioritizer (`prioritizer-v1.1.0`)**: Scores incidents by reported injuries, trapped people, life-safety hazards, and resource urgency, generating a plain-language reason.
4. **Auditor (`auditor-v1.2.0`)**: Detects missing locations, low confidence (`< 0.70`), prompt injection, contradictory counts, and hallucination risks; flags reports for human verification.
5. **Planner (`planner-v1.1.0`)**: Proposes ranked resource assignments and routes **only for verified incidents**, always requiring operator approval.

## 6. Technology Stack

- **Frontend:** React 19, Vite, TailwindCSS v4, Leaflet (`react-leaflet`), Zustand, Socket.IO Client, Lucide Icons.
- **Backend:** Node.js, Express 5, Mongoose, Socket.IO, Helmet, CORS, Express Rate Limit, JWT, Bcrypt, Axios.
- **AI Integration:** Google Gemini REST API (`gemini-2.0-flash` configurable) + Deterministic Multilingual NLP Fallback + Python FastAPI (`ai-service`).

## 7. Database Design

Mongoose models in `backend/src/models/`:
- `CitizenReport` — original & PII-masked messages, extracted schema, verification status, simulation flags.
- `Incident` — deduplicated incident records, source report links, priority, coordinates.
- `VerificationRecord` — operator `CONFIRM` / `EDIT` / `REJECT` audit trail.
- `AIProcessingLog` — per-agent prompt versions, latency, fallback usage, flags.
- `ResourceRecommendation` — proposed resource plans and operator approval records.
- `SimulationSession` & `EvaluationRun` — simulation state and evaluation metrics.

## 8. Gemini Integration

- Uses the official `@google/genai` Node.js SDK exclusively on the backend (`backend/src/services/geminiExtractionService.js`).
- Configured via `GEMINI_API_KEY`, `GEMINI_MODEL` (default `gemini-2.5-flash`), and `CONFIDENCE_THRESHOLD` (default `0.75`) in `backend/.env`.
- Never exposed to frontend JavaScript, API responses, or logs.
- Untrusted citizen messages are wrapped in `<UNTRUSTED_CITIZEN_MESSAGE>` delimiters and validated with Zod (`backend/src/schemas/extractionSchema.js`, schema `v1.0.0`).
- Includes configurable timeout (`12000ms`) and retry (`2` retries). If Gemini is unavailable, fails, or returns malformed output, the original citizen message is preserved, extraction status is marked `PENDING` or `FAILED`, `extracted` remains `null` (zero fabricated facts), and a retry option is presented.

### Extraction Schema (`v1.0.0`)
- `original_message`, `detected_language` (`Hindi | Bengali | Romanized Bengali | English | Mixed | Unknown`), `normalized_summary`, `incident_type`, `location` (`null` if missing), `people_affected`, `people_trapped`, `injured_count`, `vulnerable_people[]`, `medical_requirements[]`, `food_water_requirements[]`, `rescue_requirements[]`, `other_resources_required[]`, `urgency_indicators[]`, `extraction_confidence`, `missing_information[]`, `explanation`, `needs_human_verification`, `verification_reasons[]`, `suspicious`.

## 9. Prompt Engineering Structure

- Extraction prompts are isolated in `backend/src/prompts/extractionPrompt.js` (`PROMPT_VERSION = "2.0.0"`), separate from business logic for independent versioning.
- Agent prompts are versioned per agent in `backend/src/services/agents/`.

## 10. API Documentation

Base URLs: `/api/v1/messages`, `/api/v1/incidents`, & `/api/disaster`
- `POST /api/v1/messages/extract` — Extract structured emergency data from a single message (`{ message }`) or batch (`{ messages: [...] }`, max 50, rate-limited to 60 req/min). Automatically ranks valid extractions into the v1 Priority Queue.
- `GET /api/v1/messages/recent` — Recent extraction records (protected).
- `GET /api/v1/incidents/priority-queue` — Query ranked incidents with `priority`, `verification_status`, `location`, `search`, `sort_by`, `sort_dir`, `page`, and `limit`. Ordered by: (1) Priority (`CRITICAL > HIGH > MEDIUM > LOW`), (2) Risk-factor count & score, (3) Earlier `reported_at` timestamp (FIFO tie-breaker).
- `PATCH /api/v1/incidents/priority-queue/:incidentId/override` — Operator manual priority override (`{ new_priority, reason }`). Preserves `ai_generated_priority` and records an immutable audit entry.
- `POST /api/v1/incidents/duplicates/detect` — Scan active incidents for duplicate candidates (never auto-merges).
- `GET /api/v1/incidents/duplicates` & `GET /api/v1/incidents/duplicates/:candidateId` — List or inspect duplicate candidates and merge audit trail.
- `POST /api/v1/incidents/duplicates/:candidateId/confirm|reject|keep-both|request-info` — Operator-approved duplicate review actions (`confirm` enforces location safeguard and atomic rollback on failure).

### Duplicate Detection & Safe Merging (`backend/src/services/duplicateDetectionService.js`)
- **Strict Location Safeguard**: Never merges when location evidence is missing on either report (`LOCATION_EVIDENCE_INSUFFICIENT – Manual Review Required`) or conflicts (`NOT_DUPLICATE`).
- **Candidate Classifications**: `STRONG_DUPLICATE_CANDIDATE`, `POSSIBLE_DUPLICATE`, `LOCATION_EVIDENCE_INSUFFICIENT`, `HUMAN_REVIEW_REQUIRED`, `NOT_DUPLICATE`. Similarity scores (`0.0–1.0`) are heuristic indices, not calibrated probabilities.
- **Safe Merge**: Preserves primary incident, all original citizen messages (`source_reports`), secondary incident reference (`merged_into_incident_id`), locks duplicate resource allocation (`resource_allocation_locked`), never alters priority, flags conflicting counts for human review, and rolls back atomically on failure.
- `POST /api/v1/incidents/:incidentId/verify` — Human verification (`CONFIRM`, `EDIT`, `REJECT`, `REQUEST_MORE_INFORMATION`, `RESTORE`) across `PENDING_VERIFICATION`, `VERIFIED`, `REJECTED`, `NEEDS_MORE_INFORMATION`.
- `GET /api/v1/incidents/verification/audit` — Full verification audit trail.
- `GET /api/v1/resources` — List all 10 resource categories (`rescue_teams`, `medical_teams`, `ambulances`, `rescue_boats`, `food_supplies`, `drinking_water`, `temporary_shelters`, `medical_supplies`, `emergency_vehicles`, `other`) with `"Availability Unknown"` handling.
- `POST /api/v1/resources/recommend/:incidentId` — Generate `PROPOSED` resource recommendations (never auto-dispatched).
- `POST /api/v1/resources/recommendations/:recommendationId/approve|reject` — Operator approval/rejection of proposed resource assignments.
- `GET /api/disaster/state` — Live Control Room KPIs, priority queue, verification queue, resources, recommendations, verified map incidents, activity feed, system health.

### Priority Scoring Methodology & Thresholds (`backend/src/services/priorityEngine.js`)
- **Thresholds**: `CRITICAL` ($\ge 70$), `HIGH` ($45\text{–}69$), `MEDIUM` ($20\text{–}44$), `LOW` ($0\text{–}19$).
- **Configurable Weights**: `immediate_life_threat` (+35), `people_trapped` (+30), `injuries` (+25), `vulnerable_at_risk` (+15), `rescue_urgency` (+15), `medical_requirements` (+10), `food_water_requirements` (+10), `affected_people_moderate` (+8 for $\ge 5$ people, capped so crowd size alone never triggers `CRITICAL`).
- **Safeguards**: Missing values (`null`) neither penalize priority nor invent danger; `extraction_confidence` never lowers severity; `priority` and `verification_status` (`NEEDS_VERIFICATION` vs `VERIFIED`) remain strictly independent.
- `POST /api/disaster/report` — Submit a single citizen emergency message.
- `POST /api/disaster/bulk` — Submit bulk messages (Operator/Dispatcher/Admin).
- `POST /api/disaster/verify/:messageId` — Operator verification (`CONFIRM`, `EDIT`, `REJECT`).
- `POST /api/disaster/recommendations/:recommendationId/decision` — Operator approval (`APPROVE`, `REJECT`).
- `POST /api/disaster/simulation/start|pause|reset|step` — Control Simulate Night replay.
- `GET /api/disaster/evaluation` — Run Trust & AI evaluation on the labelled dataset.
- `GET /api/disaster/logs` — Inspect AI processing logs and prompt versions.

Existing ResQFlow endpoints (`/api/incidents`, `/api/ambulances`, `/api/hospitals`, `/api/dispatch`, `/api/scenario`, `/api/resqflow`) remain fully operational.

## 11. Local Installation Instructions

```bash
# 1. Install backend dependencies
cd backend && npm install

# 2. Install frontend dependencies
cd ../frontend && npm install

# 3. Run backend (port 5000)
cd ../backend && npm start

# 4. Run frontend (port 5173)
cd ../frontend && npm run dev
```

Open `http://localhost:5173/dashboard/control-room` for the Disaster Response Control Room.

## 12. Environment Configuration

Copy `backend/.env.example` to `backend/.env`:
- `PORT=5000`
- `MONGODB_URI=` (optional in dev; hybrid in-memory store works without MongoDB)
- `JWT_SECRET=` (required in production)
- `GEMINI_API_KEY=` (backend-only; never commit real keys)
- `GEMINI_MODEL=gemini-2.0-flash`

## 13. Testing Instructions

```bash
# Run all 7 backend test suites (automated tests use mocked Gemini responses; no paid API call required)
npm --prefix backend test

# Run only the v1 Gemini extraction test suite (mocked)
node backend/tests/gemini_extraction_v1.test.js

# Build frontend to verify bundle
npm --prefix frontend run build
```

> **Note on Mocked vs Live Gemini Tests:** Automated tests in `gemini_extraction_v1.test.js` use mocked `generateContent` responses so they run deterministically offline without consuming API quota. To test against the live Gemini API, set a valid `GEMINI_API_KEY` in `backend/.env`, start the server, and send a `POST /api/v1/messages/extract` request from the UI or `curl`.

## 14. Deployment Instructions

- Build frontend (`npm --prefix frontend run build`); `backend/server.js` automatically serves `frontend/dist` when present.
- Set `NODE_ENV=production`, `MONGODB_URI`, `JWT_SECRET`, and `GEMINI_API_KEY` in your hosting environment (Render, Docker, etc.).
- `docker-compose.yml`, `Dockerfile`, `render.yaml`, and `vercel.json` are included in the repository.

## 15. Security Considerations

- Backend-only Gemini API key handling with secret redaction in logs.
- Prompt injection detection and untrusted-input delimiter isolation.
- HTML/script stripping (`sanitizeText`) against XSS.
- Automatic phone and email PII masking (`maskPII`, `maskPhone`).
- Helmet security headers, CORS allowlisting, Express rate limiting, and JWT + RBAC (`protect`, `authorize`) on operator endpoints.

## 16. Known Limitations

- In-memory state is used when MongoDB is not running; restart clears non-persisted in-memory reports.
- Coordinates are plotted only for known verified locations unless an operator supplies or confirms coordinates.
- Browser speech-to-text relies on Web Speech API availability (`SpeechRecognition` / `webkitSpeechRecognition`).
