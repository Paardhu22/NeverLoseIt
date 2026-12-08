// Types for the AI agent layer, shared with the frontend (types only; the agents themselves run on the server).
//
// `source` always says where a result came from, so the UI can label it honestly:
//   'gemini' = a live call to Google's Gemini API succeeded
//   'mock'   = offline stand-in (no API key, AI_MODE=mock, or the live call failed and we fell back)
//   'rules'  = deterministic code, no AI (e.g. the ranking algorithm, routing)
import type { NearbyCheckpoint } from './navigation';
import type { Category, FoundItem, LostReport } from './schema';
import type { RecoveryTask } from './tasks';
import type { PublicClaimView, VerificationPrompt } from './verification';
import type { RecoveryPlan } from './workflow';

export type AgentName = 'coordinator' | 'visual' | 'matching' | 'verification';
export type AgentSource = 'gemini' | 'mock' | 'rules';
export type AgentEventType = 'started' | 'progress' | 'completed' | 'fallback' | 'failed';

/** One step of agent activity. `data` is public-safe: counts and ids only, never answers or private features. */
export type AgentEvent = {
  seq: number;
  runId: string;
  at: string;
  agent: AgentName;
  type: AgentEventType;
  source: AgentSource;
  message: string;
  data?: Record<string, unknown>;
};

/** Public-safe result of the Visual Intelligence Agent. Distinctive (private) features are NOT included. */
export type VisualAnalysis = {
  source: 'gemini' | 'mock';
  model?: string;
  category: Category;
  objectType: string;
  colors: string[];
  brand?: string;
  material?: string;
  publicDescription: string;
  /** 0..1. Mock results are capped low. */
  confidence: number;
  /** How many private distinguishing details were captured (the details themselves stay on the server). */
  distinctiveFeatureCount: number;
};

export type MatchExplanation = {
  itemId: string;
  source: 'gemini' | 'mock';
  summary: string;
  strongestEvidence: string[];
  concerns: string[];
};

/** 'live' = every AI step used Gemini; 'mock' = none did; 'mixed' = some fell back. 'none' = no AI step ran. */
export type AiMode = 'live' | 'mock' | 'mixed' | 'none';

export type CoordinatorResult = {
  runId: string;
  aiMode: AiMode;
  /** Full event log of this run (also streamed live over SSE). */
  events: AgentEvent[];
  report?: LostReport;
  item?: FoundItem;
  visual?: VisualAnalysis;
  /** Ranked candidates with routes (lost reports). */
  plan?: RecoveryPlan;
  explanations: MatchExplanation[];
  /** Where to go / look first, nearest by travel time. */
  recommendedCheckpoints: NearbyCheckpoint[];
  /** Present when a high-confidence match started the verification workflow. Questions only: no answers. */
  verification?: { claim: PublicClaimView; prompts: VerificationPrompt[] };
  /** Lost reports a newly found item may belong to (found flow). */
  potentialOwners: { reportId: string; score: number; confidence: string }[];
  /** Staff tasks created by this run. */
  tasks: RecoveryTask[];
  warnings: string[];
};
