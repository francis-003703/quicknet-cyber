import { useEffect, useState } from 'react';
import { BusinessSettings, Holiday, Receipt, ServiceItem, Task, User, WorkingHour } from './types';
import { apiFetch } from './utils/api';
import { PublicHome } from './components/PublicHome';
import { AuthModal } from './components/AuthModal';
import { PaymentModal } from './components/PaymentModal';
import { ReceiptModal } from './components/ReceiptModal';
import { WorkspaceShell } from './components/WorkspaceShell';

export default function App() {
  const [loading, setLoading] = useState(true);
  const [settings, setSettings] = useState<BusinessSettings | null>(null);
  const [workingHours, setWorkingHours] = useState<WorkingHour[]>([]);
  const [holidays, setHolidays] = useState<Holiday[]>([]);
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [isOpenNow, setIsOpenNow] = useState(true);

  // In-memory auth session (never persisted in localStorage/sessionStorage)
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [verificationHint, setVerificationHint] = useState<string | undefined>(undefined);
  const [needsAdminSetup, setNeedsAdminSetup] = useState(false);
  const [hasEnvPasscode, setHasEnvPasscode] = useState(false);
  const [workspaceRefreshKey, setWorkspaceRefreshKey] = useState(0);

  const [viewMode, setViewMode] = useState<'public' | 'workspace'>('public');
  const [authModalTab, setAuthModalTab] = useState<'login' | 'register' | 'claim' | null>(null);
  const [payingTask, setPayingTask] = useState<Task | null>(null);
  const [activeReceipt, setActiveReceipt] = useState<Receipt | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  async function loadBootstrap() {
    try {
      const [boot, bs] = await Promise.all([
        apiFetch('/api/public/bootstrap'),
        apiFetch<{ needsAdminSetup: boolean; hasEnvPasscode?: boolean }>('/api/auth/bootstrap-status'),
      ]);
      setSettings(boot.settings);
      setWorkingHours(boot.workingHours);
      setHolidays(boot.holidays);
      setServices(boot.services);
      setIsOpenNow(boot.isOpenNow);
      setNeedsAdminSetup(bs.needsAdminSetup);
      setHasEnvPasscode(Boolean(bs.hasEnvPasscode));
    } catch {
      // handled gracefully
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadBootstrap();
  }, []);

  if (loading || !settings) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-500">
        Loading QuickNet Cyber Digital Services...
      </div>
    );
  }

  function handleLogout() {
    setToken(null);
    setUser(null);
    setVerificationHint(undefined);
    setPayingTask(null);
    setActiveReceipt(null);
    setViewMode('public');
    setToast('You have been logged out.');
  }

  return (
    <>
      {toast && (
        <div className="no-print fixed right-5 bottom-5 z-50 max-w-sm rounded-xl border border-emerald-200 bg-slate-900 px-4 py-3 text-xs text-white shadow-lg">
          <div className="flex items-center justify-between gap-4">
            <span>{toast}</span>
            <button type="button" onClick={() => setToast(null)} className="text-slate-400 hover:text-white">
              Dismiss
            </button>
          </div>
        </div>
      )}

      {viewMode === 'workspace' && user && token ? (
        <WorkspaceShell
          user={user}
          token={token}
          verificationHint={verificationHint}
          settings={settings}
          workingHours={workingHours}
          holidays={holidays}
          services={services}
          refreshKey={workspaceRefreshKey}
          onRefreshBootstrap={loadBootstrap}
          onExitToPublic={() => setViewMode('public')}
          onLogout={handleLogout}
          onOpenPaymentModal={(t) => setPayingTask(t)}
          onOpenReceiptModal={(r) => setActiveReceipt(r)}
          onUserUpdated={(u) => setUser(u)}
        />
      ) : (
        <PublicHome
          settings={settings}
          workingHours={workingHours}
          holidays={holidays}
          services={services}
          isOpenNow={isOpenNow}
          user={user}
          token={token}
          needsAdminSetup={needsAdminSetup}
          onOpenAuth={(tab = 'login') => setAuthModalTab(tab)}
          onEnterWorkspace={() => setViewMode('workspace')}
          onLogout={handleLogout}
          onOpenPaymentModal={(t) => setPayingTask(t)}
        />
      )}

      {authModalTab && (
        <AuthModal
          needsAdminSetup={needsAdminSetup}
          hasEnvPasscode={hasEnvPasscode}
          initialTab={authModalTab}
          onClose={() => setAuthModalTab(null)}
          onSuccess={(newToken, newUser, verHint) => {
            setToken(newToken);
            setUser(newUser);
            setVerificationHint(verHint);
            setNeedsAdminSetup(false);
            setAuthModalTab(null);
            setViewMode('workspace');
          }}
        />
      )}

      {payingTask && (
        <PaymentModal
          task={payingTask}
          settings={settings}
          token={token}
          onClose={() => setPayingTask(null)}
          onPaymentSuccess={(receipt, message) => {
            setPayingTask(null);
            setToast(message);
            setWorkspaceRefreshKey((k) => k + 1);
            if (receipt) setActiveReceipt(receipt);
          }}
        />
      )}

      {activeReceipt && (
        <ReceiptModal
          receipt={activeReceipt}
          settings={settings}
          onClose={() => setActiveReceipt(null)}
        />
      )}
    </>
  );
}
