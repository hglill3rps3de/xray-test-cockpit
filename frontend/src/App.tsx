import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { Navigate, NavLink, Route, Routes, useLocation } from 'react-router-dom';
import { api } from './api';
import { Laden } from './components/ui';
import Ausfuehren from './pages/Ausfuehren';
import Einstellungen from './pages/Einstellungen';
import Execution from './pages/Execution';
import Plan from './pages/Plan';
import Start from './pages/Start';
import Durchfuehren from './pages/Durchfuehren';

export const useZugang = () => useQuery({ queryKey: ['zugang'], queryFn: api.zugang, staleTime: 5 * 60_000 });

const initialen = (n?: string) => (n ?? '?').split(/\s+/).map((t) => t[0]).join('').slice(0, 2).toUpperCase();

/** Ohne gültigen Jira- und Xray-Zugang leitet jede Seite auf die Einstellungen um. */
function MitZugang({ children }: { children: ReactNode }) {
  const z = useZugang();
  if (z.isLoading) return <Laden text="Prüfe Zugang …" />;
  if (!z.data?.jira.ok || !z.data?.xray.ok) return <Navigate to="/einstellungen" replace />;
  return <>{children}</>;
}

export default function App() {
  const z = useZugang();
  const ort = useLocation().pathname;
  return (
    <>
      <header className="top">
        <div className="marke"><div className="punkt">TC</div>Test Cockpit</div>
        <nav className="haupt">
          <NavLink to="/" className={ort.startsWith('/einstellungen') ? '' : 'aktiv'}>Tests</NavLink>
          <NavLink to="/einstellungen" className={({ isActive }) => (isActive ? 'aktiv' : '')}>Einstellungen</NavLink>
        </nav>
        {z.data?.jira.ok && (
          <div className="nutzer">
            <span>Angemeldet als <b>{z.data.jira.nutzer}</b></span>
            <div className="avatar">{initialen(z.data.jira.nutzer)}</div>
          </div>
        )}
      </header>
      <div className="welle" />
      <main>
        <Routes>
          <Route path="/einstellungen" element={<Einstellungen />} />
          <Route path="/" element={<MitZugang><Start /></MitZugang>} />
          <Route path="/plans/:key" element={<MitZugang><Plan /></MitZugang>} />
          <Route path="/plans/:key/ausfuehren" element={<MitZugang><Ausfuehren /></MitZugang>} />
          <Route path="/executions/:key" element={<MitZugang><Execution /></MitZugang>} />
          <Route path="/executions/:key/tests/:testKey" element={<MitZugang><Durchfuehren /></MitZugang>} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
      {z.data?.mock && <div className="mockup-band">Demo-Modus · Beispieldaten</div>}
    </>
  );
}
