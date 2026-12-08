// Client-safe service contract (types only). The web app codes against `RecoveryService`; in mock mode it is backed
// by `createInMemoryRecoveryService` from `@never-lose-it/recovery-logic/server`, later by an HTTP client for a real
// server. Everything crossing this boundary is public-safe: private answers and staff-only evaluation never appear.
import type { BrowseOptions, BrowseResult, CheckpointSummary } from './inventory';
import type { NearbyCheckpoint, RouteCandidate, RouteOptions, RouteOrigin } from './navigation';
import type { FoundItemInput, LostReportInput } from './reporting';
import type { Failure, FoundItem, LostReport, MallRoute, Result } from './schema';
import type { PublicClaimView, ReviewPacket, SubmitOutcome, VerificationPrompt } from './verification';
import type { RecoveryTask, TaskStatus } from './tasks';
import type { RecoveryPlan } from './workflow';

/** Identifies a staff member. The mock only checks an allow-list; a real server MUST authenticate staff. */
export type StaffActor = { id: string };

export interface RecoveryService {
  /** Items at one checkpoint (public summaries). */
  getInventory(checkpointId: string, options?: BrowseOptions): Promise<BrowseResult>;
  /** Per-checkpoint counts for every checkpoint in the mall. */
  getInventorySummary(): Promise<CheckpointSummary[]>;
  getRoute(from: RouteOrigin, checkpointId: string, options?: RouteOptions): Promise<Result<MallRoute>>;
  getRouteOptions(from: RouteOrigin, checkpointId: string, options?: RouteOptions): Promise<RouteCandidate[]>;
  /** Checkpoints ordered by travel time from `from` (nearest first). */
  getNearestCheckpoints(from: RouteOrigin, limit?: number, options?: RouteOptions): Promise<NearbyCheckpoint[]>;

  submitLostReport(input: LostReportInput): Promise<Result<{ report: LostReport; plan: RecoveryPlan }, Failure[]>>;
  reportFoundItem(input: FoundItemInput): Promise<Result<{ item: FoundItem; warnings: string[] }, Failure[]>>;

  /** Begin private verification for an available item. Returns the questions (no answers). */
  startClaim(input: { itemId: string; claimantRef: string; reportId?: string }): Promise<Result<{ claim: PublicClaimView; prompts: VerificationPrompt[] }>>;
  submitClaimAnswers(input: { claimId: string; answers: Record<string, string> }): Promise<Result<{ claim: PublicClaimView; outcome: SubmitOutcome }>>;
  getClaim(claimId: string): Promise<Result<{ claim: PublicClaimView; prompts?: VerificationPrompt[] }>>;

  // Staff operations.
  listClaimsForReview(staff: StaffActor): Promise<Result<ReviewPacket[]>>;
  decideClaim(input: { claimId: string; staff: StaffActor; decision: 'approve' | 'reject'; note?: string }): Promise<Result<PublicClaimView>>;
  completeHandoff(input: { claimId: string; staff: StaffActor; idChecked: boolean; note?: string }): Promise<Result<PublicClaimView>>;

  /** Staff tasks are created automatically as claims progress (review-claim, then prepare-handoff). */
  listTasks(input: { staff: StaffActor; status?: TaskStatus; assigneeId?: string }): Promise<Result<RecoveryTask[]>>;
  /** Omit `assigneeId` to auto-assign the least-loaded staff member. */
  assignTask(input: { taskId: string; staff: StaffActor; assigneeId?: string }): Promise<Result<RecoveryTask>>;
  updateTask(input: { taskId: string; staff: StaffActor; status: Exclude<TaskStatus, 'open' | 'assigned'> }): Promise<Result<RecoveryTask>>;
}
