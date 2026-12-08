<div align="center">

# Never Lose It

**Lost something at the mall? Tell us what it looks like. We find which lost-property desk has it, walk you there, and make sure it goes back to the right person.**

No beacons, no cameras, no tracking. Just a phone and a map.

![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178c6?logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React-19-61dafb?logo=react&logoColor=black)
![Three.js](https://img.shields.io/badge/Three.js-r176-000000?logo=threedotjs&logoColor=white)
![Gemini](https://img.shields.io/badge/Google%20Gemini-vision%20%2B%20reasoning-8e75b2?logo=googlegemini&logoColor=white)
![Firebase](https://img.shields.io/badge/Firebase-Auth%20%C2%B7%20Firestore%20%C2%B7%20Hosting-ffca28?logo=firebase&logoColor=black)
![Tests](https://img.shields.io/badge/backend%20tests-117%20passing-2ea44f)

**[Open the app → neverloseit.web.app](https://neverloseit.web.app)**

<img src="docs/screenshots/explore-floor3.png" alt="The 3D map of Lexus Mall, Floor 3, with lost-property desks marked" width="100%">

</div>

---

## Contents

1. [The problem](#the-problem)
2. [What it does](#what-it-does)
3. [Try it](#try-it)
4. [A look around](#a-look-around)
5. [Keeping people and their things safe](#keeping-people-and-their-things-safe)
6. [Made for everyone](#made-for-everyone)
7. [Light enough for an ordinary phone](#light-enough-for-an-ordinary-phone)
8. [Built on Google](#built-on-google)
9. [How it works](#how-it-works)
10. [How the code is organised](#how-the-code-is-organised)
11. [How we check it works](#how-we-check-it-works)
12. [Run it yourself](#run-it-yourself)
13. [HTTP API](#http-api)
14. [What it does not do yet](#what-it-does-not-do-yet)
15. [Credits](#credits)

---

## The problem

Big malls have several lost-property desks spread over several floors. When you lose your phone you don't know which desk has it, how to get there, or how the desk will know it's really yours. Staff, on their side, have no easy way to match a worried visitor's description with the shelf of found items in front of them.

## What it does

Never Lose It turns that into one short, guided flow on top of a 3D map of the mall (the demo uses a fictional four-floor mall, **Lexus Mall**).

1. **Tell us what you lost.** Add a photo and a sentence, and pick where you last had it.
2. **We look for it.** Gemini reads the photo ("a black smartphone with a red sticker"). The app then compares your report with every found item at every desk, and tells you which one is most likely yours and why.
3. **Prove it's yours.** You answer a couple of private questions that only the owner could answer. The right answers never leave the server.
4. **Walk there.** An animated route takes you from where you are to the right desk, across floors by escalator, lift or stairs. There is a step-free option.
5. **Collect it.** A member of staff checks the claim and your photo ID, and hands it over.

Staff get a **recovery desk** to log found items, review claims and complete handovers. A **layout studio** lets a mall redraw its floors, shops and desks, and routing updates straight away, so the same app can be used in a different mall.

```mermaid
flowchart TD
    A([Lost something]) --> B[Pick where you last had it]
    B --> C[Report it, with a photo if you have one]
    C --> D{Search every desk}
    D -->|Strong match| E[Private questions start]
    D -->|Possible match| F[Look at the matches,<br/>pick the one that is yours]
    D -->|Nothing yet| G[Staff are asked to keep looking]
    E --> H[Follow the route to the desk]
    F --> H
    H --> I[Staff check the answers and photo ID]
    I -->|Approved| J([Item handed back])
    I -->|Not approved| K([Item stays at the desk])
```

## Try it

**[neverloseit.web.app](https://neverloseit.web.app)**

- **Explore without signing in** to walk around the mall, open the cinema and food court, and play the built-in "lost near Rare Rabbit" route. This mode uses made-up items and works even if the server is offline.
- **Sign in** to file a real report, see live photo analysis, get matches, answer the ownership questions and receive notifications. Reports and claims are saved, so they are still there after you reload or come back later.

The recovery server for the hosted app runs on the project machine behind an HTTPS tunnel. If it is offline, the app says so instead of pretending.

<img src="docs/screenshots/sign-in.png" alt="Sign-in screen explaining the three steps: describe it, we search every desk, prove it is yours and walk there" width="100%">

## A look around

### Explore the mall

Each floor is drawn from real outlines, not boxes on a grid. Pick a floor, search for a shop, or tap a desk to see what is waiting there.

| Floor 3 | Lost-property desks on every floor |
|:---:|:---:|
| <img src="docs/screenshots/explore-floor3.png" alt="Floor 3 in 3D" width="100%"> | <img src="docs/screenshots/recovery-points.png" alt="List of lost-property desks grouped by floor" width="100%"> |

### Search and results

While the search runs you see what is happening in plain words. The result leads with the item most likely to be yours, where it is waiting, and the reasons. Every AI result says whether it came from Gemini or from the offline fallback.

| While searching | The result |
|:---:|:---:|
| <img src="docs/screenshots/agents-running.png" alt="Report form showing 'Looking at your photo…' while the search runs" width="100%"> | <img src="docs/screenshots/match-results.png" alt="Result marked 'Most likely yours': black smartphone waiting at Central Atrium Recovery Hub, Floor 2, with the reasons" width="100%"> |

### Routes across floors

The route plays floor by floor: leave the shop, take the escalator, arrive at the desk. Routes follow the corridors and never cut through a shop.

| Floor 3: to the escalator | Floor 2: arrive at the desk |
|:---:|:---:|
| <img src="docs/screenshots/route-floor3.png" alt="Route on Floor 3 heading to the escalator" width="100%"> | <img src="docs/screenshots/route-floor2.png" alt="Route arriving at the Central Atrium Recovery Hub on Floor 2" width="100%"> |

### Proving it's yours, and the staff side

| Visitor: private questions | Staff: review and hand over |
|:---:|:---:|
| <img src="docs/screenshots/ownership-verification.png" alt="Ownership questions" width="100%"> | <img src="docs/screenshots/staff-desk.png" alt="Recovery desk with a task and a claim to review" width="100%"> |

The visitor only sees the questions and how many tries are left, never which answer was wrong. Staff see whether each answer matched, but never the answers themselves, and must confirm they checked photo ID before handing anything over.

### Inside the cinema and food court

Some places need more detail than "Floor 4". In the IMAX cinema you pick your exact seat; in the food court, your table. The app shows the aisle to that area's lost-property point.

| IMAX cinema | Food court |
|:---:|:---:|
| <img src="docs/screenshots/cinema.png" alt="3D IMAX cinema with seating zones and four lost-property points" width="100%"> | <img src="docs/screenshots/food-court.png" alt="Food court with numbered tables and restaurants" width="100%"> |

### Layout studio and phones

| Layout studio | On a phone |
|:---:|:---:|
| <img src="docs/screenshots/layout-studio.png" alt="Layout studio: 2D floor editor with a 3D preview" width="100%"> | <img src="docs/screenshots/mobile-explore.png" alt="The app on a phone" width="260"> |

---

## Keeping people and their things safe

A lost-and-found app holds exactly what a thief would want: a list of valuables and the answers that prove who owns them. So the rule throughout is that the server decides, and private things stay on the server.

**Who you are and what you can see**
- Sign-in uses Firebase Authentication. The server checks the sign-in token on every request and works out your role itself. Nobody can make themselves staff from the browser.
- You only see your own reports, claims, notifications and photos. Ask for someone else's and the server answers "not found", so it doesn't even confirm they exist.
- Staff-only actions (logging found items, approving claims, handing items over, changing the mall layout) are refused for everyone else.
- The database is closed to direct access from browsers. All reads and writes go through the server, which applies the rules above.

**Private details**
- The details that prove ownership (a sticker, a lock-screen photo, the last digits of a serial number) and their expected answers are stored server-side only. Public listings and live progress messages never include them.
- Uploaded photos are never shown publicly, because a photo can give away the very details used in the questions. Only staff and the person who uploaded it can open it, and the server deletes it after a set time.
- Phone numbers, emails and serial numbers are removed from public descriptions. If a generated question would give away its own answer, it is replaced with a safe one.
- Wrong answers only reduce a counter. After too many tries the claim locks and the item goes back on the shelf.

**Abuse and bad input**
- Uploads are checked by their real file contents, not just the name, and capped at 6 MB.
- Every route has a request limit. AI calls have their own hourly budget, so nobody can run up costs or flood the service.
- Each live progress stream needs a short-lived ticket tied to the person who started the search.

**The website itself**
- The hosted site sends a strict content security policy, refuses to be shown inside other sites, and only talks to the recovery server and Google's sign-in service.
- The recovery server only accepts browser requests from the app's own web addresses.
- The Gemini key and the Firebase admin credentials live only on the server. Nothing secret is shipped to the browser or committed to the repository.

**People stay in charge**
A match is a suggestion, not proof, and the app says so every time. An item only goes back after private questions, a staff decision and an ID check.

## Made for everyone

Someone who has just lost their phone may be stressed, in a hurry, on a small screen, or using a screen reader. The app is designed with that in mind.

- **Works with a keyboard and screen readers.** Buttons and controls have clear labels. Dialogs move focus in and give it back when they close. Escape closes things. Search progress is announced as it happens.
- **A list way in to the 3D views.** Desks, shops and cinema seats can all be chosen from a list as well as by tapping the 3D view. In the cinema you can pick row E, seat 10 from a simple menu.
- **Step-free routes.** Ask for a route without stairs or escalators and the app uses lifts.
- **Readable text.** Text in panels and menus is at least 12px, and grey text is checked to stand out clearly against the dark background.
- **Calmer motion.** If your device asks for reduced motion, the app tones down animation.
- **Phones first.** On small screens the side panel becomes a bottom sheet you can drag, with large tap targets.
- **Works without 3D.** If a device can't show 3D graphics, the app falls back to a flat 2D map instead of a blank screen.
- **Plain words.** Search progress reads "Looking at your photo…", not log output. Technical detail is still there for anyone who wants it, folded away.

## Light enough for an ordinary phone

- The cinema, food court and layout studio only load when you open them.
- Most of the mall is built from simple shapes in code rather than heavy 3D files, and the few 3D models are shared and reused. Each shop's interior is merged into a few meshes so the phone has less to draw.
- Files that never change are cached by the browser for a year. The page itself always checks for the latest version.
- The server answers from small, bounded queries and pages through long lists instead of loading everything.
- Gemini is only asked for what it is good at: reading the photo and explaining a match in words. The ranking itself is plain code, which is fast, free and gives the same answer every time.
- If Gemini is busy, the app retries once, then tries a lighter backup model, then falls back to a clearly labelled offline result, so a report never just hangs.

## Built on Google

| Service | What it does here |
|---|---|
| **Gemini API** (`gemini-3.5-flash`, backup `gemini-3.5-flash-lite`) | Reads the photo (type of item, colours, brand, material, small identifying details); explains in plain words why a found item matches; drafts the private ownership questions |
| **Firebase Authentication** | Email and password sign-in for visitors and staff; the server checks every token and reads staff roles from it |
| **Cloud Firestore** | Saves reports, found items, claims and their history, staff tasks, notifications and the published mall layout |
| **Firebase Hosting** | Serves the app at [neverloseit.web.app](https://neverloseit.web.app) over HTTPS with security headers and long-term caching |
| **Firebase Emulator Suite** | Runs Authentication and Firestore locally so the tests can sign in and save data without touching real data |

All of this runs on Firebase's free plan.

---

## How it works

### The big picture

The project is three parts that fit together: the 3D mall, the recovery engine and server, and the web app.

```mermaid
flowchart TB
    subgraph Browser["In the browser"]
        WEB["Web app<br/>React + Vite"]
        MALL["3D mall<br/>React Three Fiber"]
        WEB --> MALL
    end

    subgraph Shared["Shared recovery engine (plain TypeScript)"]
        ENG["Routing, matching,<br/>inventory, checks"]
    end

    subgraph Server["Recovery server (Node)"]
        API["HTTP API +<br/>live progress stream"]
        COORD["Coordinator"]
        AGENTS["Photo, matching and<br/>question agents"]
        STORE["Saved data<br/>(Firestore, or memory for tests)"]
        API --> COORD --> AGENTS
        COORD --> STORE
    end

    WEB -- "HTTPS + Firebase sign-in token" --> API
    WEB --> ENG
    MALL --> ENG
    AGENTS -- "server-side key only" --> GEM[("Gemini API")]
    API -- "checks tokens" --> AUTH[("Firebase Auth")]
    STORE --> FS[("Cloud Firestore")]
```

The mall layout is just data. The engine never depends on the 3D code, and the 3D code never sees private inventory.

### What happens when you report something

```mermaid
sequenceDiagram
    autonumber
    actor V as Visitor
    participant W as Web app
    participant S as Recovery server
    participant G as Gemini

    V->>W: Photo + description
    W->>S: Ask for a progress ticket
    W->>S: Open the live progress stream
    W->>S: Send the report
    S->>G: What is in this photo?
    G-->>S: Black smartphone, red sticker...
    S->>S: Rank every found item (plain code)
    S->>G: Explain the top matches in plain words
    G-->>S: Explanations
    S-->>W: Progress as it happens
    S-->>W: Best matches, the desk, the route, the questions
```

Four small agents share the work:

| Agent | Job | How |
|---|---|---|
| **Photo** | Turns the photo into a category, colours, brand and private details | Gemini vision, with the answer checked and trimmed |
| **Matching** | Ranks found items by category, description, photo, time and place | Plain code; Gemini only explains the ranking, it never changes it |
| **Questions** | Turns private details into ownership questions | Gemini, with safe templates as backup |
| **Coordinator** | Runs the others, picks the desk, starts the questions, creates staff tasks | Plain rules |

How the coordinator decides what to do next:

```mermaid
flowchart TD
    R([New lost report]) --> M[Rank every available item]
    M --> S{Best score}
    S -->|"0.75 or more"| A[Start the private questions]
    S -->|"0.50 to 0.75"| B[Show the matches,<br/>visitor picks one]
    S -->|"below 0.50"| C[Ask staff to search<br/>at the nearest desk]
```

### Proving ownership

```mermaid
stateDiagram-v2
    direction LR
    [*] --> questions: claim started, item put on hold
    questions --> staff_review: answers pass
    questions --> questions: wrong answer, tries left
    questions --> locked: no tries left
    questions --> expired: took too long
    staff_review --> approved: staff approve
    staff_review --> rejected: staff reject
    approved --> handed_over: photo ID checked
    locked --> [*]
    expired --> [*]
    rejected --> [*]
    handed_over --> [*]
```

If a claim locks, expires or is rejected, the item goes straight back to "available". Staff tasks open and close themselves as the claim moves along.

### Routing

The route finder builds a walking map from whatever layout is on screen, so an edited mall routes correctly straight away.

```mermaid
flowchart LR
    M["Mall layout<br/>shop outlines, floor outline,<br/>entrances, escalators, lifts"] --> G["Walking map<br/>corners you can walk around"]
    G --> V["Straight-line links that<br/>never pass through a shop"]
    V --> X["Links between floors<br/>escalator, lift, stairs"]
    X --> R["Shortest walk to the desk"]
    R --> O["Route per floor,<br/>with step-by-step directions"]
```

Routes keep a little distance from shop walls and never leave the floor. You can ask for the fastest route, a step-free route or a route without stairs. If the layout has a problem (an entrance inside a shop, a desk outside the building), the app reports it instead of crashing.

---

## How the code is organised

```text
.
├── 01-mall-3d/            The 3D mall: floors, shops, desks, routes, cinema, food court, layout studio
├── 02-recovery-logic/     The recovery engine (plain TypeScript) and the Node server
│   ├── src/               routing, matching, inventory, ownership checks, storage interface
│   ├── server/            HTTP API, sign-in checks, request limits, Gemini, the agents, Firestore
│   ├── scripts/           account setup, demo reset, Gemini check
│   └── test/              unit, HTTP, security and emulator tests
├── 03-web-app/            The app people use: screens, forms, staff desk, connection to the server
├── integration/           Shared mall layouts used by tests
└── docs/                  Setup notes, evidence and screenshots
```

A few habits that keep it easy to work on:

- **TypeScript everywhere**, with strict type checking turned on for all three parts.
- **Clear boundaries.** The engine has no idea how it is drawn or stored. Storage sits behind one small interface with two versions: Firestore for the real app, memory for fast tests. Both run the same recovery code.
- **One shape for every answer.** The API always returns `{ ok: true, value }` or `{ ok: false, error: { code, message } }`, so errors are easy to handle and show.
- **Stable IDs** for shops, desks and connectors, shared by the map, the inventory and the routes.
- **Formatted code.** The web app follows a checked-in Prettier configuration.
- **Bad data doesn't crash.** A broken shop outline falls back to a rectangle, and the layout checker lists what is wrong.

## How we check it works

```sh
npm run typecheck                               # all three parts
npm test -w 02-recovery-logic                   # 112 backend tests
npm run test:emulators -w 02-recovery-logic     # 117: adds real sign-in and saving on the Firebase emulators
npm test -w 03-web-app                          # 15 web app tests
npm run test:browser -w 03-web-app              # browser run: navigation
npm run test:recovery-browser -w 03-web-app     # browser run: report → match → questions → staff → handover
```

What the tests cover:

- **Routing:** routes never pass through shops, cross floors correctly, offer step-free options, and handle odd layouts.
- **Matching and the agents:** ranking, fallbacks when Gemini fails, and the labels that say where each result came from.
- **Security:** sign-in required where it should be, forged identities refused, one visitor unable to read another's claim or photo, staff-only actions blocked for others, upload limits, request limits and the AI budget.
- **Saving:** claims, history and notifications survive a server restart, on the Firestore emulator as well as in memory.
- **The whole journey in a real browser:** a guest run, and a signed-in customer and staff run on the emulators, from upload through to handover.

The hosted app was also checked end to end against the live Firebase project, using made-up data only: sign-in, a photo analysed by Gemini, matching, the questions, staff approval, handover, and everything still there after a server restart. Details are in the [verification record](docs/evaluation/verification-results.md).

## Run it yourself

You need Node 22.18 or newer.

**Quick look (no accounts, works offline):**

```sh
npm ci
npm run dev:demo
```

**With the local server** (made-up data, mock AI), in a second terminal:

```sh
AUTH_MODE=demo PERSISTENCE=memory HOST=127.0.0.1 AI_MODE=mock npm run serve -w 02-recovery-logic
```

**Signed-in version:** copy [`03-web-app/.env.example`](03-web-app/.env.example) to `03-web-app/.env.local` and add your Firebase web app settings. Copy [`02-recovery-logic/.env.example`](02-recovery-logic/.env.example) to `02-recovery-logic/.env` and add your Gemini key. Then:

```sh
npm run dev                                                                    # web app
AUTH_MODE=firebase PERSISTENCE=firestore npm run serve -w 02-recovery-logic    # server
```

Demo mode refuses to start in production, so it can't be switched on by accident. Full setup, including staff accounts and deployment, is in [Firebase setup](docs/firebase-setup.md).

## HTTP API

| Method and path | What it does |
|---|---|
| `GET /api/health` | Is the server up, and is AI live or mock |
| `GET /api/me`, `/api/me/reports`, `/api/me/notifications` | Your account, your reports, your notifications |
| `GET /api/mall` · `PUT /api/mall` | Read the mall layout · publish a new one (staff) |
| `GET /api/checkpoints/:id/items` | Items waiting at a desk (filter, search, pages) |
| `POST /api/route`, `/api/route/options`, `/api/nearest` | Routes, route choices, nearest desks |
| `POST /api/lost-reports` | Report something lost and run the search |
| `POST /api/found-items` | Log a found item (staff) |
| `POST /api/claims` · `/api/claims/:id/answers` · `GET /api/claims/:id` | Start a claim · answer the questions · check its status |
| `POST /api/runs` · `GET /api/runs/:id/events` | Get a ticket · follow the search live |
| `/api/staff/...` | Review claims, decide, hand over, tasks, private photos (staff) |

Full details are in [`02-recovery-logic/README.md`](02-recovery-logic/README.md).

## What it does not do yet

- Lexus Mall is made up, and the demo items are invented.
- Notifications appear inside the app. Email, SMS and push are not sent.
- The hosted recovery server runs on one machine. Running several copies would need a shared store for request limits and photos.
- When live, photos and descriptions are sent to Google's Gemini API, so use made-up data until that is acceptable for real visitors.

More in [known limits](docs/evaluation/remaining-issues.md).

## Credits

- **3D models:** [Kenney](https://kenney.nl) Furniture Kit, Mini Market and Nature Kit (CC0 1.0). Licence texts are in `01-mall-3d/src/assets/licenses/`.
- **Built with:** React, Vite, Three.js, React Three Fiber and drei, TypeScript, Node, Firebase and the Google Gemini API (`@google/genai`).
