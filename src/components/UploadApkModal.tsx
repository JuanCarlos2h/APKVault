import { useState, useRef, type DragEvent, type FormEvent } from 'react';
import { FileArchive, Upload, X } from 'lucide-react';
import type { ApkRecord } from '../types';
import { formatBytes } from '../lib/format';

interface UploadApkModalProps {
  token: string;
  onClose: () => void;
  onUploaded: (apk: ApkRecord) => void;
}

function guessMetadataFromFilename(filename: string) {
  const base = filename.replace(/\.apk$/i, '').trim();
  const verMatch = base.match(/[-_ ]v?(\d+(?:\.\d+){1,3}(?:-[a-zA-Z0-9]+)?)$/i);
  if (verMatch) {
    const versionName = verMatch[1];
    const namePart = base.slice(0, verMatch.index).replace(/[-_]+/g, ' ').trim();
    return {
      appName: namePart || 'Mi Aplicación',
      versionName,
    };
  }
  return {
    appName: base.replace(/[-_]+/g, ' ').trim() || 'Mi Aplicación',
    versionName: '1.0.0',
  };
}

export function UploadApkModal({ token, onClose, onUploaded }: UploadApkModalProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [dragActive, setDragActive] = useState(false);

  const [appName, setAppName] = useState('');
  const [packageId, setPackageId] = useState('');
  const [versionName, setVersionName] = useState('');
  const [versionCode, setVersionCode] = useState('1');
  const [minSdk, setMinSdk] = useState('Android 8.0+ (API 26)');
  const [releaseNotes, setReleaseNotes] = useState('');

  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const handleSelectFile = (selected: File | null) => {
    setError(null);
    if (!selected) return;
    if (!selected.name.toLowerCase().endsWith('.apk')) {
      setError('Selecciona un archivo con extensión .apk válido.');
      return;
    }
    setFile(selected);
    const guessed = guessMetadataFromFilename(selected.name);
    if (!appName) setAppName(guessed.appName);
    if (!versionName) setVersionName(guessed.versionName);
    if (!packageId) {
      const slug = guessed.appName
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '')
        .slice(0, 20);
      setPackageId(`com.app.${slug || 'android'}`);
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    const dropped = e.dataTransfer.files?.[0] || null;
    handleSelectFile(dropped);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!file) {
      setError('Debes seleccionar un archivo .apk para subir.');
      return;
    }
    setError(null);
    setUploading(true);
    setProgress(0);

    const formData = new FormData();
    formData.append('apk', file);
    formData.append('appName', appName.trim());
    formData.append('packageId', packageId.trim());
    formData.append('versionName', versionName.trim());
    formData.append('versionCode', versionCode.trim());
    formData.append('minSdk', minSdk.trim());
    formData.append('releaseNotes', releaseNotes.trim());

    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/admin/apks');
    xhr.setRequestHeader('Authorization', `Bearer ${token}`);

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) {
        setProgress(Math.round((event.loaded / event.total) * 100));
      }
    };

    xhr.onload = () => {
      setUploading(false);
      try {
        const data = JSON.parse(xhr.responseText);
        if (xhr.status >= 200 && xhr.status < 300 && data.apk) {
          onUploaded(data.apk);
        } else {
          setError(data.error || 'No se pudo procesar el archivo APK.');
        }
      } catch {
        setError('Respuesta inesperada del servidor al subir el APK.');
      }
    };

    xhr.onerror = () => {
      setUploading(false);
      setError('Error de red al intentar subir el archivo.');
    };

    xhr.send(formData);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="upload-apk-title"
    >
      <div className="w-full max-w-xl bg-white border border-slate-200 rounded-xl overflow-hidden max-h-[92vh] flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div>
            <h2 id="upload-apk-title" className="font-display text-lg font-semibold text-slate-900">
              Subir nueva compilación APK
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Se verificará la integridad del paquete y su huella SHA-256 automáticamente
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={uploading}
            aria-label="Cerrar ventana"
            className="p-2 text-slate-400 hover:text-slate-700 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5 overflow-y-auto">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={handleDrop}
            onClick={() => !uploading && fileInputRef.current?.click()}
            className={`border-2 border-dashed rounded-xl p-6 text-center cursor-pointer transition-colors ${
              dragActive
                ? 'border-emerald-600 bg-emerald-50/50'
                : file
                  ? 'border-emerald-300 bg-emerald-50/30'
                  : 'border-slate-300 hover:border-slate-400 bg-slate-50/50'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".apk,application/vnd.android.package-archive"
              className="hidden"
              onChange={(e) => handleSelectFile(e.target.files?.[0] || null)}
            />
            {file ? (
              <div className="flex items-center justify-center gap-3 text-left">
                <div className="w-10 h-10 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                  <FileArchive className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900 truncate">{file.name}</p>
                  <p className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                    {formatBytes(file.size)} · Haz clic para cambiar archivo
                  </p>
                </div>
              </div>
            ) : (
              <div className="flex flex-col items-center gap-2">
                <div className="w-10 h-10 rounded-lg bg-white border border-slate-200 text-slate-600 flex items-center justify-center">
                  <Upload className="w-5 h-5" />
                </div>
                <p className="text-sm font-medium text-slate-800">
                  Arrastra tu archivo .apk aquí o haz clic para seleccionarlo
                </p>
                <p className="text-xs text-slate-500">Tamaño máximo permitido: 250 MB</p>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Nombre de la aplicación
              </label>
              <input
                type="text"
                value={appName}
                onChange={(e) => setAppName(e.target.value)}
                placeholder="Ej. Mi App Cliente"
                className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Package ID (Bundle)
              </label>
              <input
                type="text"
                value={packageId}
                onChange={(e) => setPackageId(e.target.value)}
                placeholder="com.empresa.app"
                className="w-full h-10 px-3 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Versión (versionName)
              </label>
              <input
                type="text"
                value={versionName}
                onChange={(e) => setVersionName(e.target.value)}
                placeholder="1.0.0"
                className="w-full h-10 px-3 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Número de build (versionCode)
              </label>
              <input
                type="number"
                min={1}
                value={versionCode}
                onChange={(e) => setVersionCode(e.target.value)}
                className="w-full h-10 px-3 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Android mínimo compatible
            </label>
            <input
              type="text"
              value={minSdk}
              onChange={(e) => setMinSdk(e.target.value)}
              placeholder="Android 8.0+ (API 26)"
              className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Notas de la versión (visible para quien descargue)
            </label>
            <textarea
              rows={3}
              value={releaseNotes}
              onChange={(e) => setReleaseNotes(e.target.value)}
              placeholder="Correcciones de errores, nuevas funciones para pruebas..."
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600 resize-none"
            />
          </div>

          {uploading && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs text-slate-600">
                <span>Subiendo y verificando paquete APK...</span>
                <span className="font-mono tabular-nums font-medium">{progress}%</span>
              </div>
              <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-emerald-600 transition-all duration-150"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>
          )}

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
              disabled={uploading}
              className="px-4 py-2 text-sm font-medium text-slate-700 hover:text-slate-900 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={uploading || !file}
              className="px-4 py-2 text-sm font-medium text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap"
            >
              {uploading ? 'Subiendo...' : 'Subir APK'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
