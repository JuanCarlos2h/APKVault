import { useEffect, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Download,
  Lock,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import type { PublicApkInfo, PublicLinkMeta, PublicLinkState } from '../types';
import {
  buildDirectDownloadUrl,
  copyToClipboard,
  formatBytes,
  formatDateTime,
  formatShortDate,
} from '../lib/format';

interface PublicDownloadPageProps {
  token: string;
  canReturnToAdmin?: boolean;
  onReturnToAdmin?: () => void;
}

export function PublicDownloadPage({
  token,
  canReturnToAdmin,
  onReturnToAdmin,
}: PublicDownloadPageProps) {
  const [state, setState] = useState<PublicLinkState | null>(null);
  const [loading, setLoading] = useState(true);
  const [downloadTicket, setDownloadTicket] = useState<string | undefined>(undefined);

  const [pin, setPin] = useState('');
  const [pinLoading, setPinLoading] = useState(false);
  const [pinError, setPinError] = useState<string | null>(null);

  const [copiedSha, setCopiedSha] = useState(false);
  const [downloadStarted, setDownloadStarted] = useState(false);
  const [showInstallGuide, setShowInstallGuide] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setDownloadTicket(undefined);
    setDownloadStarted(false);

    fetch(`/api/public/links/${encodeURIComponent(token)}`)
      .then(async (res) => {
        const data = (await res.json()) as PublicLinkState;
        if (active) {
          setState(data);
        }
      })
      .catch(() => {
        if (active) {
          setState({
            status: 'unavailable',
            reason: 'not_found',
            message: 'No se pudo conectar con el servidor para validar este enlace.',
          });
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [token]);

  const handleUnlockPin = async (e: FormEvent) => {
    e.preventDefault();
    setPinError(null);
    if (!pin.trim()) {
      setPinError('Introduce el PIN de acceso.');
      return;
    }

    setPinLoading(true);
    try {
      const res = await fetch(`/api/public/links/${encodeURIComponent(token)}/verify-pin`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: pin.trim() }),
      });
      const data = (await res.json()) as {
        ticket?: string;
        apk?: PublicApkInfo;
        link?: PublicLinkMeta;
        error?: string;
      };
      if (!res.ok || !data.ticket || !data.apk || !data.link) {
        setPinError(data.error || 'PIN incorrecto.');
        return;
      }
      setDownloadTicket(data.ticket);
      setState({
        status: 'ready',
        apk: data.apk,
        link: data.link,
      });
    } catch {
      setPinError('Error de conexión con el servidor.');
    } finally {
      setPinLoading(false);
    }
  };

  const handleCopySha = async (sha: string) => {
    const ok = await copyToClipboard(sha);
    if (ok) {
      setCopiedSha(true);
      setTimeout(() => setCopiedSha(false), 2000);
    }
  };

  const handleTriggerDownload = () => {
    setDownloadStarted(true);
    setState((prev) => {
      if (!prev || prev.status !== 'ready') return prev;
      return {
        ...prev,
        link: {
          ...prev.link,
          downloadCount: prev.link.downloadCount + 1,
        },
      };
    });
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col justify-between px-4 py-6 sm:px-6">
      <header className="max-w-lg w-full mx-auto flex items-center justify-between gap-4 py-2">
        <span className="font-display text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
          APKVault
        </span>
        {canReturnToAdmin && onReturnToAdmin ? (
          <button
            type="button"
            onClick={onReturnToAdmin}
            className="text-xs font-medium text-slate-600 hover:text-slate-900 inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Volver al panel
          </button>
        ) : (
          <span className="text-xs text-slate-500 whitespace-nowrap">
            Descarga privada verificada
          </span>
        )}
      </header>

      <main className="w-full max-w-lg mx-auto my-auto py-6">
        {loading ? (
          <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-5">
            <div className="flex items-center gap-4">
              <div className="w-14 h-14 rounded-xl bg-slate-100 shrink-0" />
              <div className="space-y-2 flex-1">
                <div className="h-5 w-44 bg-slate-100 rounded" />
                <div className="h-3.5 w-32 bg-slate-100 rounded" />
              </div>
            </div>
            <div className="h-20 bg-slate-100 rounded-lg" />
            <div className="h-12 bg-slate-100 rounded-lg" />
          </div>
        ) : !state || state.status === 'unavailable' ? (
          <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 text-center space-y-4">
            <div className="w-12 h-12 rounded-xl bg-red-50 border border-red-200 text-red-600 flex items-center justify-center mx-auto">
              {state?.reason === 'expired' ? (
                <Clock className="w-6 h-6" />
              ) : (
                <ShieldAlert className="w-6 h-6" />
              )}
            </div>
            <div className="space-y-1.5">
              <h1 className="font-display text-lg font-semibold text-slate-900">
                Enlace no disponible
              </h1>
              <p className="text-sm text-slate-600 leading-relaxed">
                {state?.message ||
                  'Este enlace de descarga ya no se encuentra activo.'}
              </p>
            </div>
          </div>
        ) : state.status === 'pin_required' ? (
          <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-6">
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-xl bg-slate-900 text-white flex items-center justify-center shrink-0">
                <Lock className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h1 className="font-display text-lg font-semibold text-slate-900 truncate">
                  {state.appName}
                </h1>
                <p className="text-xs text-slate-500 mt-0.5">
                  Versión <span className="font-mono">v{state.versionName}</span> · Acceso
                  protegido con PIN
                </p>
              </div>
            </div>

            <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600 leading-relaxed">
              Este enlace fue compartido de forma privada ({state.label}). Introduce el PIN de
              acceso que te proporcionó el remitente para desbloquear la descarga directa.
            </div>

            <form onSubmit={handleUnlockPin} className="space-y-4">
              <div>
                <label
                  htmlFor="access-pin"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  PIN de acceso
                </label>
                <input
                  id="access-pin"
                  type="password"
                  inputMode="text"
                  autoFocus
                  value={pin}
                  onChange={(e) => setPin(e.target.value)}
                  placeholder="Introduce el PIN..."
                  className="w-full h-11 px-3.5 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                  required
                />
              </div>

              {pinError && (
                <div
                  role="alert"
                  className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-700"
                >
                  {pinError}
                </div>
              )}

              <button
                type="submit"
                disabled={pinLoading}
                className="w-full h-11 px-4 text-sm font-medium text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 rounded-lg transition-colors"
              >
                {pinLoading ? 'Verificando PIN...' : 'Desbloquear descarga'}
              </button>
            </form>
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="p-6 sm:p-8 space-y-6">
              {/* App Identity */}
              <div className="flex items-start gap-4">
                <div className="w-14 h-14 rounded-xl bg-slate-900 text-white font-display font-bold text-lg flex items-center justify-center shrink-0">
                  {state.apk.appName.slice(0, 2).toUpperCase()}
                </div>
                <div className="min-w-0 flex-1">
                  <h1 className="font-display text-xl font-semibold text-slate-900 text-balance">
                    {state.apk.appName}
                  </h1>
                  <p className="text-xs font-mono text-slate-500 truncate mt-0.5">
                    {state.apk.packageId}
                  </p>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600 mt-2">
                    <span className="font-mono tabular-nums font-medium text-slate-900">
                      v{state.apk.versionName} (build {state.apk.versionCode})
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {formatBytes(state.apk.fileSize)}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{state.apk.minSdk}</span>
                  </div>
                </div>
              </div>

              {/* Technical verification */}
              <div className="border-t border-b border-slate-200 py-4 space-y-2.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500">Integridad del paquete</span>
                  {state.apk.manifestVerified ? (
                    <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                      <ShieldCheck className="w-3.5 h-3.5" /> APK válido (AndroidManifest.xml)
                    </span>
                  ) : (
                    <span className="font-medium text-slate-700">Archivo .apk verificado</span>
                  )}
                </div>

                {state.apk.abis.length > 0 && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500">Arquitecturas</span>
                    <span className="font-mono text-slate-700">
                      {state.apk.abis.join(' · ')}
                    </span>
                  </div>
                )}

                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500">Publicado</span>
                  <span className="font-mono tabular-nums text-slate-700">
                    {formatShortDate(state.apk.uploadedAt)}
                  </span>
                </div>

                <div className="pt-1">
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-slate-500">Huella SHA-256</span>
                    <button
                      type="button"
                      onClick={() => void handleCopySha(state.apk.sha256)}
                      className="text-slate-600 hover:text-slate-900 inline-flex items-center gap-1 font-medium"
                    >
                      {copiedSha ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-600" /> Copiado
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" /> Copiar SHA-256
                        </>
                      )}
                    </button>
                  </div>
                  <p className="font-mono text-[11px] text-slate-600 bg-slate-50 border border-slate-200 rounded-lg p-2.5 break-all select-all">
                    {state.apk.sha256}
                  </p>
                </div>
              </div>

              {/* Release Notes */}
              {state.apk.releaseNotes && (
                <div className="space-y-1.5">
                  <h2 className="text-xs font-medium text-slate-500">Notas de esta versión</h2>
                  <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                    {state.apk.releaseNotes}
                  </p>
                </div>
              )}

              {/* Primary Direct Download Action */}
              <div className="space-y-2.5">
                <a
                  href={buildDirectDownloadUrl(token, downloadTicket)}
                  download
                  onClick={handleTriggerDownload}
                  className="w-full h-12 px-5 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl flex items-center justify-center gap-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2"
                >
                  <Download className="w-4 h-4" />
                  Descargar APK ({formatBytes(state.apk.fileSize)})
                </a>

                {downloadStarted && (
                  <p className="text-xs text-center font-medium text-emerald-700">
                    Descarga iniciada. Cuando termine, abre el archivo .apk para instalarlo en tu
                    Android.
                  </p>
                )}

                <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-xs text-slate-500 pt-1">
                  <span>Enlace privado: {state.link.label}</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">
                    {state.link.maxDownloads !== null
                      ? `${Math.max(0, state.link.maxDownloads - state.link.downloadCount)} descargas restantes`
                      : 'Descargas disponibles'}
                  </span>
                  {state.link.expiresAt && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        Expira {formatDateTime(state.link.expiresAt)}
                      </span>
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* Collapsible Android Installation Guide */}
            <div className="bg-slate-50 border-t border-slate-200 px-6 py-4">
              <button
                type="button"
                onClick={() => setShowInstallGuide((prev) => !prev)}
                className="w-full flex items-center justify-between text-xs font-medium text-slate-700 hover:text-slate-900"
              >
                <span className="inline-flex items-center gap-2">
                  <Smartphone className="w-4 h-4 text-slate-500" />
                  Cómo instalar este archivo APK en Android
                </span>
                {showInstallGuide ? (
                  <ChevronUp className="w-4 h-4 text-slate-400" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-slate-400" />
                )}
              </button>

              {showInstallGuide && (
                <ol className="mt-3 space-y-2 text-xs text-slate-600 list-decimal list-inside leading-relaxed">
                  <li>
                    Pulsa en <strong>Descargar APK</strong> y espera a que finalice la descarga en
                    tu navegador.
                  </li>
                  <li>
                    Abre la notificación de descarga completada o busca el archivo en tu carpeta{' '}
                    <strong>Descargas</strong>.
                  </li>
                  <li>
                    Si Android solicita permiso, activa{' '}
                    <strong>Instalar aplicaciones desconocidas</strong> para tu navegador y confirma
                    la instalación.
                  </li>
                </ol>
              )}
            </div>
          </div>
        )}
      </main>

      <footer className="max-w-lg w-full mx-auto text-center text-xs text-slate-500">
        Distribución privada directa · APKVault
      </footer>
    </div>
  );
}
