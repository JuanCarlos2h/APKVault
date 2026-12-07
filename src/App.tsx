import { useCallback, useEffect, useState } from 'react';
import type { AuthStatusResponse } from './types';
import { AuthScreen } from './components/AuthScreen';
import { AdminDashboard } from './components/AdminDashboard';
import { PublicDownloadPage } from './components/PublicDownloadPage';

function extractTokenFromPath(pathname: string): string | null {
  const match = pathname.match(/^\/d\/([^/]+)\/?$/);
  return match ? decodeURIComponent(match[1]) : null;
}

export default function App() {
  const [pathname, setPathname] = useState<string>(() => window.location.pathname);
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [authStatus, setAuthStatus] = useState<AuthStatusResponse | null>(null);
  const [authLoading, setAuthLoading] = useState(true);

  const publicToken = extractTokenFromPath(pathname);

  useEffect(() => {
    const onPopState = () => setPathname(window.location.pathname);
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const refreshAuthStatus = useCallback(async (bearer?: string | null) => {
    setAuthLoading(true);
    try {
      const res = await fetch('/api/auth/status', {
        cache: 'no-store',
        headers: bearer ? { Authorization: `Bearer ${bearer}` } : undefined,
      });
      const data = (await res.json()) as AuthStatusResponse;
      setAuthStatus(data);
      if (!data.authenticated && bearer) {
        setAdminToken(null);
      }
    } catch {
      setAuthStatus({ authenticated: false, needsSetup: false, usesEnvPasscode: false });
    } finally {
      setAuthLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!publicToken) {
      void refreshAuthStatus(null);
    } else {
      setAuthLoading(false);
    }
  }, [publicToken, refreshAuthStatus]);

  const navigateTo = (nextPath: string) => {
    if (window.location.pathname !== nextPath) {
      window.history.pushState({}, '', nextPath);
      setPathname(nextPath);
    }
  };

  if (publicToken) {
    return (
      <PublicDownloadPage
        token={publicToken}
        canReturnToAdmin={Boolean(adminToken)}
        onReturnToAdmin={() => navigateTo('/')}
      />
    );
  }

  if (authLoading || !authStatus) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <p className="text-sm text-slate-500">Cargando APKVault...</p>
      </div>
    );
  }

  if (!adminToken) {
    return (
      <AuthScreen
        needsSetup={authStatus.needsSetup}
        usesEnvPasscode={authStatus.usesEnvPasscode}
        onAuthenticated={(token) => {
          setAdminToken(token);
          setAuthStatus({
            authenticated: true,
            needsSetup: false,
            usesEnvPasscode: authStatus.usesEnvPasscode,
          });
        }}
      />
    );
  }

  return (
    <AdminDashboard
      token={adminToken}
      usesEnvPasscode={authStatus.usesEnvPasscode}
      onLogout={() => {
        setAdminToken(null);
        void refreshAuthStatus();
      }}
      onOpenPublicPreview={(token) => navigateTo(`/d/${encodeURIComponent(token)}`)}
    />
  );
}
