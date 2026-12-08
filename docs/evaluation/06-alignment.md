# Problem alignment

How does a report lead to a plausible match, private verification and recovery?

| Requirement | Implementation and evidence |
|---|---|
|Lost and found intake with photos and descriptions| Multipart handlers accept text and images. visualAgent extracts structured evidence or uses an explicitly labelled fallback. [02-recovery-logic/server/http.ts](../../02-recovery-logic/server/http.ts) and [02-recovery-logic/server/agents.ts](../../02-recovery-logic/server/agents.ts) |
|Time, place and autonomous matching| scoreMatch weighs category, text, image, time and location. rankMatches orders candidates. Missing signals are excluded from the denominator. [02-recovery-logic/src/matching.ts](../../02-recovery-logic/src/matching.ts) |
|Private questions and ownership review| verificationAgent prepares questions, evaluateAnswers checks responses, and staff approve and record handoff. [02-recovery-logic/src/verification.ts](../../02-recovery-logic/src/verification.ts) |
|Notify and coordinate| createCoordinator publishes run events and can open a search task. Staff can assign work and advance its status. The app displays candidates in-session. The signed-in user can reload and mark a persisted in-app notification as read. Email, SMS and push delivery remain outside this workflow. [02-recovery-logic/server/coordinator.ts](../../02-recovery-logic/server/coordinator.ts) and [02-recovery-logic/src/tasks.ts](../../02-recovery-logic/src/tasks.ts) |
|Spatial recovery| buildNavGraph connects walkable polygons and floor connectors. computeCinemaAisleRoute and getFoodCourtRoute distinguish seats and tables. [02-recovery-logic/src/navigation.ts](../../02-recovery-logic/src/navigation.ts), [01-mall-3d/src/cinema/layout.ts](../../01-mall-3d/src/cinema/layout.ts) and [01-mall-3d/src/interiors/food-court/layout.ts](../../01-mall-3d/src/interiors/food-court/layout.ts) |
|Reuse at another mall| MallLayoutBuilder imports and exports geometry. Floor-specific interior components consume store geometry and presets. [01-mall-3d/src/builder/MallLayoutBuilder.tsx](../../01-mall-3d/src/builder/MallLayoutBuilder.tsx) and [01-mall-3d/src/interiors/floor-1/Floor1Interiors.tsx](../../01-mall-3d/src/interiors/floor-1/Floor1Interiors.tsx) |

The service test exercises report → candidate → route → approval → handoff in memory. The browser test checked durable in-app notifications and reports after a backend restart on the Firestore emulator. The live image analysis fell back during this audit. [02-recovery-logic/test/service.test.ts](../../02-recovery-logic/test/service.test.ts)
