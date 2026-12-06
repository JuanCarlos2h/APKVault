import { useState, type FormEvent } from 'react';
import { Check, Copy, Link2, Lock, X } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import type { ApkRecord, ShareLinkPublicView } from '../types';
import {
  buildDirectDownloadUrl,
  buildPublicLandingUrl,
  copyToClipboard,
} from '../lib/format';

interface CreateLinkModalProps {
  token: string;
  apk: ApkRecord;
  onClose: () => void;
  onCreated: (link: ShareLinkPublicView) => void;
}

export function CreateLinkModal({ token, apk, onClose, onCreated }: CreateLinkModalProps) {
  const [label, setLabel] = useState('');
  const [pin, setPin] = useState('');
  const [expiresInHours, setExpiresInHours] = useState<string>('168'); // 7 days default
  const [maxDownloads, setMaxDownloads] = useState<string>('10');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdLink, setCreatedLink] = useState<ShareLinkPublicView | null>(null);
  const [copiedType, setCopiedType] = useState<'landing' | 'direct' | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (pin.trim() && (pin.trim().length < 4 || pin.trim().length > 24)) {
      setError('Si usas PIN de acceso, debe tener entre 4 y 24 caracteres.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/admin/links', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          apkId: apk.id,
          label: label.trim() || 'Enlace privado',
          pin: pin.trim() || undefined,
          expiresInHours: expiresInHours === 'never' ? null : Number(expiresInHours),
          maxDownloads: maxDownloads === 'unlimited' ? null : Number(maxDownloads),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'No se pudo generar el enlace privado.');
        return;
      }
      setCreatedLink(data.link);
      onCreated(data.link);
    } catch {
      setError('Error de conexión con el servidor.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopy = async (text: string, type: 'landing' | 'direct') => {
    const ok = await copyToClipboard(text);
    if (ok) {
      setCopiedType(type);
      setTimeout(() => setCopiedType(null), 2000);
    }
  };

  const landingUrl = createdLink ? buildPublicLandingUrl(createdLink.token) : '';
  const directUrl = createdLink ? buildDirectDownloadUrl(createdLink.token) : '';

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-link-title"
    >
      <div className="w-full max-w-lg bg-white border border-slate-200 rounded-xl overflow-hidden max-h-[92vh] flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div>
            <h2 id="create-link-title" className="font-display text-lg font-semibold text-slate-900">
              {createdLink ? 'Enlace privado generado' : 'Crear enlace privado de descarga'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {apk.appName} · v{apk.versionName}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar ventana"
            className="p-2 text-slate-400 hover:text-slate-700 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {createdLink ? (
          <div className="p-6 space-y-5 overflow-y-auto">
            <div className="flex flex-col sm:flex-row items-center gap-5 p-4 bg-slate-50 border border-slate-200 rounded-xl">
              <div className="p-3 bg-white border border-slate-200 rounded-lg shrink-0">
                <QRCodeSVG value={landingUrl} size={112} level="M" />
              </div>
              <div className="text-center sm:text-left space-y-1.5">
                <p className="text-sm font-semibold text-slate-900">{createdLink.label}</p>
                <p className="text-xs text-slate-600">
                  Escanea este código QR desde un teléfono Android para abrir la descarga privada.
                </p>
                <p className="text-xs text-slate-500 font-mono">
                  {createdLink.hasPin ? 'Protegido con PIN' : 'Acceso directo por token'} ·{' '}
                  {createdLink.maxDownloads
                    ? `Máx. ${createdLink.maxDownloads} descargas`
                    : 'Sin límite de descargas'}
                </p>
              </div>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Enlace seguro para compartir (página de descarga + verificación)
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

              {!createdLink.hasPin && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Enlace de descarga directa del archivo .apk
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
                      className="h-10 px-3.5 text-xs font-medium text-slate-700 hover:text-slate-900 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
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

            <div className="flex justify-end pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors"
              >
                Listo
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-6 space-y-4 overflow-y-auto">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Etiqueta o destinatario
              </label>
              <input
                type="text"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="Ej. Cliente Juan · Equipo QA · Beta cerrada"
                className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                PIN o clave de acceso opcional
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={pin}
                  onChange={(e) => setPin(e.target.value)}
                  placeholder="Dejar vacío para descarga directa sin PIN"
                  className="w-full h-10 pl-9 pr-3 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                />
              </div>
              <p className="text-xs text-slate-500 mt-1">
                Si defines un PIN (4+ caracteres), el destinatario deberá ingresarlo antes de descargar.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Caducidad del enlace
                </label>
                <select
                  value={expiresInHours}
                  onChange={(e) => setExpiresInHours(e.target.value)}
                  className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                >
                  <option value="24">24 horas</option>
                  <option value="72">3 días</option>
                  <option value="168">7 días</option>
                  <option value="720">30 días</option>
                  <option value="never">Sin expiración</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Límite de descargas
                </label>
                <select
                  value={maxDownloads}
                  onChange={(e) => setMaxDownloads(e.target.value)}
                  className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                >
                  <option value="1">1 descarga (uso único)</option>
                  <option value="5">5 descargas</option>
                  <option value="10">10 descargas</option>
                  <option value="25">25 descargas</option>
                  <option value="100">100 descargas</option>
                  <option value="unlimited">Ilimitadas</option>
                </select>
              </div>
            </div>

            {error && (
              <div
                role="alert"
                className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-700"
              >
                {error}
              </div>
            )}

            <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2 text-sm font-medium text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 rounded-lg flex items-center gap-2 transition-colors whitespace-nowrap"
              >
                <Link2 className="w-4 h-4" />
                {submitting ? 'Generando...' : 'Generar enlace privado'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
