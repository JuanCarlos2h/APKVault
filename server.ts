import 'dotenv/config';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import multer from 'multer';
import AdmZip from 'adm-zip';

interface ApkRecord {
  id: string;
  appName: string;
  packageId: string;
  versionName: string;
  versionCode: number;
  minSdk: string;
  releaseNotes: string;
  originalFilename: string;
  storedFilename: string;
  fileSize: number;
  sha256: string;
  manifestVerified: boolean;
  abis: string[];
  entryCount: number;
  uploadedAt: string;
  totalDownloads: number;
}

interface ShareLinkInternal {
  id: string;
  apkId: string;
  token: string;
  label: string;
  pinHash: string | null;
  expiresAt: string | null;
  maxDownloads: number | null;
  downloadCount: number;
  revoked: boolean;
  createdAt: string;
}

interface DownloadLogRecord {
  id: string;
  apkId: string;
  apkName: string;
  versionName: string;
  linkId: string;
  linkLabel: string;
  downloadedAt: string;
  deviceSummary: string;
}

interface StoreData {
  adminPasswordHash: string | null;
  apks: ApkRecord[];
  links: ShareLinkInternal[];
  logs: DownloadLogRecord[];
}

const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = path.resolve(process.cwd(), 'data');
const APKS_DIR = path.resolve(DATA_DIR, 'apks');
const TMP_DIR = path.resolve(DATA_DIR, 'tmp');
const STORE_PATH = path.resolve(DATA_DIR, 'store.json');

const SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16
    ? process.env.SESSION_SECRET
    : crypto.randomBytes(32).toString('hex');

const MAX_APK_BYTES = 250 * 1024 * 1024; // 250 MB

fs.mkdirSync(APKS_DIR, { recursive: true });
fs.mkdirSync(TMP_DIR, { recursive: true });

function readStore(): StoreData {
  try {
    if (!fs.existsSync(STORE_PATH)) {
      const empty: StoreData = {
        adminPasswordHash: null,
        apks: [],
        links: [],
        logs: [],
      };
      writeStore(empty);
      return empty;
    }
    const raw = fs.readFileSync(STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoreData>;
    return {
      adminPasswordHash: typeof parsed.adminPasswordHash === 'string' ? parsed.adminPasswordHash : null,
      apks: Array.isArray(parsed.apks) ? parsed.apks : [],
      links: Array.isArray(parsed.links) ? parsed.links : [],
      logs: Array.isArray(parsed.logs) ? parsed.logs : [],
    };
  } catch {
    return {
      adminPasswordHash: null,
      apks: [],
      links: [],
      logs: [],
    };
  }
}

function writeStore(data: StoreData): void {
  const tmpPath = `${STORE_PATH}.${crypto.randomUUID()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpPath, STORE_PATH);
}

function resolveApkPath(storedFilename: string): string {
  if (!/^[a-f0-9-]+\.apk$/i.test(storedFilename)) {
    throw new Error('Nombre de archivo interno inválido');
  }
  const resolved = path.resolve(APKS_DIR, storedFilename);
  if (!resolved.startsWith(APKS_DIR + path.sep)) {
    throw new Error('Ruta fuera del directorio permitido');
  }
  return resolved;
}

function hashSecret(secret: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(secret, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifySecret(secret: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, hexHash] = parts;
  if (!salt || !hexHash) return false;
  try {
    const expected = Buffer.from(hexHash, 'hex');
    const actual = crypto.scryptSync(secret, salt, 64);
    if (expected.length !== actual.length) return false;
    return crypto.timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

function safeEqualStrings(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function signToken(payload: Record<string, unknown>, ttlSeconds: number): string {
  const data = {
    ...payload,
    exp: Date.now() + ttlSeconds * 1000,
  };
  const encoded = Buffer.from(JSON.stringify(data), 'utf8').toString('base64url');
  const signature = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${signature}`;
}

function verifyToken(token: string): Record<string, unknown> | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, signature] = parts;
  if (!encoded || !signature) return null;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  if (!safeEqualStrings(signature, expectedSig)) {
    return null;
  }
  try {
    const decoded = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as Record<string, unknown>;
    if (typeof decoded.exp !== 'number' || decoded.exp <= Date.now()) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

function extractBearerToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  return authHeader.slice('Bearer '.length).trim();
}

function getEnvPasscode(): string {
  const raw = (process.env.ADMIN_PASSCODE || '').trim();
  if (
    raw.length >= 2 &&
    ((raw.startsWith('"') && raw.endsWith('"')) || (raw.startsWith("'") && raw.endsWith("'")))
  ) {
    return raw.slice(1, -1).trim();
  }
  return raw;
}

function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  res.setHeader('Cache-Control', 'no-store');
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Sesión requerida. Inicia sesión como administrador.' });
    return;
  }
  const payload = verifyToken(token);
  if (!payload || payload.role !== 'admin') {
    res.status(401).json({ error: 'Sesión expirada o inválida. Vuelve a iniciar sesión.' });
    return;
  }
  next();
}

function sanitizeDownloadFilename(appName: string, versionName: string): string {
  const cleanName = appName
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || 'app';
  const cleanVer = versionName
    .replace(/[^a-zA-Z0-9._-]+/g, '')
    .slice(0, 24);
  return cleanVer ? `${cleanName}-v${cleanVer}.apk` : `${cleanName}.apk`;
}

function summarizeUserAgent(uaRaw: string | undefined): string {
  const ua = uaRaw || '';
  let os = 'Dispositivo desconocido';
  if (/Android/i.test(ua)) {
    const match = ua.match(/Android\s+([\d.]+)/i);
    os = match ? `Android ${match[1]}` : 'Android';
  } else if (/iPhone|iPad|iOS/i.test(ua)) {
    os = 'iOS';
  } else if (/Windows/i.test(ua)) {
    os = 'Windows';
  } else if (/Mac OS X|Macintosh/i.test(ua)) {
    os = 'macOS';
  } else if (/Linux/i.test(ua)) {
    os = 'Linux';
  } else if (/curl|wget|okhttp/i.test(ua)) {
    os = 'Cliente CLI / HTTP';
  }

  let browser = '';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/Chrome\//i.test(ua) && !/Edg\//i.test(ua)) browser = 'Chrome';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = 'Safari';

  return browser ? `${os} · ${browser}` : os;
}

function parseApkDefaultsFromFilename(filename: string): { appName: string; versionName: string } {
  const base = filename.replace(/\.apk$/i, '').trim();
  const verMatch = base.match(/[-_ ]v?(\d+(?:\.\d+){1,3}(?:-[a-zA-Z0-9]+)?)$/i);
  if (verMatch) {
    const versionName = verMatch[1];
    const namePart = base.slice(0, verMatch.index).replace(/[-_]+/g, ' ').trim();
    return {
      appName: namePart || 'Aplicación Android',
      versionName,
    };
  }
  return {
    appName: base.replace(/[-_]+/g, ' ').trim() || 'Aplicación Android',
    versionName: '1.0.0',
  };
}

function computeFileSha256(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex')));
    stream.on('error', reject);
  });
}

function inspectApkArchive(filePath: string): {
  validZip: boolean;
  manifestVerified: boolean;
  abis: string[];
  entryCount: number;
} {
  try {
    const fd = fs.openSync(filePath, 'r');
    const header = Buffer.alloc(4);
    const bytesRead = fs.readSync(fd, header, 0, 4, 0);
    fs.closeSync(fd);
    if (bytesRead < 4 || header[0] !== 0x50 || header[1] !== 0x4b) {
      return { validZip: false, manifestVerified: false, abis: [], entryCount: 0 };
    }
    const zip = new AdmZip(filePath);
    const entries = zip.getEntries();
    const manifestVerified = entries.some((e) => e.entryName === 'AndroidManifest.xml');
    const abiSet = new Set<string>();
    for (const entry of entries) {
      const match = entry.entryName.match(/^lib\/([^/]+)\//);
      if (match && match[1]) {
        abiSet.add(match[1]);
      }
    }
    return {
      validZip: true,
      manifestVerified,
      abis: Array.from(abiSet).sort(),
      entryCount: entries.length,
    };
  } catch {
    return { validZip: false, manifestVerified: false, abis: [], entryCount: 0 };
  }
}

function stripLinkPin(link: ShareLinkInternal) {
  return {
    id: link.id,
    apkId: link.apkId,
    token: link.token,
    label: link.label,
    hasPin: Boolean(link.pinHash),
    expiresAt: link.expiresAt,
    maxDownloads: link.maxDownloads,
    downloadCount: link.downloadCount,
    revoked: link.revoked,
    createdAt: link.createdAt,
  };
}

function evaluateLinkAvailability(
  link: ShareLinkInternal | undefined,
  apk: ApkRecord | undefined
):
  | { ok: true; link: ShareLinkInternal; apk: ApkRecord }
  | {
      ok: false;
      statusCode: number;
      reason: 'not_found' | 'revoked' | 'expired' | 'limit_reached';
      message: string;
    } {
  if (!link || !apk) {
    return {
      ok: false,
      statusCode: 404,
      reason: 'not_found',
      message: 'Este enlace privado no existe o el archivo APK fue eliminado.',
    };
  }
  if (link.revoked) {
    return {
      ok: false,
      statusCode: 410,
      reason: 'revoked',
      message: 'El administrador revocó el acceso a este enlace de descarga.',
    };
  }
  if (link.expiresAt && new Date(link.expiresAt).getTime() <= Date.now()) {
    return {
      ok: false,
      statusCode: 410,
      reason: 'expired',
      message: 'Este enlace privado ha caducado. Solicita un enlace actualizado.',
    };
  }
  if (link.maxDownloads !== null && link.downloadCount >= link.maxDownloads) {
    return {
      ok: false,
      statusCode: 410,
      reason: 'limit_reached',
      message: 'Este enlace alcanzó el límite máximo de descargas permitidas.',
    };
  }
  return { ok: true, link, apk };
}

// Per-token PIN rate limiter
const pinAttempts = new Map<string, { count: number; resetAt: number }>();

function checkPinRateLimit(token: string): boolean {
  const now = Date.now();
  const entry = pinAttempts.get(token);
  if (!entry || entry.resetAt <= now) {
    return true;
  }
  return entry.count < 6;
}

function recordFailedPin(token: string): void {
  const now = Date.now();
  const entry = pinAttempts.get(token);
  if (!entry || entry.resetAt <= now) {
    pinAttempts.set(token, { count: 1, resetAt: now + 10 * 60 * 1000 });
  } else {
    entry.count += 1;
  }
}

function clearPinAttempts(token: string): void {
  pinAttempts.delete(token);
}

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, TMP_DIR),
    filename: (_req, _file, cb) => cb(null, `${crypto.randomUUID()}.upload`),
  }),
  limits: {
    fileSize: MAX_APK_BYTES,
  },
  fileFilter: (_req, file, cb) => {
    if (!file.originalname.toLowerCase().endsWith('.apk')) {
      cb(new Error('Solo se permiten archivos con extensión .apk'));
      return;
    }
    cb(null, true);
  },
});

async function startServer() {
  const app = express();
  app.set('trust proxy', true);
  app.use(express.json({ limit: '1mb' }));

  // --- AUTH ROUTES ---
  app.get('/api/auth/status', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const store = readStore();
    const envPass = getEnvPasscode();
    const usesEnvPasscode = envPass.length > 0;
    const needsSetup = !usesEnvPasscode && !store.adminPasswordHash;

    const token = extractBearerToken(req);
    const payload = token ? verifyToken(token) : null;
    const authenticated = Boolean(payload && payload.role === 'admin');

    res.json({
      authenticated,
      needsSetup,
      usesEnvPasscode,
    });
  });

  app.post('/api/auth/setup', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const envPass = getEnvPasscode();
    const store = readStore();
    if (envPass.length > 0 || store.adminPasswordHash) {
      res.status(403).json({ error: 'La contraseña de administrador ya está configurada.' });
      return;
    }
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (password.length < 8 || password.length > 128) {
      res.status(400).json({ error: 'La contraseña debe tener entre 8 y 128 caracteres.' });
      return;
    }
    store.adminPasswordHash = hashSecret(password);
    writeStore(store);

    const token = signToken({ role: 'admin' }, 12 * 60 * 60);
    res.json({ token });
  });

  app.post('/api/auth/login', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!password) {
      res.status(400).json({ error: 'Introduce tu contraseña de administrador.' });
      return;
    }

    const envPass = getEnvPasscode();
    const store = readStore();

    let valid = false;
    if (envPass.length > 0) {
      valid =
        safeEqualStrings(password, envPass) ||
        safeEqualStrings(password.trim(), envPass);
    } else if (store.adminPasswordHash) {
      valid = verifySecret(password, store.adminPasswordHash);
    } else {
      res.status(409).json({ error: 'Debes configurar la contraseña inicial primero.' });
      return;
    }

    if (!valid) {
      res.status(401).json({
        error:
          envPass.length > 0
            ? 'Contraseña incorrecta. Verifica la clave exacta configurada en ADMIN_PASSCODE.'
            : 'Contraseña incorrecta.',
      });
      return;
    }

    const token = signToken({ role: 'admin' }, 12 * 60 * 60);
    res.json({ token });
  });

  app.post('/api/auth/change-password', requireAdmin, (req, res) => {
    if (getEnvPasscode().length > 0) {
      res.status(400).json({
        error: 'La contraseña está gestionada por la variable de entorno ADMIN_PASSCODE.',
      });
      return;
    }
    const currentPassword =
      typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

    if (newPassword.length < 8 || newPassword.length > 128) {
      res.status(400).json({ error: 'La nueva contraseña debe tener entre 8 y 128 caracteres.' });
      return;
    }

    const store = readStore();
    if (!store.adminPasswordHash || !verifySecret(currentPassword, store.adminPasswordHash)) {
      res.status(401).json({ error: 'La contraseña actual no es correcta.' });
      return;
    }

    store.adminPasswordHash = hashSecret(newPassword);
    writeStore(store);
    res.json({ ok: true });
  });

  // --- ADMIN PROTECTED ROUTES ---
  app.get('/api/admin/overview', requireAdmin, (_req, res) => {
    const store = readStore();
    res.json({
      apks: [...store.apks].sort(
        (a, b) => new Date(b.uploadedAt).getTime() - new Date(a.uploadedAt).getTime()
      ),
      links: [...store.links]
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
        .map(stripLinkPin),
      logs: [...store.logs]
        .sort((a, b) => new Date(b.downloadedAt).getTime() - new Date(a.downloadedAt).getTime())
        .slice(0, 150),
    });
  });

  app.post('/api/admin/apks', requireAdmin, (req, res) => {
    upload.single('apk')(req, res, async (err: unknown) => {
      if (err) {
        const message =
          err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE'
            ? 'El archivo supera el límite máximo permitido de 250 MB.'
            : err instanceof Error
              ? err.message
              : 'Error al recibir el archivo APK.';
        res.status(400).json({ error: message });
        return;
      }

      const uploadedFile = req.file;
      if (!uploadedFile) {
        res.status(400).json({ error: 'No se adjuntó ningún archivo .apk.' });
        return;
      }

      const tempPath = uploadedFile.path;
      const cleanupTemp = () => {
        try {
          if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath);
        } catch {
          // ignore cleanup errors
        }
      };

      try {
        const inspection = inspectApkArchive(tempPath);
        if (!inspection.validZip) {
          cleanupTemp();
          res.status(400).json({
            error:
              'El archivo no tiene una estructura válida de paquete APK (archivo ZIP de Android).',
          });
          return;
        }

        const sha256 = await computeFileSha256(tempPath);
        const defaults = parseApkDefaultsFromFilename(uploadedFile.originalname);

        const rawAppName =
          typeof req.body?.appName === 'string' ? req.body.appName.trim() : '';
        const rawPackageId =
          typeof req.body?.packageId === 'string' ? req.body.packageId.trim() : '';
        const rawVersionName =
          typeof req.body?.versionName === 'string' ? req.body.versionName.trim() : '';
        const rawVersionCode = Number(req.body?.versionCode);
        const rawMinSdk =
          typeof req.body?.minSdk === 'string' ? req.body.minSdk.trim() : '';
        const rawReleaseNotes =
          typeof req.body?.releaseNotes === 'string' ? req.body.releaseNotes.trim() : '';

        const id = crypto.randomUUID();
        const storedFilename = `${id}.apk`;
        const finalPath = resolveApkPath(storedFilename);

        fs.renameSync(tempPath, finalPath);

        const record: ApkRecord = {
          id,
          appName: (rawAppName || defaults.appName).slice(0, 80),
          packageId: (rawPackageId || 'com.android.app').slice(0, 120),
          versionName: (rawVersionName || defaults.versionName).slice(0, 32),
          versionCode:
            Number.isFinite(rawVersionCode) && rawVersionCode > 0
              ? Math.floor(rawVersionCode)
              : 1,
          minSdk: (rawMinSdk || 'Android 8.0+ (API 26)').slice(0, 48),
          releaseNotes: rawReleaseNotes.slice(0, 2000),
          originalFilename: uploadedFile.originalname.slice(0, 160),
          storedFilename,
          fileSize: uploadedFile.size,
          sha256,
          manifestVerified: inspection.manifestVerified,
          abis: inspection.abis,
          entryCount: inspection.entryCount,
          uploadedAt: new Date().toISOString(),
          totalDownloads: 0,
        };

        const store = readStore();
        store.apks.push(record);
        writeStore(store);

        res.status(201).json({ apk: record });
      } catch (processError) {
        cleanupTemp();
        const msg =
          processError instanceof Error
            ? processError.message
            : 'No se pudo procesar el paquete APK.';
        res.status(500).json({ error: msg });
      }
    });
  });

  app.patch('/api/admin/apks/:id', requireAdmin, (req, res) => {
    const { id } = req.params;
    const store = readStore();
    const apk = store.apks.find((item) => item.id === id);
    if (!apk) {
      res.status(404).json({ error: 'Build APK no encontrado.' });
      return;
    }

    if (typeof req.body?.appName === 'string' && req.body.appName.trim()) {
      apk.appName = req.body.appName.trim().slice(0, 80);
    }
    if (typeof req.body?.packageId === 'string' && req.body.packageId.trim()) {
      apk.packageId = req.body.packageId.trim().slice(0, 120);
    }
    if (typeof req.body?.versionName === 'string' && req.body.versionName.trim()) {
      apk.versionName = req.body.versionName.trim().slice(0, 32);
    }
    if (req.body?.versionCode !== undefined) {
      const code = Number(req.body.versionCode);
      if (Number.isFinite(code) && code > 0) {
        apk.versionCode = Math.floor(code);
      }
    }
    if (typeof req.body?.minSdk === 'string' && req.body.minSdk.trim()) {
      apk.minSdk = req.body.minSdk.trim().slice(0, 48);
    }
    if (typeof req.body?.releaseNotes === 'string') {
      apk.releaseNotes = req.body.releaseNotes.trim().slice(0, 2000);
    }

    writeStore(store);
    res.json({ apk });
  });

  app.delete('/api/admin/apks/:id', requireAdmin, (req, res) => {
    const { id } = req.params;
    const store = readStore();
    const index = store.apks.findIndex((item) => item.id === id);
    if (index === -1) {
      res.status(404).json({ error: 'Build APK no encontrado.' });
      return;
    }

    const [removed] = store.apks.splice(index, 1);
    store.links = store.links.filter((link) => link.apkId !== id);
    writeStore(store);

    try {
      const targetPath = resolveApkPath(removed.storedFilename);
      if (fs.existsSync(targetPath)) {
        fs.unlinkSync(targetPath);
      }
    } catch {
      // Ignore file removal error if already absent
    }

    res.json({ ok: true });
  });

  app.post('/api/admin/links', requireAdmin, (req, res) => {
    const apkId = typeof req.body?.apkId === 'string' ? req.body.apkId : '';
    const label = typeof req.body?.label === 'string' ? req.body.label.trim() : '';
    const pin = typeof req.body?.pin === 'string' ? req.body.pin.trim() : '';
    const expiresInHoursRaw = req.body?.expiresInHours;
    const maxDownloadsRaw = req.body?.maxDownloads;

    const store = readStore();
    const apk = store.apks.find((item) => item.id === apkId);
    if (!apk) {
      res.status(404).json({ error: 'El build APK seleccionado no existe.' });
      return;
    }

    if (pin && (pin.length < 4 || pin.length > 24)) {
      res.status(400).json({ error: 'El PIN de acceso debe tener entre 4 y 24 caracteres.' });
      return;
    }

    let expiresAt: string | null = null;
    if (expiresInHoursRaw !== null && expiresInHoursRaw !== undefined && expiresInHoursRaw !== '') {
      const hours = Number(expiresInHoursRaw);
      if (!Number.isFinite(hours) || hours <= 0 || hours > 24 * 365) {
        res.status(400).json({ error: 'Tiempo de expiración inválido.' });
        return;
      }
      expiresAt = new Date(Date.now() + hours * 60 * 60 * 1000).toISOString();
    }

    let maxDownloads: number | null = null;
    if (maxDownloadsRaw !== null && maxDownloadsRaw !== undefined && maxDownloadsRaw !== '') {
      const maxDl = Number(maxDownloadsRaw);
      if (!Number.isFinite(maxDl) || maxDl < 1 || maxDl > 100000) {
        res.status(400).json({ error: 'El límite máximo de descargas debe ser al menos 1.' });
        return;
      }
      maxDownloads = Math.floor(maxDl);
    }

    const newLink: ShareLinkInternal = {
      id: crypto.randomUUID(),
      apkId: apk.id,
      token: crypto.randomBytes(24).toString('base64url'),
      label: (label || 'Enlace privado').slice(0, 80),
      pinHash: pin ? hashSecret(pin) : null,
      expiresAt,
      maxDownloads,
      downloadCount: 0,
      revoked: false,
      createdAt: new Date().toISOString(),
    };

    store.links.push(newLink);
    writeStore(store);

    res.status(201).json({ link: stripLinkPin(newLink) });
  });

  app.patch('/api/admin/links/:id', requireAdmin, (req, res) => {
    const { id } = req.params;
    const store = readStore();
    const link = store.links.find((item) => item.id === id);
    if (!link) {
      res.status(404).json({ error: 'Enlace privado no encontrado.' });
      return;
    }

    if (typeof req.body?.revoked === 'boolean') {
      link.revoked = req.body.revoked;
    }
    if (typeof req.body?.label === 'string' && req.body.label.trim()) {
      link.label = req.body.label.trim().slice(0, 80);
    }

    writeStore(store);
    res.json({ link: stripLinkPin(link) });
  });

  app.delete('/api/admin/links/:id', requireAdmin, (req, res) => {
    const { id } = req.params;
    const store = readStore();
    const index = store.links.findIndex((item) => item.id === id);
    if (index === -1) {
      res.status(404).json({ error: 'Enlace privado no encontrado.' });
      return;
    }
    store.links.splice(index, 1);
    writeStore(store);
    res.json({ ok: true });
  });

  // --- PUBLIC RECIPIENT ROUTES (TOKEN-GATED) ---
  app.get('/api/public/links/:token', (req, res) => {
    const { token } = req.params;
    const store = readStore();
    const link = store.links.find((item) => item.token === token);
    const apk = link ? store.apks.find((item) => item.id === link.apkId) : undefined;
    const check = evaluateLinkAvailability(link, apk);

    if (!check.ok) {
      res.status(check.statusCode).json({
        status: 'unavailable',
        reason: check.reason,
        message: check.message,
      });
      return;
    }

    if (check.link.pinHash) {
      res.json({
        status: 'pin_required',
        appName: check.apk.appName,
        versionName: check.apk.versionName,
        label: check.link.label,
        expiresAt: check.link.expiresAt,
        maxDownloads: check.link.maxDownloads,
        downloadCount: check.link.downloadCount,
      });
      return;
    }

    res.json({
      status: 'ready',
      apk: {
        appName: check.apk.appName,
        packageId: check.apk.packageId,
        versionName: check.apk.versionName,
        versionCode: check.apk.versionCode,
        minSdk: check.apk.minSdk,
        fileSize: check.apk.fileSize,
        sha256: check.apk.sha256,
        manifestVerified: check.apk.manifestVerified,
        abis: check.apk.abis,
        releaseNotes: check.apk.releaseNotes,
        uploadedAt: check.apk.uploadedAt,
      },
      link: {
        label: check.link.label,
        expiresAt: check.link.expiresAt,
        maxDownloads: check.link.maxDownloads,
        downloadCount: check.link.downloadCount,
      },
    });
  });

  app.post('/api/public/links/:token/verify-pin', (req, res) => {
    const { token } = req.params;
    const pin = typeof req.body?.pin === 'string' ? req.body.pin.trim() : '';

    if (!checkPinRateLimit(token)) {
      res.status(429).json({
        error: 'Demasiados intentos incorrectos. Espera unos minutos antes de volver a intentarlo.',
      });
      return;
    }

    const store = readStore();
    const link = store.links.find((item) => item.token === token);
    const apk = link ? store.apks.find((item) => item.id === link.apkId) : undefined;
    const check = evaluateLinkAvailability(link, apk);

    if (!check.ok) {
      res.status(check.statusCode).json({ error: check.message });
      return;
    }

    if (!check.link.pinHash) {
      const ticket = signToken({ purpose: 'download', linkToken: token }, 10 * 60);
      res.json({ ticket });
      return;
    }

    if (!pin || !verifySecret(pin, check.link.pinHash)) {
      recordFailedPin(token);
      res.status(401).json({ error: 'PIN de acceso incorrecto.' });
      return;
    }

    clearPinAttempts(token);
    const ticket = signToken({ purpose: 'download', linkToken: token }, 10 * 60);

    res.json({
      ticket,
      apk: {
        appName: check.apk.appName,
        packageId: check.apk.packageId,
        versionName: check.apk.versionName,
        versionCode: check.apk.versionCode,
        minSdk: check.apk.minSdk,
        fileSize: check.apk.fileSize,
        sha256: check.apk.sha256,
        manifestVerified: check.apk.manifestVerified,
        abis: check.apk.abis,
        releaseNotes: check.apk.releaseNotes,
        uploadedAt: check.apk.uploadedAt,
      },
      link: {
        label: check.link.label,
        expiresAt: check.link.expiresAt,
        maxDownloads: check.link.maxDownloads,
        downloadCount: check.link.downloadCount,
      },
    });
  });

  app.get('/api/public/links/:token/download', (req, res) => {
    const { token } = req.params;
    const store = readStore();
    const link = store.links.find((item) => item.token === token);
    const apk = link ? store.apks.find((item) => item.id === link.apkId) : undefined;
    const check = evaluateLinkAvailability(link, apk);

    if (!check.ok) {
      res.status(check.statusCode).json({ error: check.message });
      return;
    }

    if (check.link.pinHash) {
      const ticketQuery = typeof req.query.ticket === 'string' ? req.query.ticket : '';
      const ticketHeader =
        typeof req.headers['x-download-ticket'] === 'string'
          ? req.headers['x-download-ticket']
          : '';
      const ticket = ticketQuery || ticketHeader;
      const payload = ticket ? verifyToken(ticket) : null;
      if (!payload || payload.purpose !== 'download' || payload.linkToken !== token) {
        res.status(403).json({
          error: 'Se requiere verificación con PIN antes de descargar este APK.',
        });
        return;
      }
    }

    let filePath: string;
    try {
      filePath = resolveApkPath(check.apk.storedFilename);
    } catch {
      res.status(500).json({ error: 'Ruta de archivo inválida.' });
      return;
    }

    if (!fs.existsSync(filePath)) {
      res.status(404).json({ error: 'El binario APK ya no se encuentra disponible en el servidor.' });
      return;
    }

    const stat = fs.statSync(filePath);
    check.link.downloadCount += 1;
    check.apk.totalDownloads += 1;
    store.logs.push({
      id: crypto.randomUUID(),
      apkId: check.apk.id,
      apkName: check.apk.appName,
      versionName: check.apk.versionName,
      linkId: check.link.id,
      linkLabel: check.link.label,
      downloadedAt: new Date().toISOString(),
      deviceSummary: summarizeUserAgent(req.headers['user-agent']),
    });
    if (store.logs.length > 500) {
      store.logs = store.logs.slice(-500);
    }
    writeStore(store);

    const downloadFilename = sanitizeDownloadFilename(
      check.apk.appName,
      check.apk.versionName
    );

    res.setHeader('Content-Type', 'application/vnd.android.package-archive');
    res.setHeader('Content-Disposition', `attachment; filename="${downloadFilename}"`);
    res.setHeader('Content-Length', String(stat.size));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store');

    const stream = fs.createReadStream(filePath);
    stream.on('error', () => {
      if (!res.headersSent) {
        res.status(500).end();
      }
    });
    stream.pipe(res);
  });

  // --- VITE / STATIC SPA MIDDLEWARE ---
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await import('vite');
    const viteServer = await vite.createServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(viteServer.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`APKVault server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
