# Remaining issues by owner

| Owner | Action | Acceptance evidence |
|---|---|---|
| Hosting and project owner | Keep the local production API and HTTPS tunnel online during judging. Deploy the verified frontend bundle to Firebase Hosting. | Public guest entry and an authenticated customer recovery check. [Release handoff](../firebase-setup.md) |
| Hosting and project owner | Keep the local production API and HTTPS tunnel online during judging. Deploy the verified frontend bundle to Firebase Hosting. | Public guest entry and an authenticated customer recovery check. [Release handoff](../firebase-setup.md) |
| Backend | Multi-instance deployment: rate limits, the private-photo vault and run ownership are per process; photos are not persisted. | A shared limiter and object storage if more than one instance runs. [Limits](../../02-recovery-logic/server/limits.ts) |
| 3D | Measure hardware mobile frame time and verify wider assistive-technology scenarios. | Real-device results and observations covering dialogs, specialised interiors and route playback. [Measurement scope](verification-results.md) |
