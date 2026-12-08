<div align="center">

# Never Lose It

**An indoor lost-and-found experience for shopping malls: find the place you lost something, see where the found item is waiting, get walked there across floors, and prove it is yours before you collect it.**

Software only. No beacons, no cameras, no tracking, no extra hardware.

![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178c6?logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React-19-61dafb?logo=react&logoColor=black)
![Three.js](https://img.shields.io/badge/Three.js-r176-000000?logo=threedotjs&logoColor=white)
![Gemini](https://img.shields.io/badge/Google%20Gemini-AI%20agents-8e75b2?logo=googlegemini&logoColor=white)
![Node](https://img.shields.io/badge/Node-%E2%89%A5%2022.18-5fa04e?logo=nodedotjs&logoColor=white)
![Tests](https://img.shields.io/badge/recovery%20engine%20tests-117%20passing%20with%20emulators-2ea44f)

<img src="docs/screenshots/explore-floor3.png" alt="Never Lose It: the interactive 3D map of Lexus Mall, Floor 3" width="100%">

</div>

---

## Contents

1. [What it is](#what-it-is)
2. [The visitor journey](#the-visitor-journey)
3. [A tour of the app](#a-tour-of-the-app)
4. [How it works](#how-it-works)
   - [System architecture](#system-architecture)
   - [Routing across floors](#routing-across-floors)
   - [The four AI agents](#the-four-ai-agents)
   - [Ownership verification and handoff](#ownership-verification-and-handoff)
   - [Data model](#data-model)
   - [Polygon floorplans](#polygon-floorplans)
   - [The 3D renderer and interiors](#the-3d-renderer-and-interiors)
5. [Getting started](#getting-started)
6. [HTTP API](#http-api)
7. [Repository layout](#repository-layout)
8. [Privacy, safety and honesty](#privacy-safety-and-honesty)
9. [Verification status and known limits](#verification-status-and-known-limits)
10. [Credits and licences](#credits-and-licences)

---

## What it is

[Open Never Lose It](https://neverloseit.web.app). Choose **Explore without signing in** for the mall and synthetic demo. The hosted recovery API depends on the project machine and HTTPS tunnel being online. [Deployment record](docs/firebase-setup.md)

Malls have lost-and-found desks, but nobody knows which one holds their phone, how to get there from where they are, or how the desk can be sure it hands the item to the right person. **Never Lose It** turns that into one guided flow on top of an interactive 3D map of a four-floor mall (the demo mall is the fictional **Lexus Mall**).

A visitor can:

- **Explore** the mall in 3D, switch floors, search any of its 48 stores, and see the 11 staffed recovery checkpoints.
- **Report** something lost (optionally with a photo) or something found, and let a small team of AI agents analyse the photo, rank candidate items, explain the evidence and recommend where to go.
- **Navigate** from the place they last had the item to the checkpoint holding it, with an animated route that changes floors by escalator, lift or stairs (with a step-free option).
- **Prove ownership** by answering private questions that only the owner could answer. The expected answers never leave the server.
- **Collect** the item after a member of staff reviews the claim and checks photo ID.

Staff get a **Recovery desk** to pick up tasks, review claims and complete handoffs. A **Layout studio** lets anyone edit the mall (floor outlines, store polygons, entrances, checkpoints, connectors) and the routing updates instantly.

> Lexus Mall is fictional. The guest demo uses synthetic data. Signed-in recovery uses Firebase Authentication and supports server-side Firestore persistence. See [Verification status and known limits](#verification-status-and-known-limits).

## The visitor journey

```mermaid
flowchart TD
    A([Lost something]) --> B[Open the map and pick<br/>the store where it was last seen]
    B --> C[Report it, with an optional photo]
    C --> D{Agents rank the<br/>items at checkpoints}
    D -->|Strong match| E[Ownership questions<br/>start automatically]
    D -->|Possible match| F[Review the candidates<br/>and start verification]
    D -->|No match yet| G[Staff search task created<br/>at the nearest checkpoint]
    E --> H[Follow the animated route<br/>to the checkpoint]
    F --> H
    H --> I[Staff review the answers<br/>and check photo ID]
    I -->|Approved| J([Item handed over])
    I -->|Rejected or locked| K([Item released<br/>back to inventory])
```

## A tour of the app

### Explore the mall in 3D

Every floor is a real polygon floorplan (not boxes on a grid). Pick a floor from the rail, search for a store, or tap a checkpoint. The camera can be isometric or top-down.

| Floor 3, isometric | Recovery points across all floors |
|:---:|:---:|
| <img src="docs/screenshots/explore-floor3.png" alt="Floor 3 in isometric view" width="100%"> | <img src="docs/screenshots/recovery-points.png" alt="Directory of recovery checkpoints grouped by floor" width="100%"> |

### Cross-floor routes

Pick a store and a checkpoint (or tap *Lost near Rare Rabbit?* for the built-in story) and the route plays floor by floor: walk to the escalator on Floor 3, switch to Floor 2, walk to the Central Atrium Recovery Hub. Routes never cut through a store.

| Floor 3: leave the store, head to the escalator | Floor 2: arrive at the checkpoint |
|:---:|:---:|
| <img src="docs/screenshots/route-floor3.png" alt="Animated route on Floor 3 towards the escalator" width="100%"> | <img src="docs/screenshots/route-floor2.png" alt="Route arriving at the Central Atrium Recovery Hub on Floor 2" width="100%"> |

### Browse what is waiting at a checkpoint

Each checkpoint shows its found items with category filters and search. Public listings only show what is safe to show; the details that prove ownership stay private.

<img src="docs/screenshots/checkpoint-items.png" alt="Checkpoint panel listing found items by category" width="100%">

### Report, match, explain

Reporting sends a multipart request to the recovery server. A run ID is opened first so the browser can stream **live agent events** while the agents work, then the ranked matches arrive with the evidence behind each score.

| Agents working (live event stream) | Ranked matches with reasons |
|:---:|:---:|
| <img src="docs/screenshots/agents-running.png" alt="Dialog showing the visual, matching and recovery agents running with a live event log" width="100%"> | <img src="docs/screenshots/match-results.png" alt="Ranked candidate items with the reasons each one matched" width="100%"> |

Every agent result is labelled with where it came from: `gemini` (a real model call), `rules` (deterministic code) or `mock` (offline stand-in or fallback after a failed call). The match screenshot above shows a fallback explanation, labelled **Demo AI (mock)**, which is exactly what the app does when a Gemini call fails.

### Ownership verification and the recovery desk

| Claimant: answer private questions | Staff: review and decide |
|:---:|:---:|
| <img src="docs/screenshots/ownership-verification.png" alt="Ownership verification dialog with three confidential questions" width="100%"> | <img src="docs/screenshots/staff-desk.png" alt="Recovery desk showing an open task and a claim awaiting review" width="100%"> |

The claimant sees only the questions and a remaining-attempts counter, never per-question feedback. Staff see per-question `match` / `no match` signals (never the expected answers) and decide whether to approve; the handoff itself requires confirming photo ID.

### Layout studio

An in-browser editor for the mall: drag store polygons and vertices, move entrance pins, place checkpoints and connectors, edit floor outlines, import and export JSON, and see the result in 3D beside the blueprint. Routing and validation re-run on every change.

<img src="docs/screenshots/layout-studio.png" alt="Layout studio with a 2D polygon blueprint, 3D preview and floor settings" width="100%">

### Interior spaces

Two venues open into their own interactive interiors. Visitors pick the exact seat or table where they last had the item, and the app shows the aisle to its search zone plus the nearest staff pickup points.

| IMAX cinema (select a seat) | Food court (select a table) |
|:---:|:---:|
| <img src="docs/screenshots/cinema.png" alt="3D IMAX auditorium with colour-coded seating zones" width="100%"> | <img src="docs/screenshots/food-court.png" alt="Overhead food court with numbered tables and four restaurants" width="100%"> |

### Floor 2 store interiors

Floor 2 (electronics, footwear, lifestyle and more) has fully furnished store interiors that respect every store's polygon, entrance and walkable aisle. Each of the 15 stores has its own colour identity, wall units, display islands, checkout counter and brand decal; the three recovery desks are detailed concierge desks.

<img src="docs/screenshots/floor2-interiors.png" alt="All fifteen Floor 2 stores with furnished interiors" width="100%">

| Samsung Galaxy Hub (electronics) | Crossword Books | Recovery hub concierge desk |
|:---:|:---:|:---:|
| <img src="docs/screenshots/floor2-samsung.png" alt="Samsung store cutaway with device stands, TV wall and checkout" width="100%"> | <img src="docs/screenshots/floor2-crossword.png" alt="Bookshop cutaway with bookcases and reading tables" width="100%"> | <img src="docs/screenshots/floor2-concierge-desk.png" alt="Concierge desk with marble top, sign board, monitor and laptop" width="100%"> |

### Responsive by default

The same app runs as a bottom-sheet experience on phones.

| Explore | Route |
|:---:|:---:|
| <img src="docs/screenshots/mobile-explore.png" alt="Mobile explore screen" width="260"> | <img src="docs/screenshots/mobile-route.png" alt="Mobile route sheet with journey summary" width="260"> |

---

## How it works

### System architecture

Three npm workspaces, one web app, and one small server. Spatial data is **input**: the recovery engine never imports the 3D package, and the renderer never fetches private inventory.

```mermaid
flowchart TB
    subgraph Browser["Browser"]
        direction TB
        WEB["03-web-app<br/>React 19 + Vite<br/>screens, forms, staff desk"]
        MALL["01-mall-3d<br/>React Three Fiber<br/>MallMap, builder, interiors"]
        WEB --> MALL
    end

    subgraph Client["Client-safe engine (shared by browser and server)"]
        ENG["02-recovery-logic<br/>pure TypeScript<br/>routing, inventory, matching,<br/>reporting, validation"]
    end

    subgraph Server["Recovery server :8787 (Node)"]
        direction TB
        API["HTTP API + SSE<br/>/api/..."]
        COORD["Recovery Coordinator"]
        AGENTS["Visual, Matching,<br/>Verification agents"]
        SVC["RecoveryService<br/>memory or Firestore repository<br/>including private records"]
        API --> COORD --> AGENTS
        COORD --> SVC
    end

    GEM[("Google Gemini API")]

    WEB -- "local /api proxy or configured HTTPS API" --> API
    WEB --> ENG
    MALL --> ENG
    AGENTS -- "server-side key only" --> GEM
    SVC --> ENG
```

Key properties:

- **Offline demo path.** Without a Gemini key (or with `AI_MODE=mock`) everything still works with deterministic stand-ins, and every result is labelled.
- **No secrets in the browser.** Gemini and Firebase Admin credentials stay on the server. The browser sends a Firebase ID token, and the API resolves the user's role.
- **Stable IDs.** Store, checkpoint and connector IDs are the same across floorplans, inventory and routing (48 stores, 11 checkpoints, 24 connectors in the demo mall).

### Routing across floors

The router builds a navigation graph from whichever `Mall` is on screen, so edited layouts route correctly too.

```mermaid
flowchart LR
    M["Mall layout<br/>(polygons, boundary,<br/>entrances, connectors)"] --> G["buildNavGraph<br/>nodes = inflated polygon vertices<br/>+ reflex corners of the floor outline"]
    G --> V["Visibility edges<br/>exact line-of-sight links,<br/>never through a store interior"]
    V --> X["Connector links<br/>escalator, lift, stairs<br/>between floors"]
    X --> R["findRoute(origin, checkpoint)<br/>shortest path by walking time"]
    R --> O["MallRoute<br/>segments per floor +<br/>transitions + instructions"]
```

- Stores keep a 0.4 m clearance and floor walls a 0.3 m margin; routes may touch a corner or run along a wall but never pass through a store.
- Adjacent stores can share walls; touching is fine, overlapping interiors are reported as warnings.
- `routeCandidates` returns **fastest**, **step-free** and **no-stairs** alternatives; `nearestCheckpoints` ranks staffed points by travel time across floors.
- Real output on the demo layout: Rare Rabbit (Floor 3) to the Central Atrium Recovery Hub (Floor 2) is about 31 m and 2 floors, "escalator down" included.

### The four AI agents

| Agent | Job | Source of truth |
|---|---|---|
| **Visual Intelligence** | Photo to category, colours, brand, material, a public description and private distinguishing details | Gemini (vision), validated and clipped |
| **Matching** | Ranks found items for a lost report. Gemini only **explains** the evidence; it never changes the score | Deterministic ranking (category, description, image, time, location) |
| **Verification** | Turns private details into ownership questions; expected answers never leave the server | Gemini + safe templates |
| **Recovery Coordinator** | Orchestrates the others on every report, recommends checkpoints, starts verification, creates staff tasks | Rules |

```mermaid
sequenceDiagram
    autonumber
    actor V as Visitor
    participant W as Web app
    participant S as Recovery server
    participant C as Coordinator
    participant A as Visual / Matching / Verification
    participant G as Gemini

    V->>W: Submit lost report (+ optional photo)
    W->>S: POST /api/runs (request a stream ticket)
    W->>S: GET /api/runs/{runId}/events (short-lived ticket)
    W->>S: POST /api/lost-reports (x-run-id)
    S->>C: Run recovery
    C->>A: Analyse photo
    A->>G: Vision request
    G-->>A: Category, colours, brand, ...
    C->>A: Rank candidates (rules)
    A->>G: Explain the evidence
    G-->>A: Explanations (or fall back to mock)
    S-->>W: SSE events: started, progress, completed, fallback
    C->>A: Start verification on a strong match
    S-->>W: CoordinatorResult: plan, routes, tasks, questions
```

How the Coordinator decides:

```mermaid
flowchart TD
    R([New lost report]) --> M[Rank every available item]
    M --> S{Best score}
    S -->|"0.75 or more AND claimantRef"| A[Start verification automatically<br/>item becomes pending]
    S -->|"0.50 to 0.75"| B[Show candidates:<br/>review and start verification]
    S -->|"below 0.50"| C[Create a search-for-item<br/>staff task at the nearest checkpoint]
    N([New found item]) --> O{Matches an<br/>open report?}
    O -->|yes| P[Create notify-reporter tasks]
    O -->|no| Q[Filed at the nearest checkpoint]
```

Every event and result carries `source: gemini | mock | rules`, and the overall `aiMode` is `live`, `mock`, `mixed` or `none`. When a model call fails the agent falls back to its mock output instead of breaking the flow, and the UI says so.

### Ownership verification and handoff

A found item has public fields (category, public description, checkpoint) and **private** fields (distinguishing details, expected answers, the uploaded photo) that the server protects. Expected answers can persist in Firestore. Uploaded photos use an expiring server-side vault.

```mermaid
stateDiagram-v2
    direction LR
    [*] --> challenge: claim started, item becomes pending
    challenge --> under_review: answers pass
    challenge --> challenge: wrong answer, attempts left
    challenge --> locked: attempts exhausted
    challenge --> expired: timeout
    under_review --> approved: staff approve
    under_review --> rejected: staff reject
    approved --> handed_over: ID checked at the desk
    locked --> [*]
    expired --> [*]
    rejected --> [*]
    handed_over --> [*]
```

- Wrong answers return only an attempts counter; there is no per-question feedback.
- Locked, expired, rejected and cancelled claims release the item back to `available`.
- Staff tasks are created automatically: `review-claim` when answers pass, then `prepare-handoff` once approved. They close themselves on handoff or reject and cancel on lock or expiry.
- A match score is **a suggestion, not proof of ownership**. The UI always shows the disclaimer, and final approval is a human decision.

### Data model

```mermaid
erDiagram
    MALL ||--|{ FLOOR : has
    FLOOR ||--o{ STORE : contains
    FLOOR ||--|{ CHECKPOINT : "staffed by"
    FLOOR ||--|{ CONNECTOR : has
    CONNECTOR }o--o{ CONNECTOR : "connectsTo"
    CHECKPOINT ||--o{ FOUND_ITEM : holds
    LOST_REPORT }o--|| STORE : "last seen near"
    LOST_REPORT ||--o{ MATCH : "ranked against"
    FOUND_ITEM ||--o{ MATCH : "candidate for"
    FOUND_ITEM ||--o{ CLAIM : "claimed via"
    CLAIM ||--o{ RECOVERY_TASK : creates

    STORE {
        string id
        string name
        point[] polygon "optional"
        point entrance "optional"
    }
    CHECKPOINT {
        string id
        string name
        point position
    }
    CONNECTOR {
        string kind "stairs, lift, escalator"
        boolean accessible
    }
    FOUND_ITEM {
        string status "available, pending, returned"
        string category "bags, phones, electronics, accessories, other"
    }
    CLAIM {
        string status "challenge, under-review, approved, handed-over"
    }
    RECOVERY_TASK {
        string kind "review-claim, prepare-handoff, search-for-item, notify-reporter"
    }
```

Coordinates are **floor-local metres** in the X/Z plane. The mall layout is data; no mesh coordinates are hard-coded into the app.

### Polygon floorplans

Stores and floors are true polygons, so L-shaped corners, angled food halls and shared walls all work. Three optional fields extend the original rectangle schema and old layouts keep working unchanged:

| Field | Meaning |
|---|---|
| `Store.polygon` | Footprint vertices in absolute floor coordinates; authoritative for collision and routing |
| `Floor.boundary` | Outer walkable outline (may be concave); routes never leave it |
| `Store.entrance` | Point on the walkable side of the entrance; routes from this store start here |

Bad data degrades instead of crashing: an unusable polygon falls back to the rectangle and adds a warning, and `validateMall` reports entrances inside stores, out-of-bounds checkpoints, unreachable entrances and more.

### The 3D renderer and interiors

`01-mall-3d` exposes `MallMap`, the layout builder, the cinema and the shared asset library. The renderer is progressive: an overview shows clean architectural plans, zooming reveals storefront detail, and selecting a store cuts away its walls to show the interior.

```mermaid
flowchart LR
    subgraph Floor2["Floor 2 interior module"]
        direction TB
        L["Layout engine<br/>pure TS, deterministic"] --> P["Props as data<br/>(box, cylinder, sphere, cone)"]
        P --> MG["Merged per store into<br/>3 meshes: opaque, glow, glass"]
        T["Route-traffic sampler<br/>uses the real router"] --> L
        AS["Shared Kenney GLB models<br/>fitted to real-world sizes"] --> MG
    end
    FL["Floor 2 polygons,<br/>entrances, checkpoints"] --> L
    MG --> SC["Selected-store cutaway<br/>(floor tint, low walls, doorway)"]
```

Highlights of the Floor 2 module (`01-mall-3d/src/interiors/floor-2/`):

- **Polygon-aware furniture:** an entry aisle from each store's entrance, wall units along edges, a counter beside the aisle, island displays on a clearance grid, and a walkability flood-fill that keeps at least 90% of every interior reachable.
- **Route-safe concourse props:** desks and lounge seating are placed using real router traffic so none of the 722 sampled Floor 2 route segments passes through a prop.
- **Cheap to render:** three merged meshes per store, shared materials, no dynamic lights, lazy layout build.
- **Shared assets with graceful fallback:** Kenney CC0 models are fitted to target sizes and tinted with each store's accent; a missing model falls back to a procedural prop.
- **Ten store archetypes, 28 item kinds** and a distinct colour identity for each of the 15 stores.

---

## Getting started

Use Node 22.18 or newer and npm. Run commands from the directory containing the root package-lock.json.

```sh
npm ci
npm run dev:demo
```

Open the loopback URL printed by Vite. The explicit demo mode works offline with synthetic inventory and tab-local reports. For server-backed demo reports, start the recovery API in a second terminal.

```sh
AUTH_MODE=demo PERSISTENCE=memory HOST=127.0.0.1 AI_MODE=mock npm run serve -w 02-recovery-logic
```

## Signed-in application

Choose **Explore without signing in** to try the mall and synthetic recovery flow. For saved reports and staff workflows, copy [the web environment template](03-web-app/.env.example) to 03-web-app/.env.local and supply the **public Firebase web app** configuration. Enable Email/Password sign-in and provision customer and staff accounts. Staff authorization belongs on the server. Use an authorized domain or localhost. The Vite proxy forwards local requests to RECOVERY_API_ORIGIN. For split-origin hosting, configure the HTTPS VITE_API_BASE_URL at build time and allow the frontend origin in the backend CORS settings.

```sh
npm run dev
```

The default entry restores the Firebase session or displays sign-in. Missing configuration displays a setup message. After configuring the [backend environment](02-recovery-logic/.env.example), start the signed-in API in a second terminal.

```sh
AUTH_MODE=firebase PERSISTENCE=firestore SEED_DEMO_DATA=false npm run serve -w 02-recovery-logic
```

This command uses the Firebase project and Admin credentials from the backend environment. To align a fresh backend with the approved Lexus layout, sign in as staff, open Studio, and choose **Publish current tab layout to recovery service**. [Firebase setup](docs/firebase-setup.md) Keep Admin credentials and Gemini keys on the backend. Serve production traffic over HTTPS.

## Verification

```sh
npm run typecheck
npm test --workspaces --if-present
npm run build
npm run build:demo
npx playwright install chromium
npm run test:browser -w 03-web-app
npm run test:recovery-browser -w 03-web-app
```

The two browser suites use the demo assets under 03-web-app/dist-demo. The default production build writes 03-web-app/dist. The first intercepts requests for offline navigation. The second starts an isolated memory-backed server and uses synthetic uploads. To test Firebase sign-in locally, start an Auth emulator for project demo-nli-web-test, then run `npm run test:auth-browser -w 03-web-app` with AUTH_TEST_PORT set to its port. Set FIRESTORE_TEST_PORT to the local Firestore emulator port to test persistence across restart. [Verification record](docs/evaluation/verification-results.md)

---

## HTTP API

All responses are `{ ok: true, value }` or `{ ok: false, error: { code, message, field? } }`. Uploads are multipart (`image`, JPEG/PNG/WebP/GIF, up to 6 MiB per image by default, checked by file signature).

| Method and path | Purpose |
|---|---|
| `GET /api/health` | Service, AI mode and model, staff auth mode |
| `GET /api/mall`, `PUT /api/mall` | Read the published mall when signed in. Staff can publish a validated replacement. |
| `GET /api/inventory/summary` | Per-checkpoint counts by category |
| `GET /api/checkpoints/:id/items` | Browse a checkpoint's found items (`category`, `q`, `sort`, `limit`, `offset`) |
| `POST /api/route`, `/api/route/options`, `/api/nearest` | Routing, route alternatives, nearest checkpoints |
| `POST /api/analyze-image` | Visual agent preview for a photo |
| `POST /api/lost-reports` | Run the coordinator for a lost report |
| `POST /api/found-items` | File a found item (staff only) |
| `POST /api/claims`, `/api/claims/:id/answers`, `GET /api/claims/:id` | Start a claim, submit answers, read status |
| `GET /api/runs/:runId/events` | Ticketed server-sent events for a run (replays past events) |
| `GET/POST /api/staff/...` | Claims for review, decisions, handoff, tasks, private photos (staff only) |

Full request and response shapes, the SSE protocol and the staff endpoints are documented in [`02-recovery-logic/README.md`](02-recovery-logic/README.md). Frontend wiring notes are in [`03-web-app/INTEGRATION.md`](03-web-app/INTEGRATION.md).

---

## Repository layout

```text
.
├── 01-mall-3d/            3D renderer (React Three Fiber)
│   └── src/
│       ├── scene/         MallMap scene: stores, checkpoints, connectors, routes, camera
│       ├── builder/       Layout studio (2D polygon editor + 3D preview, JSON import/export)
│       ├── cinema/        IMAX cinema interior
│       ├── interiors/     Floor 1, Floor 2, Floor 3, food court and shared props
│       ├── assets/        Shared Kenney CC0 GLB library and catalog
│       └── lexusMall.ts   The demo mall (4 floors, polygon floorplans)
├── 02-recovery-logic/     Pure-TypeScript engine + Node server
│   ├── src/               routing, inventory, matching, reporting, verification, service
│   ├── server/            HTTP API, SSE, Gemini client, the four agents
│   └── test/              Routing, agents, HTTP API, Auth and Firestore tests
├── 03-web-app/            Vite + React app: screens, reporting, staff desk, live integration
├── integration/           Shared mall fixtures and generator
└── docs/screenshots/      Images used in this README
```

The project was built by three parallel workstreams, one per folder. Each folder has an `AGENTS.md` describing its boundaries, and shared interfaces (types, IDs, props) are extended with optional fields rather than broken.

---

## Privacy, safety and honesty

- **Photos are private.** Uploaded photos are never served publicly (a photo can reveal the very details used as verification questions). Staff can access photos. The original uploader can access their own lost-item photo.
- **Private details stay on the server.** Distinguishing details and expected answers use server-only records. Public inventory and agent events omit expected answers.
- **Sensitive text is stripped.** Emails, phone numbers and serial numbers are removed from public descriptions; a generated question that contains its own answer is replaced by a safe template.
- **Clear labelling.** Every AI result says whether it came from Gemini, rules or a mock; the UI shows "Demo AI (mock)" whenever a stand-in was used.
- **Human in the loop.** A match is a suggestion. Collection needs private verification, staff review and an ID check.
- **When live, photos and descriptions go to Google's Gemini API.** Use synthetic demo data until that is acceptable for real visitors.
- **No tracking.** No beacons, no cameras and no location surveillance; the "last seen" location is chosen by the visitor on the map.

## Verification status and known limits

The [evaluation index](EVALUATION.md) maps the seven criteria to code and measured evidence. The [verification record](docs/evaluation/verification-results.md) covers workspace typechecks, production builds, the local synthetic recovery flow, Firebase emulator persistence across restart, and the browser and accessibility checks. The previous landing SVG map scan returned zero axe violations in the tested state. This manual review produced no fresh test or build results.

Lexus Mall is a fictional layout. Verify uploaded data and role assignment in a controlled environment. Gemini can fall back to labelled mock results if a model request fails. The release handoff records current cloud infrastructure and deployment status. [Known limits](docs/evaluation/remaining-issues.md) · [Firebase setup](docs/firebase-setup.md)

## Credits and licences

- **3D models:** [Kenney](https://kenney.nl) Furniture Kit, Mini Market and Nature Kit, released under CC0 1.0. The licence texts are in `01-mall-3d/src/assets/licenses/`.
- **Built with:** React, Vite, Three.js, React Three Fiber and drei, TypeScript, and the Google Gemini API (`@google/genai`).
