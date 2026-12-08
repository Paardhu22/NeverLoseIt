import {
  lazy,
  Suspense,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { createFoodCourtLayout } from '@never-lose-it/mall-3d/food-court/layout';
import { IMAX_CINEMA_LAYOUT } from '@never-lose-it/mall-3d/cinema/layout';
import { type FoodCourtSelection, type CinemaSeat, type CinemaCheckpoint } from '@never-lose-it/mall-3d';
import {
  buildNavGraph,
  findRoute,
  rankMatches,
  nearestCheckpoints,
  getCheckpointItems,
  browseCheckpointItems,
  categoryCounts,
  type Category,
  type FoundItem,
  type LostReport,
  type Mall,
  type MallRoute,
} from '@never-lose-it/recovery-logic';
import { Modal, ReportForm, RecoveryFlow } from './workflows';
import { Icon, Loader, categoryLabels, categories } from './ui';
import { mall as sharedMall } from './integration';
import { syntheticInventory } from './demo-inventory';
import { ItemArt } from './ItemArt';
import { visitorReference } from './visitorReference';
import { useRecoveryBackend } from './useRecoveryBackend';
import { AgentActivity, AiBadge, LiveClaim, LiveReportForm, RunResults } from './LiveRecovery';
import { StaffDesk } from './StaffDesk';
import { api, staffHeaders, type ClaimSession } from './api';
import { AccountInbox } from './AccountInbox';
import { RouteMap } from './RouteMap';
import { InteriorNavigation, CinemaDirectory } from './InteriorNavigation';

const Cinema = lazy(() =>
  import('@never-lose-it/mall-3d/cinema').then((module) => ({ default: module.CinemaMap })),
);
const FoodCourt = lazy(() =>
  import('@never-lose-it/mall-3d/food-court').then((module) => ({ default: module.FoodCourtMap })),
);
const LayoutBuilder = lazy(() =>
  import('@never-lose-it/mall-3d/builder').then((module) => ({ default: module.MallLayoutBuilder })),
);

type AppProps = {
  account?: { uid: string; staff: boolean };
  onSignOut?: () => void;
  accountError?: string;
  onSignIn?: () => void;
  publishedMall?: Mall;
};
export function App({ account, onSignOut, accountError, onSignIn, publishedMall }: AppProps = {}) {
  const defaultMall = publishedMall ?? sharedMall;
  const [demoMall, setMall] = useState(defaultMall);
  const backend = useRecoveryBackend(demoMall, Boolean(account), !onSignIn);
  const [inboxUnread, setInboxUnread] = useState(0);
  const [welcome, setWelcome] = useState(Boolean(account && !account.staff));
  const [claimantRef] = useState(() => account?.uid ?? visitorReference());
  const [contextVisible, setContextVisible] = useState(false);
  const [interior, setInterior] = useState<'cinema' | 'food-court'>();
  const previousInterior = useRef(false);
  const interiorTrigger = useRef<HTMLElement | SVGElement | null>(null);
  const cinemaOpen = interior === 'cinema';
  const [foodSelection, setFoodSelection] = useState<FoodCourtSelection>();
  const cinemaLayout = IMAX_CINEMA_LAYOUT;
  const foodLayout = useMemo(
    () =>
      createFoodCourtLayout({
        venueId: 'f4-dining',
        name:
          demoMall.floors.flatMap((floor) => floor.stores).find((value) => value.id === 'f4-dining')?.name ??
          'Food court',
      }),
    [demoMall],
  );
  const mapHost = useRef<HTMLDivElement>(null);
  const frozenMap = useRef<
    | {
        floorId: string;
        storeId?: string;
        checkpointId?: string;
        width: number;
        height: number;
        context: boolean;
        panelView: typeof panelView;
        raiseStoreFocus: boolean;
      }
    | undefined
  >(undefined);
  const [cinemaSelection, setCinemaSelection] = useState<{ seat?: CinemaSeat; point?: CinemaCheckpoint }>({});
  const [claimContext, setClaimContext] = useState<{
    mode: 'server' | 'local';
    session?: ClaimSession;
    reportId?: string;
  }>({ mode: 'local' });
  const [panelView, setPanelView] = useState<'discover' | 'store' | 'checkpoint' | 'route'>('discover');
  const [browseMode, setBrowseMode] = useState<'checkpoints' | 'stores'>('checkpoints');
  const [allFloors, setAllFloors] = useState(true);
  const [sheetSnap, setSheetSnap] = useState<'collapsed' | 'peek' | 'full'>('peek');
  const [sheetOffset, setSheetOffset] = useState(0);
  const gesture = useRef<{ y: number; moved: boolean } | null>(null);
  const ignoreSheetClick = useRef(false);
  const [screen, setScreen] = useState<'explore' | 'builder' | 'staff'>('explore');
  const [floorId, setFloorId] = useState(
    demoMall.floors.find((f) => f.level === 3)?.id ?? demoMall.floors[0]?.id ?? '',
  );
  const [storeId, setStoreId] = useState<string>();
  const [checkpointId, setCheckpointId] = useState<string>();
  const [category, setCategory] = useState<Category>();
  const [itemQuery, setItemQuery] = useState('');
  const [search, setSearch] = useState('');
  const [dialog, setDialog] = useState<'report' | 'reports' | 'activity' | undefined>();
  const [reports, setReports] = useState<LostReport[]>([]);
  const [recoveryItem, setRecoveryItem] = useState<FoundItem>();
  const [route, setRoute] = useState<MallRoute>();
  const [notice, setNotice] = useState('');
  const [playing, setPlaying] = useState(false);
  const [routeStep, setRouteStep] = useState(0);
  const [routeFinished, setRouteFinished] = useState(false);
  const [routeReplay, setRouteReplay] = useState(0);
  const [stepFree, setStepFree] = useState(false);
  const floors = demoMall.floors;
  const stores = floors.flatMap((f) => f.stores);
  const checkpoints = floors.flatMap((f) => f.checkpoints);
  const inventory = useMemo(
    () =>
      (backend.state === 'connected' ? backend.items : account ? [] : syntheticInventory).filter((item) =>
        demoMall.floors.some((floor) =>
          floor.checkpoints.some((checkpoint) => checkpoint.id === item.checkpointId),
        ),
      ),
    [demoMall, backend.state, backend.items, account],
  );
  const currentFloor = floors.find((f) => f.id === floorId);
  const store = stores.find((s) => s.id === storeId);
  const checkpoint = checkpoints.find((c) => c.id === checkpointId);
  const items = checkpointId
    ? browseCheckpointItems(inventory, checkpointId, { category, query: itemQuery }).items
    : [];
  const counts = checkpointId ? categoryCounts(inventory, checkpointId) : undefined;
  const searchResults = search.trim()
    ? stores.filter((s) => s.name.toLowerCase().includes(search.trim().toLowerCase()))
    : [];

  function enterInterior(kind: 'cinema' | 'food-court', push = true) {
    if (!interior) {
      const active = document.activeElement;
      interiorTrigger.current = active instanceof HTMLElement || active instanceof SVGElement ? active : null;
      const bounds = mapHost.current?.getBoundingClientRect();
      frozenMap.current = {
        floorId,
        storeId: storeId,
        checkpointId: checkpointId,
        width: bounds?.width ?? 900,
        height: bounds?.height ?? 700,
        context: contextVisible,
        panelView,
        raiseStoreFocus: contextVisible && panelView === 'store',
      };
    }
    setInterior(kind);
    setPlaying(false);
    setContextVisible(false);
    if (push && window.history.state?.nliInterior !== kind)
      window.history.pushState({ ...window.history.state, nliInterior: kind }, '', `#${kind}`);
  }
  function closeInterior(pop = true, restore = true) {
    if (!interior) return;
    setInterior(undefined);
    if (restore) {
      setContextVisible(frozenMap.current?.context ?? false);
      const previous = frozenMap.current;
      if (previous) {
        setFloorId(previous.floorId);
        setStoreId(previous.storeId);
        setCheckpointId(previous.checkpointId);
        setPanelView(previous.panelView);
      }
    }
    if (pop && window.history.state?.nliInterior) window.history.back();
  }
  useEffect(() => {
    const onBack = () => {
      const kind = window.history.state?.nliInterior;
      if (kind === 'cinema' || kind === 'food-court') {
        setScreen('explore');
        enterInterior(kind, false);
        const venue = stores.find((value) => value.id === (kind === 'cinema' ? 'f4-imax' : 'f4-dining'));
        if (venue) {
          setStoreId(venue.id);
          setFloorId(venue.floorId);
          setPanelView('store');
        }
      } else closeInterior(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented && interior && !dialog && !recoveryItem) {
        event.preventDefault();
        closeInterior();
      }
    };
    window.addEventListener('popstate', onBack);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('popstate', onBack);
      window.removeEventListener('keydown', onKey);
    };
  });
  useEffect(() => {
    const wasOpen = previousInterior.current;
    previousInterior.current = Boolean(interior);
    if (!interior && !wasOpen) return;
    const frame = requestAnimationFrame(() => {
      if (interior) document.querySelector<HTMLElement>('.interior-back')?.focus({ preventScroll: true });
      else if (interiorTrigger.current?.isConnected && interiorTrigger.current.getClientRects().length)
        interiorTrigger.current.focus({ preventScroll: true });
      else mapHost.current?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [interior]);
  const locationContext =
    interior === 'food-court' && foodSelection
      ? `Food court · ${foodSelection.kind === 'table' ? `Table ${foodSelection.label}` : foodSelection.label} · ${foodLayout.zones.find((zone) => zone.id === foodSelection.zoneId)?.name ?? 'Dining area'}`
      : cinemaOpen && cinemaSelection.seat
        ? `IMAX · Seat ${cinemaSelection.seat.label} · ${cinemaSelection.point?.name ?? ''}`
        : cinemaOpen && cinemaSelection.point
          ? `IMAX · ${cinemaSelection.point.name}`
          : undefined;
  function chooseCinemaSeat(seat: CinemaSeat, point: CinemaCheckpoint) {
    setCinemaSelection({ seat, point });
    setContextVisible(true);
    setPanelView('store');
  }
  function chooseCinemaPoint(point: CinemaCheckpoint) {
    setCinemaSelection((previous) => ({ ...previous, point }));
    setContextVisible(true);
    setPanelView('store');
  }
  function chooseFood(value: FoodCourtSelection) {
    setFoodSelection(value);
    setContextVisible(true);
    setPanelView('store');
    setSheetSnap('peek');
  }
  function selectCheckpoint(id: string) {
    const next = checkpoints.find((c) => c.id === id);
    if (!next) return;
    closeInterior(true, false);
    setContextVisible(true);
    setCheckpointId(id);
    setCategory(undefined);
    setItemQuery('');
    setFloorId(next.floorId);
    setRoute(undefined);
    setPlaying(false);
    setPanelView('checkpoint');
    setSheetSnap('peek');
  }
  function selectStore(id: string) {
    const next = stores.find((s) => s.id === id);
    if (!next) return;

    if (id === 'f4-imax' || id === 'f4-dining') enterInterior(id === 'f4-imax' ? 'cinema' : 'food-court');
    else closeInterior(true, false);
    setContextVisible(id !== 'f4-imax' && id !== 'f4-dining');
    setStoreId(id);
    setFloorId(next.floorId);
    setSearch('');
    setRoute(undefined);
    setPlaying(false);
    setPanelView(id === 'f4-imax' || id === 'f4-dining' || !checkpointId ? 'store' : 'checkpoint');
    setSheetSnap('peek');
  }
  const navGraph = useMemo(() => buildNavGraph(demoMall), [demoMall]);
  const nearby = useMemo(
    () => (storeId ? nearestCheckpoints(navGraph, { storeId }, 3) : []),
    [navGraph, storeId],
  );
  const routeResult = useMemo(() => {
    if (!storeId || !checkpointId) return undefined;
    return findRoute(navGraph, { storeId }, checkpointId, { accessible: stepFree });
  }, [navGraph, storeId, checkpointId, stepFree]);
  const availableRoute = routeResult?.ok ? routeResult.value : undefined;
  function finishRouteSegment() {
    if (!route || !playing) return;
    const next = routeStep + 1;
    if (next >= route.segments.length) {
      setPlaying(false);
      setRouteFinished(true);
      return;
    }
    setRouteStep(next);
    setFloorId(route.segments[next].floorId);
  }
  function viewFloor(id: string) {
    if (!floors.some((floor) => floor.id === id)) return;
    setFloorId(id);
    setPlaying(false);
    closeInterior(true, false);
    if (interior) {
      setContextVisible(false);
      setCheckpointId(undefined);
    }
    const step = route?.segments.findIndex((segment) => segment.floorId === id) ?? -1;
    if (step >= 0) setRouteStep(step);
  }
  function previewRoute() {
    if (!availableRoute) return;
    closeInterior(true, false);
    setContextVisible(true);
    setRoute(availableRoute);
    setRouteFinished(false);
    setRouteReplay((value) => value + 1);
    setRouteStep(0);
    setFloorId(availableRoute.segments[0].floorId);
    setPlaying(true);
    setPanelView('route');
    setSheetSnap('peek');
  }
  function playRoute() {
    if (!route) return;
    if (routeFinished) {
      setRouteStep(0);
      setFloorId(route.segments[0].floorId);
      setRouteReplay((value) => value + 1);
      setRouteFinished(false);
    }
    setPlaying(true);
  }
  function tryDemo() {
    closeInterior(true, false);
    setContextVisible(true);
    const rareRabbit = stores.find((store) => store.id === 'rare-rabbit');
    const destination = checkpoints.find((checkpoint) => checkpoint.id === 'f2-cp1');
    if (!rareRabbit || !destination) {
      setNotice('Restore the shared layout to try the Rare Rabbit demonstration.');
      return;
    }
    const result = findRoute(navGraph, { storeId: rareRabbit.id }, destination.id);
    setStoreId(rareRabbit.id);
    setCheckpointId(destination.id);
    setCategory(undefined);
    setSearch('');
    if (!result.ok) {
      setRoute(undefined);
      setPlaying(false);
      setFloorId(destination.floorId);
      setNotice(result.error.message);
      return;
    }
    setRoute(result.value);
    setRouteFinished(false);
    setRouteReplay((value) => value + 1);
    setStepFree(false);
    setRouteStep(0);
    setFloorId(result.value.segments[0].floorId);
    setPlaying(true);
    setPanelView('route');
    setSheetSnap('peek');
    setNotice('Rare Rabbit → Central Atrium Recovery Hub · Demo route started');
  }
  function submitReport(report: LostReport) {
    setReports((previous) => [...previous, report]);
    setDialog('reports');
    setStoreId(report.lastSeenStoreId);
    setFloorId(report.lastSeenFloorId);
    setRoute(undefined);
    setPlaying(false);
    setPanelView(report.lastSeenStoreId ? 'store' : 'discover');
    setNotice('Demo report saved in this tab.');
  }

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(''), 6000);
    return () => window.clearTimeout(timer);
  }, [notice]);
  function openDirectory(mode: 'checkpoints' | 'stores' = 'checkpoints') {
    closeInterior();
    setContextVisible(true);
    setScreen('explore');
    setBrowseMode(mode);
    setPanelView('discover');
    setRoute(undefined);
    setPlaying(false);
    setSearch('');
    setSheetSnap('peek');
  }
  function startSheetDrag(event: ReactPointerEvent<HTMLButtonElement>) {
    ignoreSheetClick.current = false;
    gesture.current = { y: event.clientY, moved: false };
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function moveSheet(event: ReactPointerEvent<HTMLButtonElement>) {
    if (!gesture.current) return;
    const offset = event.clientY - gesture.current.y;
    if (Math.abs(offset) > 8) gesture.current.moved = true;
    setSheetOffset(Math.max(-110, Math.min(160, offset)));
  }
  function endSheetDrag(event: ReactPointerEvent<HTMLButtonElement>) {
    if (!gesture.current) return;
    const offset = event.clientY - gesture.current.y;
    if (offset < -40) setSheetSnap((current) => (current === 'collapsed' ? 'peek' : 'full'));
    if (offset > 40) setSheetSnap((current) => (current === 'full' ? 'peek' : 'collapsed'));
    ignoreSheetClick.current = gesture.current.moved;
    gesture.current = null;
    setSheetOffset(0);
    event.currentTarget.releasePointerCapture(event.pointerId);
  }
  async function submitLive(kind: 'lost' | 'found', form: FormData) {
    const result = await backend.submit(kind, form);
    if (result.report) {
      setStoreId(result.report.lastSeenStoreId);
      setFloorId(result.plan?.candidates[0]?.checkpoint.floorId ?? result.report.lastSeenFloorId);
    }
    setDialog('reports');
    setNotice(
      kind === 'lost'
        ? 'Search finished. Matching desks are marked on the map.'
        : 'Found item submitted to the server.',
    );
  }
  function openRecovery(item: FoundItem, session?: ClaimSession, reportId?: string, forceServer = false) {
    const existing =
      session ?? backend.history.find((run) => run.verification?.claim.itemId === item.id)?.verification;
    setClaimContext({
      mode: backend.state === 'connected' || existing || forceServer ? 'server' : 'local',
      session: existing,
      reportId,
    });
    setRecoveryItem(item);
  }
  function openResultItem(item: FoundItem, _selectedRoute?: MallRoute, originStoreId?: string) {
    if (!checkpoints.some((point) => point.id === item.checkpointId)) {
      setNotice('This result belongs to a different layout. Restore its mall layout to open the checkpoint.');
      return;
    }
    selectCheckpoint(item.checkpointId);
    setStoreId(originStoreId);
    setCategory(item.category);
    setScreen('explore');
    setDialog(undefined);
    if (originStoreId) {
      const current = findRoute(navGraph, { storeId: originStoreId }, item.checkpointId);
      if (current.ok) {
        setRoute(current.value);
        setRouteFinished(false);
        setRouteReplay((value) => value + 1);
        setRouteStep(0);
        setFloorId(current.value.segments[0].floorId);
        setPanelView('route');
        setPlaying(true);
      } else setNotice(current.error.message);
    }
  }

  const floorName = (id?: string) => floors.find((floor) => floor.id === id)?.label;
  const panelTitle =
    interior === 'food-court' && foodSelection
      ? foodSelection.kind === 'table'
        ? `Table ${foodSelection.label}`
        : foodSelection.label
      : cinemaOpen && cinemaSelection.seat
        ? `Seat ${cinemaSelection.seat.label}`
        : panelView === 'route' && route
          ? 'Your route'
          : panelView === 'checkpoint' && checkpoint
            ? checkpoint.name
            : panelView === 'store' && store
              ? store.name
              : 'Explore & recover';
  const panelLabel =
    panelView === 'route'
      ? 'DIRECTIONS'
      : panelView === 'checkpoint'
        ? 'RECOVERY CHECKPOINT'
        : panelView === 'store'
          ? 'LAST SEEN LOCATION'
          : 'NEVER LOSE IT';
  const visibleFloors = allFloors ? floors : floors.filter((floor) => floor.id === floorId);

  return (
    <div className="app-shell">
      {account && dialog !== 'reports' && (
        <AccountInbox open={false} recent={backend.history} onUnread={setInboxUnread} />
      )}
      <header className="topbar">
        <a
          className="brand"
          href="#main"
          onClick={(event) => {
            event.preventDefault();
            closeInterior();
            setScreen('explore');
            setContextVisible(false);
          }}
          aria-label="Never Lose It home"
        >
          <span className="brand-mark">
            <Icon name="pin" />
          </span>
          <span>
            never lose it<span className="brand-dot">.</span>
          </span>
        </a>
        <div className="mall-picker">
          <Icon name="pin" />
          <label className="sr-only" htmlFor="mall-select">
            Shopping mall
          </label>
          <select
            id="mall-select"
            value="lexus"
            onChange={() => {
              closeInterior();
              setScreen('explore');
            }}
          >
            <option value="lexus">{demoMall.name}</option>
          </select>
          {!account && <span className="demo-indicator">DEMO</span>}
        </div>
        {screen === 'explore' && !interior && (
          <nav className="floor-switch" aria-label="Choose a floor">
            <span aria-hidden="true">Floor</span>
            {floors.map((floor) => (
              <button
                key={floor.id}
                aria-label={floor.label}
                aria-pressed={floorId === floor.id}
                onClick={() => viewFloor(floor.id)}
              >
                {floor.level}
              </button>
            ))}
          </nav>
        )}
        {accountError && <p role="alert">{accountError}</p>}
        <nav className="topnav" aria-label="Main navigation">
          {account && (
            <button className="text-button" onClick={onSignOut}>
              Sign out
            </button>
          )}
          {onSignIn && (
            <button className="text-button" onClick={onSignIn}>
              Sign in
            </button>
          )}
          <button className="text-button" onClick={() => setDialog('reports')}>
            My reports{inboxUnread > 0 && <span aria-live="polite"> · {inboxUnread} unread</span>}
            {reports.length + backend.history.length > 0 && (
              <span className="count">{reports.length + backend.history.length}</span>
            )}
          </button>
          {/* Service status is for staff and the offline map; signed-in customers see AI labels on their results instead. */}
          {(!account || account.staff) && (
            <button className="ai-status-button" onClick={() => setDialog('activity')}>
              {backend.state === 'connecting' ? (
                'Connecting…'
              ) : (
                <AiBadge
                  demo={!account}
                  connected={backend.state === 'connected'}
                  health={backend.health}
                  mode={backend.history[0]?.aiMode}
                  busy={backend.busy}
                  events={backend.events}
                />
              )}
            </button>
          )}
        </nav>
      </header>
      {screen === 'explore' ? (
        <main
          id="main"
          className="map-workspace"
          data-interior={interior ?? ''}
          data-sheet={sheetSnap}
          data-context={contextVisible}
          aria-label="Mall navigation"
        >
          <h1 className="sr-only">{demoMall.name} navigation and lost property</h1>
          <section className="map-space" data-interior={Boolean(interior)} aria-label="Mall explorer">
            <div
              ref={mapHost}
              className="persistent-mall"
              tabIndex={-1}
              aria-hidden={Boolean(interior)}
              inert={Boolean(interior)}
              style={
                interior && frozenMap.current
                  ? { visibility: 'hidden', width: frozenMap.current.width, height: frozenMap.current.height }
                  : undefined
              }
            >
              <RouteMap
                playing={playing && !interior}
                step={routeStep}
                replay={routeReplay}
                onSegmentEnd={finishRouteSegment}
                className="district-map"
                mall={demoMall}
                floorId={interior ? (frozenMap.current?.floorId ?? floorId) : floorId}
                selectedStoreId={interior ? frozenMap.current?.storeId : storeId}
                raiseStoreFocus={
                  interior ? frozenMap.current?.raiseStoreFocus : contextVisible && panelView === 'store'
                }
                selectedCheckpointId={interior ? frozenMap.current?.checkpointId : checkpointId}
                route={route}
                onStoreSelect={selectStore}
                onCheckpointSelect={selectCheckpoint}
                onFloorRequest={viewFloor}
                height="100%"
                showGrid={false}
                highlightedCheckpointIds={
                  backend.history[0]?.plan?.candidates.map((candidate) => candidate.checkpoint.id) ?? []
                }
              />
            </div>
            {interior && (
              <div className="interior-view">
                <Suspense
                  fallback={
                    <Loader
                      fullScreen={false}
                      label={`Opening the ${cinemaOpen ? 'cinema' : 'food court'}…`}
                    />
                  }
                >
                  {cinemaOpen ? (
                    <Cinema
                      layout={cinemaLayout}
                      className="cinema-map"
                      height="100%"
                      selectedSeatId={cinemaSelection.seat?.id ?? ''}
                      selectedCheckpointId={cinemaSelection.point?.id ?? ''}
                      onSeatSelect={chooseCinemaSeat}
                      onCheckpointSelect={chooseCinemaPoint}
                    />
                  ) : (
                    <FoodCourt
                      initialSelection={foodSelection}
                      layout={foodLayout}
                      height="100%"
                      onExit={() => closeInterior()}
                      onTableSelect={(table, zone) =>
                        chooseFood({ kind: 'table', id: table.id, label: table.label, zoneId: zone.id })
                      }
                      onRestaurantSelect={(counter, zone) =>
                        chooseFood({
                          kind: 'restaurant',
                          id: counter.id,
                          label: counter.name,
                          zoneId: zone.id,
                        })
                      }
                      onZoneSelect={(zone) =>
                        chooseFood({ kind: 'zone', id: zone.id, label: zone.name, zoneId: zone.id })
                      }
                    />
                  )}
                </Suspense>
                <InteriorNavigation
                  name={cinemaOpen ? 'IMAX cinema' : 'Food court'}
                  floors={floors}
                  venueFloorId={store?.floorId ?? floorId}
                  onExit={() => closeInterior()}
                  onFloor={viewFloor}
                />
                {cinemaOpen && (
                  <CinemaDirectory
                    layout={cinemaLayout}
                    selectedSeatId={cinemaSelection.seat?.id}
                    selectedPointId={cinemaSelection.point?.id}
                    onSeat={chooseCinemaSeat}
                    onPoint={chooseCinemaPoint}
                  />
                )}
              </div>
            )}

            <div className="map-search-stack">
              <div className="search-area">
                <Icon name="search" />
                <label className="sr-only" htmlFor="store-search">
                  Search stores across all floors
                </label>
                <input
                  id="store-search"
                  type="search"
                  placeholder="Search a store or place"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Escape') setSearch('');
                  }}
                  autoComplete="off"
                />
                {search ? (
                  <button className="search-clear" aria-label="Clear search" onClick={() => setSearch('')}>
                    <Icon name="close" />
                  </button>
                ) : (
                  <kbd>⌕</kbd>
                )}
                {search && (
                  <div className="search-results">
                    <p className="eyebrow">STORES · ALL FLOORS</p>
                    {searchResults.length ? (
                      searchResults.map((result) => (
                        <button key={result.id} onClick={() => selectStore(result.id)}>
                          <span className="result-icon">
                            <Icon name="store" />
                          </span>
                          <span>
                            {result.name}
                            <small>{floorName(result.floorId)}</small>
                          </span>
                          <Icon name="arrow" />
                        </button>
                      ))
                    ) : (
                      <p className="no-results">No stores match “{search}”. Try another name.</p>
                    )}
                  </div>
                )}
              </div>
              <div className="map-chips">
                <button
                  aria-pressed={panelView === 'discover' && browseMode === 'stores'}
                  onClick={() => openDirectory('stores')}
                >
                  <Icon name="store" />
                  Stores
                </button>
                <button
                  aria-pressed={panelView === 'discover' && browseMode === 'checkpoints'}
                  onClick={() => openDirectory()}
                >
                  <Icon name="shield" />
                  Recovery points
                </button>
                {!account && (
                  <button onClick={tryDemo}>
                    <Icon name="route" />
                    Try the demo
                  </button>
                )}
              </div>
            </div>
            <div className="map-caption">
              <span className="caption-dot" />
              <span>
                {currentFloor?.label}
                <small>{currentFloor?.stores.length} places to explore</small>
              </span>
              <span className="caption-divider" />
              <span className="map-caption-note">Illustrative mall</span>
            </div>
            {demoMall !== defaultMall && (
              <button
                className="restore-layout"
                disabled={backend.busy}
                onClick={() => {
                  setMall(defaultMall);
                  setStoreId(undefined);
                  setCheckpointId(undefined);
                  setRoute(undefined);
                  setPlaying(false);
                  setPanelView('discover');
                  setFloorId('f3');
                  setNotice('Original Lexus Mall restored.');
                }}
              >
                Edited layout · Restore original <Icon name="back" />
              </button>
            )}
            {notice && (
              <div className="map-toast" role="status">
                <Icon name="check" />
                {notice}
              </div>
            )}
            {welcome && !interior && !dialog && !contextVisible && backend.history.length === 0 && (
              <section className="welcome-card" aria-labelledby="welcome-title">
                <h2 id="welcome-title">Lost something?</h2>
                <p>
                  Tell us what it looks like. We’ll search every lost-property desk in {demoMall.name} and
                  show you the way there.
                </p>
                <div className="action-row">
                  <button
                    className="primary-button"
                    disabled={backend.busy}
                    onClick={() => {
                      setWelcome(false);
                      setDialog('report');
                    }}
                  >
                    I lost something
                  </button>
                  <button className="secondary-button" onClick={() => setWelcome(false)}>
                    Just looking around
                  </button>
                </div>
              </section>
            )}
          </section>
          {contextVisible && (
            <aside
              className="context-panel"
              data-snap={sheetSnap}
              aria-label="Recovery checkpoints"
              style={{ '--sheet-offset': `${sheetOffset}px` } as CSSProperties}
            >
              <button
                className="sheet-handle"
                aria-label="Expand or collapse recovery panel"
                aria-expanded={sheetSnap === 'full'}
                onPointerDown={startSheetDrag}
                onPointerMove={moveSheet}
                onPointerUp={endSheetDrag}
                onPointerCancel={() => {
                  gesture.current = null;
                  setSheetOffset(0);
                }}
                onClick={() => {
                  if (ignoreSheetClick.current) {
                    ignoreSheetClick.current = false;
                    return;
                  }
                  setSheetSnap((current) => (current === 'full' ? 'peek' : 'full'));
                }}
              >
                <span />
              </button>
              <div className="panel-heading">
                <div>
                  <p className="eyebrow">{panelLabel}</p>
                  <h2>{panelTitle}</h2>
                </div>
                {
                  <button
                    className="icon-button panel-close"
                    aria-label="Close information panel"
                    onClick={() => setContextVisible(false)}
                  >
                    <Icon name="close" />
                  </button>
                }
              </div>
              <div className="context-scroll" key={panelView}>
                {panelView === 'route' && route ? (
                  <div className="route-content">
                    <div className="route-endpoints">
                      <div>
                        <span className="origin-dot" />
                        <p>
                          <small>FROM</small>
                          {store?.name}
                          <em>{floorName(store?.floorId)}</em>
                        </p>
                      </div>
                      <div>
                        <Icon name="pin" />
                        <p>
                          <small>TO</small>
                          {checkpoint?.name}
                          <em>{floorName(checkpoint?.floorId)}</em>
                        </p>
                      </div>
                    </div>
                    <div className="route-stats">
                      <span>
                        <strong>{Math.max(1, Math.ceil((route.estimatedSeconds ?? 60) / 60))}</strong> min{' '}
                        <small>demo estimate</small>
                      </span>
                      <span>
                        <strong>{Math.round(route.totalDistanceMetres ?? 0)}</strong> m{' '}
                        <small>walking distance</small>
                      </span>
                      <span>
                        <strong>{new Set(route.segments.map((segment) => segment.floorId)).size}</strong>{' '}
                        floors <small>{route.accessible ? 'Step-free route' : 'Indoor route'}</small>
                      </span>
                    </div>
                    <div className="section-heading">
                      <h3>Your journey</h3>
                      <span>
                        {playing ? 'Playing' : routeFinished ? 'Arrived' : 'Paused'}
                        <i className={playing ? 'playing-dot' : ''} />
                      </span>
                    </div>
                    <div className="route-steps" aria-label="Floor transition preview">
                      {route.segments.map((segment, index) => (
                        <button
                          key={`${segment.floorId}-${index}`}
                          aria-pressed={floorId === segment.floorId}
                          onClick={() => {
                            viewFloor(segment.floorId);
                            setRouteStep(index);
                          }}
                        >
                          <span className="step-number">{index + 1}</span>
                          <span>
                            <strong>{floorName(segment.floorId)}</strong>
                            <small>{segment.instruction ?? `Continue to ${checkpoint?.name}`}</small>
                          </span>
                        </button>
                      ))}
                    </div>
                    <button
                      className="primary-button full-width route-play"
                      onClick={playing ? () => setPlaying(false) : playRoute}
                    >
                      <Icon name="route" />
                      {playing ? 'Pause route' : routeFinished ? 'Replay route' : 'Continue route'}
                    </button>
                    <button
                      className="secondary-button full-width"
                      onClick={() => {
                        setPanelView('checkpoint');
                        setPlaying(false);
                        setRoute(undefined);
                      }}
                    >
                      Browse checkpoint items <Icon name="arrow" />
                    </button>
                    <p className="quiet-note">Illustrative route. Follow mall signs and staff guidance.</p>
                  </div>
                ) : panelView === 'checkpoint' && checkpoint ? (
                  <>
                    <div className="location-meta">
                      <span>
                        <Icon name="pin" />
                        {floorName(checkpoint.floorId)}
                      </span>
                      <span className="availability-dot" />
                      {getCheckpointItems(inventory, checkpoint.id).length} found items
                    </div>
                    <div className="checkpoint-actions">
                      {store && (
                        <label className="route-accessibility">
                          <input
                            type="checkbox"
                            checked={stepFree}
                            onChange={(event) => setStepFree(event.target.checked)}
                          />
                          Step-free route
                        </label>
                      )}
                      {store ? (
                        <button
                          className="primary-button full-width"
                          disabled={!availableRoute}
                          onClick={previewRoute}
                        >
                          <Icon name="route" />
                          Get directions <Icon name="arrow" />
                        </button>
                      ) : (
                        <button
                          className="secondary-button full-width"
                          onClick={() => openDirectory('stores')}
                        >
                          <Icon name="pin" />
                          Choose your starting store
                        </button>
                      )}
                      {routeResult && !routeResult.ok && (
                        <p className="form-error">{routeResult.error.message}</p>
                      )}
                      {store && (
                        <p className="from-caption">
                          From {store.name} · {floorName(store.floorId)}
                        </p>
                      )}
                    </div>
                    <div className="section-heading inventory-heading">
                      <h3>Waiting to be found</h3>
                      <span className="synthetic-tag">
                        {backend.state === 'connected' ? 'SERVER INVENTORY' : 'OFFLINE DEMO'}
                      </span>
                    </div>
                    <div className="categories" aria-label="Filter found items by category">
                      {[undefined, ...categories].map((value) => (
                        <button
                          key={value ?? 'all'}
                          aria-pressed={category === value}
                          onClick={() => {
                            setCategory(value);
                            setSheetSnap('full');
                          }}
                        >
                          {value ? categoryLabels[value] : 'All items'}
                          <span className="category-count" aria-hidden="true">
                            {value
                              ? (counts?.[value] ?? 0)
                              : checkpointId
                                ? getCheckpointItems(inventory, checkpointId).length
                                : 0}
                          </span>
                        </button>
                      ))}
                    </div>
                    <label className="inventory-search">
                      <span className="sr-only">Search found items at this checkpoint</span>
                      <input
                        type="search"
                        placeholder="Search found items"
                        value={itemQuery}
                        onChange={(event) => setItemQuery(event.target.value)}
                      />
                      {itemQuery && (
                        <button type="button" onClick={() => setItemQuery('')}>
                          Clear
                        </button>
                      )}
                    </label>
                    <div className="item-list" aria-live="polite">
                      {items.length ? (
                        items.map((item) => (
                          <article className="item-card" key={item.id}>
                            <button
                              className="item-open"
                              onClick={() => openRecovery(item)}
                              aria-label={`This could be mine: ${item.title}`}
                            >
                              <div className={`item-art tone-${(item as { tone?: string }).tone ?? 'slate'}`}>
                                {!account && <span className="art-demo">DEMO</span>}
                                <ItemArt item={item} />
                              </div>
                              <div className="item-body">
                                <h3>{item.title}</h3>
                                <p>
                                  {categoryLabels[item.category]}
                                  <span>·</span>Available
                                </p>
                                {Number.isFinite(Date.parse(item.foundAt)) && (
                                  <time dateTime={item.foundAt}>
                                    Found{' '}
                                    {new Intl.DateTimeFormat('en-IN', {
                                      day: 'numeric',
                                      month: 'short',
                                    }).format(new Date(item.foundAt))}
                                  </time>
                                )}
                              </div>
                              <span className="item-arrow">
                                <Icon name="arrow" />
                              </span>
                            </button>
                          </article>
                        ))
                      ) : (
                        <div className="empty-state">
                          <Icon name="search" />
                          <h3>{itemQuery ? 'No items match your search' : 'No items here yet'}</h3>
                          <p>
                            {itemQuery
                              ? 'Try a colour or a different item name.'
                              : 'Try another category or report your item.'}
                          </p>
                          {(itemQuery || category) && (
                            <button
                              className="text-link"
                              onClick={() => {
                                setItemQuery('');
                                setCategory(undefined);
                              }}
                            >
                              Show all items
                            </button>
                          )}
                          <button className="text-link" onClick={() => setDialog('report')}>
                            Report an item <Icon name="arrow" />
                          </button>
                        </div>
                      )}
                    </div>
                    <p className="quiet-note">
                      <Icon name="shield" />
                      Staff verify ownership before collection.
                    </p>
                  </>
                ) : panelView === 'store' && store && interior ? (
                  <div className="selected-interior-context">
                    <p className="interior-zone-name">
                      {cinemaOpen
                        ? (cinemaSelection.point?.name ?? 'Choose a seat on the map')
                        : foodSelection
                          ? foodLayout.zones.find((zone) => zone.id === foodSelection.zoneId)?.name
                          : 'Choose a table or restaurant'}
                    </p>
                    <p className="interior-venue-caption">
                      {store.name} · {floorName(store.floorId)}
                    </p>
                    <p className="quiet-note">
                      {cinemaOpen && cinemaSelection.seat
                        ? 'The highlighted aisle leads from your seat to its search zone.'
                        : foodSelection?.kind === 'table' || foodSelection?.kind === 'restaurant'
                          ? 'Follow the highlighted aisle to this search zone.'
                          : 'Interior search zones identify where to look.'}{' '}
                      Staffed mall checkpoints handle item collection.
                    </p>
                    <details className="interior-pickup">
                      <summary>Staff pickup nearby</summary>
                      <div className="checkpoint-list">
                        {nearby.map((point) => {
                          const location = checkpoints.find((value) => value.id === point.checkpointId);
                          return (
                            location && (
                              <button
                                className="checkpoint-card"
                                key={location.id}
                                onClick={() => selectCheckpoint(location.id)}
                              >
                                <span>
                                  <strong>{location.name}</strong>
                                  <small>
                                    {floorName(location.floorId)} · {Math.round(point.distanceMetres)} m from
                                    venue
                                  </small>
                                </span>
                                <Icon name="arrow" />
                              </button>
                            )
                          );
                        })}
                      </div>
                    </details>
                    <button className="text-link" onClick={() => closeInterior()}>
                      Back to {floorName(store.floorId)}
                    </button>
                  </div>
                ) : panelView === 'store' && store ? (
                  <>
                    {store.id === 'f4-dining' && (
                      <div className="interior-context">
                        <button
                          className="secondary-button full-width"
                          onClick={() =>
                            interior === 'food-court' ? closeInterior() : enterInterior('food-court')
                          }
                        >
                          {interior === 'food-court' ? 'Return to Floor 4' : 'Explore food court'}
                        </button>
                        {foodSelection && (
                          <p>
                            {foodSelection.label} ·{' '}
                            {foodLayout.zones.find((zone) => zone.id === foodSelection.zoneId)?.name}
                          </p>
                        )}
                        <p className="quiet-note">
                          Tables and restaurant counters identify where to search. Item collection takes place
                          at a staffed mall checkpoint.
                        </p>
                      </div>
                    )}
                    {store.id === 'f4-imax' && (
                      <div className="cinema-context">
                        <button
                          className="secondary-button full-width"
                          onClick={() => (cinemaOpen ? closeInterior() : enterInterior('cinema'))}
                        >
                          {cinemaOpen ? 'Return to mall floor' : 'Enter IMAX cinema'}
                        </button>
                        {cinemaSelection.seat && <p>Selected seat: {cinemaSelection.seat.label}</p>}
                        {cinemaSelection.point && (
                          <p>Cinema aisle collection: {cinemaSelection.point.name}</p>
                        )}
                        <p className="quiet-note">
                          Cinema aisle points are interior wayfinding markers. Reports use the IMAX venue and
                          registered mall recovery checkpoints.
                        </p>
                      </div>
                    )}
                    <div className="store-feature">
                      <span>
                        {store.name
                          .split(/\s+/)
                          .slice(0, 2)
                          .map((word) => word[0])
                          .join('')}
                      </span>
                      <Icon name="store" />
                    </div>
                    <div className="location-meta">
                      <span>
                        <Icon name="pin" />
                        {floorName(store.floorId)}
                      </span>
                      <span className="selected-origin">
                        <Icon name="check" />
                        Last seen here
                      </span>
                    </div>
                    <p className="panel-copy">Start your search at a recovery point.</p>
                    <div className="section-heading">
                      <h3>Recovery points nearby</h3>
                      <span>{nearby.length} locations</span>
                    </div>
                    <div className="checkpoint-list">
                      {nearby.map((point) => {
                        const location = checkpoints.find((value) => value.id === point.checkpointId);
                        return (
                          location && (
                            <button
                              className="checkpoint-card"
                              key={location.id}
                              onClick={() => selectCheckpoint(location.id)}
                            >
                              <span className="checkpoint-icon">
                                <Icon name="shield" />
                              </span>
                              <span>
                                <strong>{location.name}</strong>
                                <small>
                                  {floorName(location.floorId)}
                                  <i /> {getCheckpointItems(inventory, location.id).length} items
                                </small>
                              </span>
                              <Icon name="arrow" />
                            </button>
                          )
                        );
                      })}
                    </div>
                    {!account && (
                      <button className="demo-prompt" onClick={tryDemo}>
                        <span className="demo-prompt-icon">
                          <Icon name="sparkle" />
                        </span>
                        <span>
                          <strong>Try the Rare Rabbit story</strong>
                          <small>A recovery journey across two floors</small>
                        </span>
                        <Icon name="arrow" />
                      </button>
                    )}
                    <button
                      className="text-link"
                      onClick={() => {
                        setStoreId(undefined);
                        openDirectory('stores');
                      }}
                    >
                      Choose another store <Icon name="arrow" />
                    </button>
                  </>
                ) : (
                  <>
                    <p className="panel-copy">Find a place. Reconnect with a belonging.</p>
                    <div className="browse-tabs" aria-label="Browse mall">
                      <button
                        aria-pressed={browseMode === 'checkpoints'}
                        onClick={() => setBrowseMode('checkpoints')}
                      >
                        Recovery points
                      </button>
                      <button aria-pressed={browseMode === 'stores'} onClick={() => setBrowseMode('stores')}>
                        Stores
                      </button>
                    </div>
                    <div className="section-heading">
                      <h3>{browseMode === 'stores' ? 'Store directory' : 'Recovery checkpoints'}</h3>
                      <button className="floor-filter" onClick={() => setAllFloors((value) => !value)}>
                        {allFloors ? 'All floors' : currentFloor?.label}
                        <Icon name="layers" />
                      </button>
                    </div>
                    <div className="checkpoint-list">
                      {visibleFloors.map((floor) => (
                        <div className="checkpoint-group" key={floor.id}>
                          <h3>
                            {floor.label}
                            <span>
                              {browseMode === 'stores'
                                ? `${floor.stores.length} stores`
                                : `${floor.checkpoints.length} points`}
                            </span>
                          </h3>
                          {browseMode === 'checkpoints'
                            ? floor.checkpoints.map((location) => (
                                <button
                                  className="checkpoint-card"
                                  key={location.id}
                                  onClick={() => selectCheckpoint(location.id)}
                                >
                                  <span className="checkpoint-icon">
                                    <Icon name="shield" />
                                  </span>
                                  <span>
                                    <strong>{location.name}</strong>
                                    <small>
                                      {getCheckpointItems(inventory, location.id).length} found items
                                      {!account && <span className="row-demo">Demo</span>}
                                    </small>
                                  </span>
                                  <Icon name="arrow" />
                                </button>
                              ))
                            : floor.stores.map((location) => (
                                <button
                                  className="checkpoint-card store-row"
                                  key={location.id}
                                  onClick={() => selectStore(location.id)}
                                >
                                  <span className="checkpoint-icon">
                                    <Icon name="store" />
                                  </span>
                                  <span>
                                    <strong>{location.name}</strong>
                                    <small>{floor.label}</small>
                                  </span>
                                  <Icon name="arrow" />
                                </button>
                              ))}
                        </div>
                      ))}
                    </div>
                    {!account && (
                      <button className="demo-prompt" onClick={tryDemo}>
                        <span className="demo-prompt-icon">
                          <Icon name="sparkle" />
                        </span>
                        <span>
                          <strong>Lost near Rare Rabbit?</strong>
                          <small>Try a cross-floor recovery journey</small>
                        </span>
                        <Icon name="arrow" />
                      </button>
                    )}
                  </>
                )}
              </div>
              <div className="panel-footer">
                <button className="report-button" onClick={() => setDialog('report')}>
                  <Icon name="plus" />
                  {interior && locationContext ? 'Report an item here' : 'Report a lost item'}{' '}
                  <Icon name="arrow" />
                </button>
                <p>
                  <span />
                  {account
                    ? backend.state === 'connected'
                      ? 'Signed in · Server-backed claims'
                      : 'Recovery service unavailable'
                    : backend.state === 'connected'
                      ? 'Synthetic demo · Server-backed claims'
                      : 'Offline demo · Local only'}
                </p>
              </div>
            </aside>
          )}
        </main>
      ) : screen === 'staff' ? (
        <StaffDesk
          identity={account?.uid}
          mall={demoMall}
          connected={backend.state === 'connected'}
          onChanged={() => {
            void backend.refresh();
          }}
        />
      ) : (
        <main id="main" className="builder-screen">
          <div className="builder-heading">
            <div>
              <p className="eyebrow">LOCAL LAYOUT EDITOR</p>
              <h1>Layout studio</h1>
            </div>
            <button className="secondary-button" onClick={() => setScreen('explore')}>
              <Icon name="back" />
              Back to map
            </button>
          </div>
          <p className="builder-note">Changes apply to this tab. Routes update with your layout.</p>
          {(!account || account.staff) && backend.state === 'connected' && (
            <button
              className="secondary-button"
              disabled={backend.busy}
              onClick={async () => {
                try {
                  await api('/mall', {
                    method: 'PUT',
                    body: JSON.stringify(demoMall),
                    headers: staffHeaders('staff-demo'),
                  });
                  setNotice('Current layout saved to the recovery service.');
                } catch (error) {
                  setNotice((error as Error).message);
                }
              }}
            >
              Publish current tab layout to recovery service
            </button>
          )}
          {notice && <p role="status">{notice}</p>}
          <Suspense fallback={<Loader fullScreen={false} label="Opening the layout studio…" />}>
            <LayoutBuilder
              initialMall={demoMall}
              onApply={(next) => {
                if (backend.busy) {
                  setNotice('Wait for report processing before applying a layout.');
                  return;
                }
                closeInterior();
                setMall(next);
                setStoreId(undefined);
                setCheckpointId(undefined);
                setCategory(undefined);
                setRoute(undefined);
                setPlaying(false);
                setPanelView('discover');
                setFloorId(next.floors[0]?.id ?? '');
                setScreen('explore');
                setNotice('Layout applied. Routes updated.');
              }}
            />
          </Suspense>
        </main>
      )}
      <nav className="bottom-dock" aria-label="Explore navigation">
        <button
          aria-pressed={screen === 'explore' && !contextVisible}
          onClick={() => {
            closeInterior();
            setScreen('explore');
            setContextVisible(false);
          }}
        >
          Explore
        </button>
        <button aria-pressed={screen === 'explore' && contextVisible} onClick={() => openDirectory()}>
          Recover
        </button>
        <button disabled={backend.busy} onClick={() => setDialog('report')}>
          Report
        </button>
        {!onSignIn && (!account || account.staff) && (
          <button
            onClick={() => {
              closeInterior();
              setScreen('staff');
              setPlaying(false);
            }}
          >
            Staff
          </button>
        )}
        {(!account || account.staff) && (
          <button
            disabled={backend.busy}
            onClick={() => {
              closeInterior();
              setScreen('builder');
              setPlaying(false);
            }}
          >
            Studio
          </button>
        )}
      </nav>
      {dialog === 'activity' && (
        <Modal title="Agent activity" onClose={() => setDialog(undefined)}>
          <AiBadge
            demo={!account}
            connected={backend.state === 'connected'}
            health={backend.health}
            mode={backend.history[0]?.aiMode}
            busy={backend.busy}
            events={backend.events}
          />
          <AgentActivity events={backend.events} busy={backend.busy} error={backend.error} />
          {!onSignIn && backend.state !== 'connected' && (
            <button
              className="secondary-button"
              disabled={backend.state === 'connecting'}
              onClick={backend.reconnect}
            >
              Reconnect to backend
            </button>
          )}
        </Modal>
      )}
      {dialog === 'report' && (
        <Modal title="Report an item" onClose={() => setDialog(undefined)}>
          {backend.state === 'connected' ? (
            <>
              <LiveReportForm
                demo={!account}
                allowFound={!account || account.staff}
                mall={demoMall}
                initialFloorId={store?.floorId ?? floorId}
                initialStoreId={storeId}
                initialCheckpointId={interior ? nearby[0]?.checkpointId : checkpointId}
                locationContext={locationContext}
                claimantRef={claimantRef}
                busy={backend.busy}
                onSubmit={submitLive}
              />
              {backend.busy && <AgentActivity events={backend.events} busy error={backend.error} />}
            </>
          ) : account ? (
            <p role="status">{backend.error || 'Connecting to the authenticated recovery service…'}</p>
          ) : (
            <>
              <p className="form-error">
                {backend.state === 'connecting'
                  ? 'Connecting to the server…'
                  : 'Backend unavailable or layout sync failed. This form saves a local demo only; no report, image or claim is sent.'}
              </p>
              {onSignIn ? (
                <button className="secondary-button" onClick={onSignIn}>
                  Sign in to submit a report
                </button>
              ) : (
                <button
                  className="secondary-button"
                  disabled={backend.state === 'connecting'}
                  onClick={backend.reconnect}
                >
                  Reconnect for lost/found submissions and photo uploads
                </button>
              )}
              <ReportForm
                mall={demoMall}
                initialFloorId={store?.floorId ?? floorId}
                initialStoreId={storeId}
                locationContext={locationContext}
                existingIds={reports.map((report) => report.id)}
                onSubmit={submitReport}
              />
            </>
          )}
        </Modal>
      )}
      {dialog === 'reports' && (
        <Modal title="Your reports" onClose={() => setDialog(undefined)}>
          <RunResults
            mall={demoMall}
            runs={backend.history}
            onSelect={openResultItem}
            onVerify={(item, session, reportId) => {
              setDialog(undefined);
              openRecovery(item, session, reportId, true);
            }}
          />
          {account && (
            <AccountInbox
              open
              recent={backend.history}
              onUnread={setInboxUnread}
              onCheckpoint={(id) => {
                if (checkpoints.some((point) => point.id === id)) {
                  selectCheckpoint(id);
                  setDialog(undefined);
                } else setNotice('This checkpoint is unavailable on the current mall layout.');
              }}
            />
          )}
          {reports.length > 0 && (
            <p className="modal-description">Local-only demo reports below were not sent to the server.</p>
          )}
          {reports.length ? (
            reports.map((report) => {
              const matches = rankMatches(report, inventory, { mall: demoMall, graph: navGraph });
              const candidates = matches.flatMap((match) => {
                const item = inventory.find((i) => i.id === match.itemId);
                return item ? [{ item, match }] : [];
              });
              return (
                <article className="report-card" key={report.id}>
                  <span className="eyebrow">{categoryLabels[report.category]} · DEMO REPORT</span>
                  <h3>{report.description}</h3>
                  <p>
                    Last seen:{' '}
                    {stores.find((s) => s.id === report.lastSeenStoreId)?.name ??
                      floors.find((f) => f.id === report.lastSeenFloorId)?.label}
                  </p>
                  {candidates.length ? (
                    <>
                      <p>
                        {candidates.length} possible {candidates.length === 1 ? 'match' : 'matches'} based on
                        the details you shared. These suggestions do not prove ownership.
                      </p>
                      {candidates.map(({ item, match }) => (
                        <button
                          className="candidate-button"
                          title={match.reasons.join(' · ')}
                          key={item.id}
                          onClick={() => {
                            setStoreId(report.lastSeenStoreId);
                            selectCheckpoint(item.checkpointId);
                            setCategory(item.category);
                            setScreen('explore');
                            setDialog(undefined);
                          }}
                        >
                          {item.title}
                          <Icon name="arrow" />
                        </button>
                      ))}
                    </>
                  ) : (
                    <p>
                      No demo candidates fit the supplied details yet. Staff have not received this report.
                    </p>
                  )}
                </article>
              );
            })
          ) : backend.history.length ? null : (
            <div className="empty-state">
              <Icon name="bags" />
              <h3>A fresh start</h3>
              <p>You haven’t created a demo report yet.</p>
              <button className="primary-button" onClick={() => setDialog('report')}>
                Report a lost item
              </button>
            </div>
          )}
        </Modal>
      )}
      {recoveryItem && (
        <Modal
          title={claimContext.mode === 'server' ? 'Ownership verification' : 'Offline handoff simulation'}
          onClose={() => setRecoveryItem(undefined)}
        >
          {claimContext.mode === 'server' ? (
            <LiveClaim
              demo={!account}
              key={recoveryItem.id}
              item={recoveryItem}
              checkpointName={checkpoints.find((point) => point.id === recoveryItem.checkpointId)?.name}
              initial={claimContext.session}
              claimantRef={claimantRef}
              reportId={claimContext.reportId}
              onChanged={() => {
                void backend.refresh();
              }}
            />
          ) : (
            <>
              <div className="recovery-item-preview">
                <ItemArt item={recoveryItem} />
                <span>SYNTHETIC LOCAL ITEM</span>
              </div>
              <RecoveryFlow
                item={recoveryItem}
                checkpoint={checkpoints.find((point) => point.id === recoveryItem.checkpointId)}
                floorLabel={floorName(
                  checkpoints.find((point) => point.id === recoveryItem.checkpointId)?.floorId,
                )}
              />
            </>
          )}
        </Modal>
      )}
    </div>
  );
}
