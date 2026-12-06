import { useState } from 'react';
import { Check, Copy, ExternalLink, PauseCircle, PlayCircle, Trash2, X } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import type { ApkRecord, ShareLinkPublicView } from '../types';
import {
  buildDirectDownloadUrl,
  buildPublicLandingUrl,
  copyToClipboard,
  formatDateTime,
  getLinkStatus,
} from '../lib/format';

interface LinkDetailsModalProps {
  link: ShareLinkPublicView;
  apk: ApkRecord | undefined;
  onClose: () => void;
  onToggleRevoke: (link: ShareLinkPublicView) => Promise<void>;
  onDelete: (linkId: string) => Promise<void>;
  onOpenPreview: (token: string) => void;
}

export function LinkDetailsModal({
  link,
  apk,
  onClose,
  onToggleRevoke,
  onDelete,
  onOpenPreview,
}: LinkDetailsModalProps) {
  const [copiedType, setCopiedType] = useState<'landing' | 'direct' | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);

  const landingUrl = buildPublicLandingUrl(link.token);
  const directUrl = buildDirectDownloadUrl(link.token);
  const status = getLinkStatus(link);

  const handleCopy = async (text: string, type: 'landing' | 'direct') => {
    const ok = await copyToClipboard(text);
    if (ok) {
      setCopiedType(type);
      setTimeout(() => setCopiedType(null), 2000);
    }
  };

  const handleToggle = async () => {
    setBusy(true);
    try {
      await onToggleRevoke(link);
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    setBusy(true);
    try {
      await onDelete(link.id);
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="link-details-title"
    >
      <div className="w-full max-w-lg bg-white border border-slate-200 rounded-xl overflow-hidden max-h-[92vh] flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div className="min-w-0">
            <h2
              id="link-details-title"
              className="font-display text-lg font-semibold text-slate-900 truncate"
            >
              {link.label}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 truncate">
              {apk ? `${apk.appName} · v${apk.versionName}` : 'Build APK'} ·{' '}
              <span className={`font-medium ${status.toneClass}`}>{status.label}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="p-2 text-slate-400 hover:text-slate-700 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5 overflow-y-auto">
          <div className="flex flex-col sm:flex-row items-center gap-5 p-4 bg-slate-50 border border-slate-200 rounded-xl">
            <div className="p-3 bg-white border border-slate-200 rounded-lg shrink-0">
              <QRCodeSVG value={landingUrl} size={116} level="M" />
            </div>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs w-full">
              <div>
                <dt className="text-slate-500">Protección</dt>
                <dd className="font-medium text-slate-900 mt-0.5">
                  {link.hasPin ? 'Con PIN secreto' : 'Solo por token'}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Descargas</dt>
                <dd className="font-mono tabular-nums font-medium text-slate-900 mt-0.5">
                  {link.downloadCount} / {link.maxDownloads ?? '∞'}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Creado</dt>
                <dd className="font-mono tabular-nums text-slate-700 mt-0.5">
                  {formatDateTime(link.createdAt)}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Expira</dt>
                <dd className="font-mono tabular-nums text-slate-700 mt-0.5">
                  {link.expiresAt ? formatDateTime(link.expiresAt) : 'Sin caducidad'}
                </dd>
              </div>
            </dl>
          </div>

          <div className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Enlace de página privada (recomendado para enviar por chat/email)
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={landingUrl}
                  className="flex-1 h-10 px-3 text-xs font-mono text-slate-800 bg-slate-50 border border-slate-300 rounded-lg select-all"
                />
                <button
                  type="button"
                  onClick={() => handleCopy(landingUrl, 'landing')}
                  className="h-10 px-3.5 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                >
                  {copiedType === 'landing' ? (
                    <>
                      <Check className="w-3.5 h-3.5" /> Copiado
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" /> Copiar
                    </>
                  )}
                </button>
              </div>
            </div>

            {!link.hasPin && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Enlace de descarga directa del binario .apk
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={directUrl}
                    className="flex-1 h-10 px-3 text-xs font-mono text-slate-800 bg-slate-50 border border-slate-300 rounded-lg select-all"
                  />
                  <button
                    type="button"
                    onClick={() => handleCopy(directUrl, 'direct')}
                    className="h-10 px-3.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                  >
                    {copiedType === 'direct' ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600" /> Copiado
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" /> Copiar directo
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-200">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleToggle}
                disabled={busy}
                className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                {link.revoked ? (
                  <>
                    <PlayCircle className="w-4 h-4 text-emerald-600" /> Reactivar enlace
                  </>
                ) : (
                  <>
                    <PauseCircle className="w-4 h-4 text-amber-600" /> Revocar acceso
                  </>
                )}
              </button>

              {!confirmDelete ? (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  disabled={busy}
                  className="px-3 py-2 text-xs font-medium text-red-700 bg-white border border-red-200 hover:bg-red-50 rounded-lg flex items-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <Trash2 className="w-4 h-4" /> Eliminar
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleDelete}
                  disabled={busy}
                  className="px-3 py-2 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors whitespace-nowrap"
                >
                  Confirmar eliminación
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenPreview(link.token);
              }}
              className="px-3.5 py-2 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <ExternalLink className="w-3.5 h-3.5" /> Vista previa
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
