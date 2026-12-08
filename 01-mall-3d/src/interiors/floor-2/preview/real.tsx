// Dev-only: the REAL integrated MallMap (Antigravity's renderer) on Floor 2. ?store=f2-sony selects a store.
import { createRoot } from 'react-dom/client';
import { useState } from 'react';
import { lexusMall } from '../../../lexusMall';
import { MallMap } from '../../../MallMap';

const q = new URLSearchParams(location.search);
function App() {
  const [store, setStore] = useState<string | undefined>(q.get('store') ?? undefined);
  return <MallMap mall={lexusMall} floorId={q.get('floor') ?? 'f2'} selectedStoreId={store} onStoreSelect={setStore} onCheckpointSelect={() => {}} />;
}
createRoot(document.getElementById('root')!).render(<App />);
