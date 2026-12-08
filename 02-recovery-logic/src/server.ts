// SERVER-SIDE entry point: "@never-lose-it/recovery-logic/server".
// Everything in the client-safe root entry, plus private verification, adapters and the in-memory service.
// Never import this from code that ships to a browser with REAL data. The mock service and demoPrivateRecords are
// acceptable in a browser bundle only because they hold clearly labelled fake data (demo mode).
export * from './index';
export { demoPrivateRecords } from './demo-private';
export { mockImageAnalyzer, withFallback } from './adapters';
export type { ImageAnalyzer, ImageInput } from './adapters';
export { createInMemoryRecoveryService } from './service';
export type { InMemoryRecoveryService, InMemoryServiceConfig } from './service';
export {
  buildReviewPacket, cancelClaim, completeHandoff, evaluateAnswers, promptsFor, refreshClaim, releasesItem,
  reviewClaim, startClaim, submitAnswers, toPublicClaimView, validatePrivateRecord,
} from './verification';
export type {
  Claim, ClaimEvaluation, ClaimEvent, HandoffInput, PromptResult, ReviewInput, SecretKind, VerificationOptions,
} from './verification';
export { canMoveTask, moveTask, suggestAssignee } from './tasks';
export { createMemoryRepository } from './memory-repository';
export type { MemorySeed } from './memory-repository';
export { createRepoRecoveryService } from './repo-service';
export type { RepoRecoveryService, RepoServiceConfig, NotifyInput } from './repo-service';
export { isSafeId, ACTIVE_CLAIM_STATUSES } from './repository';
export type { RecoveryRepository, Tx, Role, StoredReport, UserEvent, UserEventKind, UserProfile, RunRecord, RunKind } from './repository';
