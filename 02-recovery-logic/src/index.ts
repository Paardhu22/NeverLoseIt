// Shared contract v0.2 for @never-lose-it/recovery-logic. CLIENT-SAFE entry point.
//
// v0.1 exports are preserved unchanged (Point, Store, Checkpoint, Connector, Floor, Mall, Category, FoundItem,
// LostReport, RouteSegment, MallRoute, demoMall, demoItems, getCheckpointItems). v0.2 only ADDS optional fields and
// new exports. Coordinates are floor-local metres (X/Z).
//
// Private verification logic and adapters are deliberately NOT here: import them from
// "@never-lose-it/recovery-logic/server". Test fixtures live at "@never-lose-it/recovery-logic/fixtures".
export type {
  Category, Checkpoint, Connector, ConnectorKind, Failure, Floor, FoundItem, ImageEvidence, ItemStatus, LostReport,
  Mall, MallRoute, Point, Result, RouteSegment, RouteTransition, Store,
} from './schema';
export { CATEGORIES, fail, ok } from './schema';

export { demoItems, demoMall } from './demo-data';

// Inventory
export {
  addItem, browseCheckpointItems, canTransition, categoryCounts, getCheckpointItems, isCategory, moveItem,
  summarizeInventory, transitionItem, validateInventory,
} from './inventory';
export type { BrowseOptions, BrowseResult, CheckpointSummary, InventoryIssue } from './inventory';

// Navigation and routing
export {
  buildNavGraph, DEFAULT_TRANSIT_SECONDS, DEFAULT_WALKING_SPEED_MPS, estimateTravelSeconds, findRoute,
  isConnectorAccessible, nearestCheckpoints, routeCandidates,
} from './navigation';
export type {
  NavGraph, NavGraphOptions, NearbyCheckpoint, RouteCandidate, RouteOptions, RouteOrigin, RouteProfile, TransitCost,
} from './navigation';

// Polygon geometry (v0.3): Store.polygon / Floor.boundary / Store.entrance helpers
export {
  floorContains, floorOutline, isValidPolygon, normalizePolygon, pointInPolygon, pointStrictlyInPolygon, polygonProblem,
  polygonsOverlap, segmentCrossesPolygon, segmentWithinPolygon, storeContainsStrict, storePolygon,
} from './geometry';

// Layout validation
export { validateMall } from './layout';
export type { LayoutIssue, LayoutReport, LayoutRules } from './layout';

// Matching
export { DEFAULT_MATCH_WEIGHTS, rankMatches, scoreMatch } from './matching';
export type { MatchBreakdown, MatchComponent, MatchConfidence, MatchContext, MatchOptions, MatchResult, MatchWeights } from './matching';

// Reporting
export { cleanText, createFoundItem, createLostReport, failures, findSensitiveText } from './reporting';
export type { FoundItemDraft, FoundItemInput, LostReportInput, PrivateDetailInput, ReportContext } from './reporting';

// Workflow
export { MATCH_DISCLAIMER, planRecovery } from './workflow';
export type { PlanInput, RecoveryCandidate, RecoveryNextAction, RecoveryPlan, WorkflowStep } from './workflow';

export type { RecoveryTask, TaskKind, TaskStatus } from './tasks';

// AI agent layer (types only; agents run on the server)
export type {
  AgentEvent, AgentEventType, AgentName, AgentSource, AiMode, CoordinatorResult, MatchExplanation, VisualAnalysis,
} from './agent-types';

// Service contract and verification TYPES only (no private logic reaches the client bundle from here)
export type { RecoveryService, StaffActor } from './service-types';
export type {
  ClaimStatus, PrivateItemRecord, PublicClaimView, ReviewPacket, SecretAttribute, SubmitOutcome, VerificationPrompt,
} from './verification';
