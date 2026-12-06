import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Activity,
  Check,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  KeyRound,
  Link2,
  LogOut,
  Menu,
  Package,
  Plus,
  QrCode,
  Search,
  Shield,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  AdminOverviewResponse,
  ApkRecord,
  DownloadLogRecord,
  ShareLinkPublicView,
} from '../types';
import {
  buildDirectDownloadUrl,
  buildPublicLandingUrl,
  copyToClipboard,
  formatBytes,
  formatDateTime,
  formatShortDate,
  getLinkStatus,
} from '../lib/format';
import { UploadApkModal } from './UploadApkModal';
import { CreateLinkModal } from './CreateLinkModal';
import { LinkDetailsModal } from './LinkDetailsModal';
import { EditApkModal } from './EditApkModal';

type SectionKey = 'builds' | 'links' | 'logs' | 'security';

interface AdminDashboardProps {
  token: string;
  usesEnvPasscode: boolean;
  onLogout: () => void;
  onOpenPublicPreview: (token: string) => void;
}

export function AdminDashboard({
  token,
  usesEnvPasscode,
  onLogout,
  onOpenPublicPreview,
}: AdminDashboardProps) {
  const [section, setSection] = useState<SectionKey>('builds');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [apks, setApks] = useState<ApkRecord[]>([]);
  const [links, setLinks] = useState<ShareLinkPublicView[]>([]);
  const [logs, setLogs] = useState<DownloadLogRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [linkFilter, setLinkFilter] = useState<'all' | 'active' | 'inactive'>('all');

  const [showUploadModal, setShowUploadModal] = useState(false);
  const [createLinkForApk, setCreateLinkForApk] = useState<ApkRecord | null>(null);
  const [editingApk, setEditingApk] = useState<ApkRecord | null>(null);
  const [inspectingLink, setInspectingLink] = useState<ShareLinkPublicView | null>(null);
  const [confirmDeleteApkId, setConfirmDeleteApkId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Password change form state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [pwMessage, setPwMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [pwSaving, setPwSaving] = useState(false);

  const fetchOverview = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await fetch('/api/admin/overview', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        onLogout();
        return;
      }
      const data = (await res.json()) as AdminOverviewResponse & { error?: string };
      if (!res.ok) {
        setLoadError(data.error || 'No se pudieron cargar los datos.');
        return;
      }
      setApks(data.apks);
      setLinks(data.links);
      setLogs(data.logs);
    } catch {
      setLoadError('Error de conexión con el servidor.');
    } finally {
      setLoading(false);
    }
  }, [token, onLogout]);

  useEffect(() => {
    void fetchOverview();
  }, [fetchOverview]);

  const apkMap = useMemo(() => {
    const map = new Map<string, ApkRecord>();
    for (const apk of apks) map.set(apk.id, apk);
    return map;
  }, [apks]);

  const stats = useMemo(() => {
    const activeLinksCount = links.filter((l) => getLinkStatus(l).code === 'active').length;
    const totalDownloads = apks.reduce((acc, a) => acc + a.totalDownloads, 0);
    const totalBytes = apks.reduce((acc, a) => acc + a.fileSize, 0);
    return {
      buildsCount: apks.length,
      activeLinksCount,
      totalDownloads,
      totalBytes,
    };
  }, [apks, links]);

  const filteredApks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return apks;
    return apks.filter(
      (a) =>
        a.appName.toLowerCase().includes(q) ||
        a.packageId.toLowerCase().includes(q) ||
        a.versionName.toLowerCase().includes(q) ||
        a.sha256.toLowerCase().includes(q)
    );
  }, [apks, searchQuery]);

  const filteredLinks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return links.filter((link) => {
      const status = getLinkStatus(link);
      if (linkFilter === 'active' && status.code !== 'active') return false;
      if (linkFilter === 'inactive' && status.code === 'active') return false;
      if (!q) return true;
      const apk = apkMap.get(link.apkId);
      return (
        link.label.toLowerCase().includes(q) ||
        link.token.toLowerCase().includes(q) ||
        (apk?.appName.toLowerCase().includes(q) ?? false) ||
        (apk?.versionName.toLowerCase().includes(q) ?? false)
      );
    });
  }, [links, linkFilter, searchQuery, apkMap]);

  const handleDeleteApk = async (apkId: string) => {
    const res = await fetch(`/api/admin/apks/${encodeURIComponent(apkId)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) {
      setApks((prev) => prev.filter((item) => item.id !== apkId));
      setLinks((prev) => prev.filter((item) => item.apkId !== apkId));
      setConfirmDeleteApkId(null);
    }
  };

  const handleToggleRevoke = async (link: ShareLinkPublicView) => {
    const res = await fetch(`/api/admin/links/${encodeURIComponent(link.id)}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ revoked: !link.revoked }),
    });
    if (res.ok) {
      const data = await res.json();
      setLinks((prev) => prev.map((item) => (item.id === link.id ? data.link : item)));
      setInspectingLink((prev) => (prev && prev.id === link.id ? data.link : prev));
    }
  };

  const handleDeleteLink = async (linkId: string) => {
    const res = await fetch(`/api/admin/links/${encodeURIComponent(linkId)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) {
      setLinks((prev) => prev.filter((item) => item.id !== linkId));
    }
  };

  const handleCopyUrl = async (id: string, url: string) => {
    const ok = await copyToClipboard(url);
    if (ok) {
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1800);
    }
  };

  const handlePasswordChange = async (e: FormEvent) => {
    e.preventDefault();
    setPwMessage(null);
    if (newPassword.length < 8) {
      setPwMessage({ type: 'err', text: 'La nueva contraseña debe tener al menos 8 caracteres.' });
      return;
    }
    setPwSaving(true);
    try {
      const res = await fetch('/api/auth/change-password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const data = await res.json();
      if (!res.ok) {
        setPwMessage({ type: 'err', text: data.error || 'No se pudo actualizar la contraseña.' });
        return;
      }
      setCurrentPassword('');
      setNewPassword('');
      setPwMessage({ type: 'ok', text: 'Contraseña actualizada correctamente.' });
    } catch {
      setPwMessage({ type: 'err', text: 'Error de conexión con el servidor.' });
    } finally {
      setPwSaving(false);
    }
  };

  const sectionLabels: Record<SectionKey, string> = {
    builds: 'Builds APK',
    links: 'Enlaces Privados',
    logs: 'Registro de Descargas',
    security: 'Seguridad',
  };

  const navItems: Array<{ key: SectionKey; label: string; icon: typeof Package; count?: number }> =
    [
      { key: 'builds', label: 'Builds APK', icon: Package, count: apks.length },
      { key: 'links', label: 'Enlaces Privados', icon: Link2, count: links.length },
      { key: 'logs', label: 'Descargas', icon: Activity, count: logs.length },
      { key: 'security', label: 'Seguridad', icon: Shield },
    ];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col lg:flex-row">
      {/* Sidebar Desktop */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-white border-r border-slate-200">
        <div className="h-16 px-6 flex items-center border-b border-slate-200">
          <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">
            APKVault
          </span>
        </div>

        <nav className="flex-1 px-3 py-5 space-y-1" aria-label="Navegación principal">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = section === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setSection(item.key)}
                className={`w-full flex items-center justify-between px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-slate-100 text-slate-900'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className={`w-4 h-4 ${active ? 'text-emerald-600' : 'text-slate-400'}`} />
                  {item.label}
                </span>
                {typeof item.count === 'number' && (
                  <span className="text-xs font-mono tabular-nums text-slate-400">
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-200">
          <button
            type="button"
            onClick={onLogout}
            className="w-full flex items-center gap-2.5 px-3 py-2.5 text-sm font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
          >
            <LogOut className="w-4 h-4 text-slate-400" />
            Cerrar sesión
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-64 max-w-[80vw] bg-white border-r border-slate-200 flex flex-col z-10">
            <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200">
              <span className="font-display text-lg font-bold text-slate-900">APKVault</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Cerrar menú"
                className="p-2 text-slate-500"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = section === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => {
                      setSection(item.key);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center justify-between px-3 py-2.5 text-sm font-medium rounded-lg ${
                      active ? 'bg-slate-100 text-slate-900' : 'text-slate-600'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className={`w-4 h-4 ${active ? 'text-emerald-600' : 'text-slate-400'}`} />
                      {item.label}
                    </span>
                    {typeof item.count === 'number' && (
                      <span className="text-xs font-mono tabular-nums text-slate-400">
                        {item.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
            <div className="p-3 border-t border-slate-200">
              <button
                type="button"
                onClick={onLogout}
                className="w-full flex items-center gap-2.5 px-3 py-2.5 text-sm font-medium text-slate-600 hover:text-slate-900 rounded-lg"
              >
                <LogOut className="w-4 h-4 text-slate-400" />
                Cerrar sesión
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Top Header */}
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-8 flex items-center justify-between gap-8 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Abrir navegación"
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-lg"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm truncate">
              <span className="text-slate-500 hidden sm:inline">Distribución</span>
              <span className="text-slate-300 hidden sm:inline">/</span>
              <span className="font-display font-semibold text-slate-900 truncate">
                {sectionLabels[section]}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setShowUploadModal(true)}
              className="px-4 py-2 text-sm font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2"
            >
              <Upload className="w-4 h-4" />
              Subir APK
            </button>
          </div>
        </header>

        <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-8 py-6 sm:py-8 space-y-6">
          {/* Summary KPI Strip */}
          <section
            aria-label="Resumen de distribución"
            className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-slate-200"
          >
            <div className="p-4 sm:p-5">
              <p className="text-xs text-slate-500">Compilaciones APK</p>
              <p className="font-display text-2xl font-semibold text-slate-900 tabular-nums mt-1">
                {stats.buildsCount}
              </p>
            </div>
            <div className="p-4 sm:p-5">
              <p className="text-xs text-slate-500">Enlaces activos</p>
              <p className="font-display text-2xl font-semibold text-slate-900 tabular-nums mt-1">
                {stats.activeLinksCount}
              </p>
            </div>
            <div className="p-4 sm:p-5">
              <p className="text-xs text-slate-500">Descargas totales</p>
              <p className="font-display text-2xl font-semibold text-slate-900 tabular-nums mt-1">
                {stats.totalDownloads}
              </p>
            </div>
            <div className="p-4 sm:p-5">
              <p className="text-xs text-slate-500">Almacenamiento usado</p>
              <p className="font-display text-2xl font-semibold text-slate-900 tabular-nums mt-1">
                {formatBytes(stats.totalBytes)}
              </p>
            </div>
          </section>

          {loadError && (
            <div
              role="alert"
              className="p-4 bg-red-50 border border-red-200 rounded-xl text-sm text-red-700 flex items-center justify-between gap-4"
            >
              <span>{loadError}</span>
              <button
                type="button"
                onClick={() => void fetchOverview()}
                className="px-3 py-1.5 text-xs font-medium bg-white border border-red-300 rounded-lg hover:bg-red-50 whitespace-nowrap"
              >
                Reintentar
              </button>
            </div>
          )}

          {/* SECTION: BUILDS APK */}
          {section === 'builds' && (
            <section className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h1 className="font-display text-xl font-semibold text-slate-900">
                    Repositorio privado de APKs
                  </h1>
                  <p className="text-sm text-slate-500 mt-0.5">
                    Sube tus paquetes compilados y genera enlaces individuales para cada destinatario.
                  </p>
                </div>

                <div className="relative w-full sm:w-72">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Buscar app, versión o SHA-256..."
                    className="w-full h-10 pl-9 pr-3 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                  />
                </div>
              </div>

              {loading ? (
                <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
                  {[1, 2, 3].map((row) => (
                    <div key={row} className="p-5 flex items-center justify-between gap-4">
                      <div className="space-y-2 flex-1">
                        <div className="h-4 w-48 bg-slate-100 rounded" />
                        <div className="h-3 w-72 bg-slate-100 rounded" />
                      </div>
                      <div className="h-9 w-28 bg-slate-100 rounded-lg" />
                    </div>
                  ))}
                </div>
              ) : filteredApks.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
                  <div className="w-12 h-12 rounded-xl bg-slate-100 text-slate-500 flex items-center justify-center mx-auto mb-3">
                    <Package className="w-6 h-6" />
                  </div>
                  <h2 className="font-display text-base font-semibold text-slate-900">
                    {apks.length === 0
                      ? 'Todavía no has subido ningún archivo APK'
                      : 'No hay resultados para tu búsqueda'}
                  </h2>
                  <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
                    {apks.length === 0
                      ? 'Sube tu primer paquete .apk para obtener su huella SHA-256 y crear enlaces privados de descarga directa.'
                      : 'Prueba con otro nombre de aplicación, versión o identificador de paquete.'}
                  </p>
                  {apks.length === 0 && (
                    <button
                      type="button"
                      onClick={() => setShowUploadModal(true)}
                      className="mt-5 px-4 py-2 text-sm font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg inline-flex items-center gap-2 transition-colors"
                    >
                      <Upload className="w-4 h-4" /> Subir primer APK
                    </button>
                  )}
                </div>
              ) : (
                <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
                  {filteredApks.map((apk) => {
                    const apkLinks = links.filter((l) => l.apkId === apk.id);
                    const activeCount = apkLinks.filter(
                      (l) => getLinkStatus(l).code === 'active'
                    ).length;
                    return (
                      <div
                        key={apk.id}
                        className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-slate-50/60 transition-colors"
                      >
                        <div className="min-w-0 space-y-1.5">
                          <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
                            <h3 className="font-display text-base font-semibold text-slate-900">
                              {apk.appName}
                            </h3>
                            <span className="text-xs font-mono tabular-nums text-slate-600">
                              v{apk.versionName} (build {apk.versionCode})
                            </span>
                            {apk.manifestVerified && (
                              <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                                <ShieldCheck className="w-3.5 h-3.5" /> AndroidManifest verificado
                              </span>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                            <span className="font-mono text-slate-600">{apk.packageId}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">{formatBytes(apk.fileSize)}</span>
                            <span aria-hidden="true">·</span>
                            <span>{apk.minSdk}</span>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums">
                              {activeCount} {activeCount === 1 ? 'enlace activo' : 'enlaces activos'}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums">{apk.totalDownloads} descargas</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">
                              Subido {formatShortDate(apk.uploadedAt)}
                            </span>
                          </div>

                          <div className="flex items-center gap-2 text-xs text-slate-500 pt-0.5">
                            <span className="font-mono truncate max-w-xs sm:max-w-md">
                              SHA-256: {apk.sha256}
                            </span>
                            <button
                              type="button"
                              onClick={() => void handleCopyUrl(`sha-${apk.id}`, apk.sha256)}
                              className="text-slate-500 hover:text-slate-900 inline-flex items-center gap-1 whitespace-nowrap"
                              title="Copiar huella SHA-256"
                            >
                              {copiedId === `sha-${apk.id}` ? (
                                <Check className="w-3.5 h-3.5 text-emerald-600" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => setCreateLinkForApk(apk)}
                            className="px-3.5 py-2 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                          >
                            <Plus className="w-3.5 h-3.5" /> Crear enlace privado
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingApk(apk)}
                            className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                          >
                            <Edit3 className="w-3.5 h-3.5" /> Editar
                          </button>

                          {confirmDeleteApkId === apk.id ? (
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => void handleDeleteApk(apk.id)}
                                className="px-3 py-2 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors whitespace-nowrap"
                              >
                                Confirmar
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteApkId(null)}
                                className="px-2.5 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 rounded-lg"
                              >
                                Cancelar
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteApkId(apk.id)}
                              aria-label={`Eliminar ${apk.appName}`}
                              className="p-2 text-slate-400 hover:text-red-600 border border-slate-200 rounded-lg hover:border-red-200 transition-colors"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* SECTION: PRIVATE LINKS */}
          {section === 'links' && (
            <section className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h1 className="font-display text-xl font-semibold text-slate-900">
                    Enlaces privados de distribución
                  </h1>
                  <p className="text-sm text-slate-500 mt-0.5">
                    Copia enlaces directos, revisa códigos QR o revoca accesos en cualquier momento.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
                    {(
                      [
                        { id: 'all', label: 'Todos' },
                        { id: 'active', label: 'Activos' },
                        { id: 'inactive', label: 'Inactivos' },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setLinkFilter(tab.id)}
                        className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                          linkFilter === tab.id
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>

                  <div className="relative w-full sm:w-64">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Filtrar por destinatario o app..."
                      className="w-full h-9 pl-9 pr-3 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                    />
                  </div>
                </div>
              </div>

              {filteredLinks.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
                  <div className="w-12 h-12 rounded-xl bg-slate-100 text-slate-500 flex items-center justify-center mx-auto mb-3">
                    <Link2 className="w-6 h-6" />
                  </div>
                  <h2 className="font-display text-base font-semibold text-slate-900">
                    No hay enlaces privados en esta vista
                  </h2>
                  <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
                    Selecciona un build APK y pulsa "Crear enlace privado" para generar una URL
                    segura con caducidad, PIN opcional o límite de descargas.
                  </p>
                  <button
                    type="button"
                    onClick={() => setSection('builds')}
                    className="mt-5 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors"
                  >
                    Ir a Builds APK
                  </button>
                </div>
              ) : (
                <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                        <th className="py-3 px-5">Destinatario y App</th>
                        <th className="py-3 px-4">Estado</th>
                        <th className="py-3 px-4">Protección</th>
                        <th className="py-3 px-4 text-right">Descargas</th>
                        <th className="py-3 px-4">Caducidad</th>
                        <th className="py-3 px-5 text-right">Acciones</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 text-sm">
                      {filteredLinks.map((link) => {
                        const apk = apkMap.get(link.apkId);
                        const status = getLinkStatus(link);
                        const landingUrl = buildPublicLandingUrl(link.token);
                        const directUrl = buildDirectDownloadUrl(link.token);
                        return (
                          <tr key={link.id} className="hover:bg-slate-50/70 transition-colors">
                            <td className="py-3.5 px-5">
                              <div className="font-medium text-slate-900">{link.label}</div>
                              <div className="text-xs text-slate-500 mt-0.5">
                                {apk ? `${apk.appName} · v${apk.versionName}` : 'APK eliminado'}
                              </div>
                            </td>
                            <td className="py-3.5 px-4">
                              <span className={`text-xs font-medium ${status.toneClass}`}>
                                {status.label}
                              </span>
                            </td>
                            <td className="py-3.5 px-4 text-xs text-slate-600">
                              {link.hasPin ? 'PIN requerido' : 'Token privado'}
                            </td>
                            <td className="py-3.5 px-4 text-right font-mono tabular-nums text-xs text-slate-700">
                              {link.downloadCount} / {link.maxDownloads ?? '∞'}
                            </td>
                            <td className="py-3.5 px-4 font-mono tabular-nums text-xs text-slate-500 whitespace-nowrap">
                              {link.expiresAt ? formatShortDate(link.expiresAt) : 'Sin caducidad'}
                            </td>
                            <td className="py-3.5 px-5">
                              <div className="flex items-center justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => void handleCopyUrl(`land-${link.id}`, landingUrl)}
                                  className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md inline-flex items-center gap-1 whitespace-nowrap"
                                  title="Copiar enlace seguro de descarga"
                                >
                                  {copiedId === `land-${link.id}` ? (
                                    <>
                                      <Check className="w-3.5 h-3.5 text-emerald-600" /> Copiado
                                    </>
                                  ) : (
                                    <>
                                      <Copy className="w-3.5 h-3.5" /> Link
                                    </>
                                  )}
                                </button>
                                {!link.hasPin && (
                                  <button
                                    type="button"
                                    onClick={() => void handleCopyUrl(`dir-${link.id}`, directUrl)}
                                    className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md inline-flex items-center gap-1 whitespace-nowrap"
                                    title="Copiar URL de descarga directa del archivo .apk"
                                  >
                                    {copiedId === `dir-${link.id}` ? (
                                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                                    ) : (
                                      <Download className="w-3.5 h-3.5" />
                                    )}
                                    Directo
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => setInspectingLink(link)}
                                  aria-label="Ver QR y detalles"
                                  className="p-1.5 text-slate-500 hover:text-slate-900 border border-slate-200 rounded-md"
                                >
                                  <QrCode className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onOpenPublicPreview(link.token)}
                                  aria-label="Abrir vista de descarga"
                                  className="p-1.5 text-slate-500 hover:text-slate-900 border border-slate-200 rounded-md"
                                >
                                  <ExternalLink className="w-4 h-4" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}

          {/* SECTION: DOWNLOAD LOGS */}
          {section === 'logs' && (
            <section className="space-y-4">
              <div>
                <h1 className="font-display text-xl font-semibold text-slate-900">
                  Registro de descargas
                </h1>
                <p className="text-sm text-slate-500 mt-0.5">
                  Auditoría cronológica de descargas completadas mediante enlaces privados.
                </p>
              </div>

              {logs.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
                  <div className="w-12 h-12 rounded-xl bg-slate-100 text-slate-500 flex items-center justify-center mx-auto mb-3">
                    <Activity className="w-6 h-6" />
                  </div>
                  <h2 className="font-display text-base font-semibold text-slate-900">
                    Sin descargas registradas todavía
                  </h2>
                  <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
                    Cuando alguien descargue un APK a través de un enlace privado, verás la fecha,
                    versión y dispositivo aquí.
                  </p>
                </div>
              ) : (
                <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                        <th className="py-3 px-5">Fecha y hora</th>
                        <th className="py-3 px-4">Aplicación</th>
                        <th className="py-3 px-4">Enlace utilizado</th>
                        <th className="py-3 px-5">Dispositivo</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 text-sm">
                      {logs.map((log) => (
                        <tr key={log.id} className="hover:bg-slate-50/70 transition-colors">
                          <td className="py-3 px-5 font-mono tabular-nums text-xs text-slate-600 whitespace-nowrap">
                            {formatDateTime(log.downloadedAt)}
                          </td>
                          <td className="py-3 px-4">
                            <span className="font-medium text-slate-900">{log.apkName}</span>{' '}
                            <span className="text-xs font-mono text-slate-500">
                              v{log.versionName}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-xs text-slate-700">{log.linkLabel}</td>
                          <td className="py-3 px-5 text-xs text-slate-500">{log.deviceSummary}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}

          {/* SECTION: SECURITY */}
          {section === 'security' && (
            <section className="space-y-6 max-w-2xl">
              <div>
                <h1 className="font-display text-xl font-semibold text-slate-900">
                  Seguridad y privacidad
                </h1>
                <p className="text-sm text-slate-500 mt-0.5">
                  Control de acceso del administrador y garantías de distribución privada.
                </p>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                <div className="flex items-start gap-3">
                  <div className="w-9 h-9 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center shrink-0">
                    <ShieldCheck className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="font-display text-base font-semibold text-slate-900">
                      Aislamiento de enlaces privados
                    </h2>
                    <p className="text-sm text-slate-600 mt-1 leading-relaxed">
                      Cada enlace utiliza un token criptográfico aleatorio de 192 bits. Quien recibe
                      un enlace solo puede acceder al APK específico asignado, nunca al listado de
                      otros builds ni al panel de administración.
                    </p>
                  </div>
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-6">
                <div className="flex items-center gap-2.5 mb-4">
                  <KeyRound className="w-5 h-5 text-slate-700" />
                  <h2 className="font-display text-base font-semibold text-slate-900">
                    Contraseña de administrador
                  </h2>
                </div>

                {usesEnvPasscode ? (
                  <p className="text-sm text-slate-600 leading-relaxed">
                    La contraseña de acceso está configurada mediante la variable de entorno{' '}
                    <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">
                      ADMIN_PASSCODE
                    </code>
                    . Para cambiarla, actualiza el secreto en la configuración del entorno y
                    reinicia el servidor.
                  </p>
                ) : (
                  <form onSubmit={handlePasswordChange} className="space-y-4 max-w-md">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1.5">
                        Contraseña actual
                      </label>
                      <input
                        type="password"
                        value={currentPassword}
                        onChange={(e) => setCurrentPassword(e.target.value)}
                        className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1.5">
                        Nueva contraseña (mínimo 8 caracteres)
                      </label>
                      <input
                        type="password"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                        required
                      />
                    </div>

                    {pwMessage && (
                      <div
                        className={`p-3 rounded-lg text-xs font-medium border ${
                          pwMessage.type === 'ok'
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                            : 'bg-red-50 border-red-200 text-red-700'
                        }`}
                      >
                        {pwMessage.text}
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={pwSaving}
                      className="px-4 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-lg transition-colors"
                    >
                      {pwSaving ? 'Actualizando...' : 'Actualizar contraseña'}
                    </button>
                  </form>
                )}
              </div>
            </section>
          )}
        </main>
      </div>

      {/* Modals */}
      {showUploadModal && (
        <UploadApkModal
          token={token}
          onClose={() => setShowUploadModal(false)}
          onUploaded={(apk) => {
            setApks((prev) => [apk, ...prev]);
            setShowUploadModal(false);
            setSection('builds');
          }}
        />
      )}

      {createLinkForApk && (
        <CreateLinkModal
          token={token}
          apk={createLinkForApk}
          onClose={() => setCreateLinkForApk(null)}
          onCreated={(newLink) => {
            setLinks((prev) => [newLink, ...prev]);
          }}
        />
      )}

      {editingApk && (
        <EditApkModal
          token={token}
          apk={editingApk}
          onClose={() => setEditingApk(null)}
          onUpdated={(updated) => {
            setApks((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
            setEditingApk(null);
          }}
        />
      )}

      {inspectingLink && (
        <LinkDetailsModal
          link={inspectingLink}
          apk={apkMap.get(inspectingLink.apkId)}
          onClose={() => setInspectingLink(null)}
          onToggleRevoke={handleToggleRevoke}
          onDelete={handleDeleteLink}
          onOpenPreview={onOpenPublicPreview}
        />
      )}
    </div>
  );
}
