// Start the recovery API:  npm run serve -w @never-lose-it/recovery-logic
import { demoItems, demoMall } from '../src/demo-data';
import { demoPrivateRecords } from '../src/demo-private';
import { createInMemoryRecoveryService } from '../src/service';
import { createCoordinator } from './coordinator';
import { createEventHub } from './events';
import { createGeminiClient } from './gemini';
import { createApiServer } from './http';

const env = process.env;
const client = createGeminiClient(env);
const hub = createEventHub();
// Demo data: replace the mall at runtime with PUT /api/mall (the frontend sends lexusMall).
const svc = createInMemoryRecoveryService({ mall: demoMall, items: demoItems, privateRecords: demoPrivateRecords, staffIds: (env.STAFF_IDS ?? 'staff-demo,staff-2').split(',').map(s => s.trim()).filter(Boolean) });
const server = createApiServer({ svc, coordinator: createCoordinator({ svc, hub, client }), hub, client, env });

const port = Number(env.PORT) || 8787;
server.listen(port, env.HOST ?? '127.0.0.1', () => {
  console.log(`Recovery API on http://${env.HOST ?? '127.0.0.1'}:${port}`);
  console.log(client ? `AI: LIVE Gemini (${client.model})` : `AI: MOCK mode (${env.AI_MODE === 'mock' ? 'AI_MODE=mock' : 'no GEMINI_API_KEY'}). Demo data only.`);
  console.log(env.STAFF_TOKEN ? 'Staff routes: bearer token required.' : 'Staff routes: OPEN demo auth (set STAFF_TOKEN for a shared secret).');
});
