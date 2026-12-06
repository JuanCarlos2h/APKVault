export interface ApkRecord {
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

export interface ShareLinkPublicView {
  id: string;
  apkId: string;
  token: string;
  label: string;
  hasPin: boolean;
  expiresAt: string | null;
  maxDownloads: number | null;
  downloadCount: number;
  revoked: boolean;
  createdAt: string;
}

export interface DownloadLogRecord {
  id: string;
  apkId: string;
  apkName: string;
  versionName: string;
  linkId: string;
  linkLabel: string;
  downloadedAt: string;
  deviceSummary: string;
}

export interface AuthStatusResponse {
  authenticated: boolean;
  needsSetup: boolean;
  usesEnvPasscode: boolean;
}

export interface AdminOverviewResponse {
  apks: ApkRecord[];
  links: ShareLinkPublicView[];
  logs: DownloadLogRecord[];
}

export interface PublicApkInfo {
  appName: string;
  packageId: string;
  versionName: string;
  versionCode: number;
  minSdk: string;
  fileSize: number;
  sha256: string;
  manifestVerified: boolean;
  abis: string[];
  releaseNotes: string;
  uploadedAt: string;
}

export interface PublicLinkMeta {
  label: string;
  expiresAt: string | null;
  maxDownloads: number | null;
  downloadCount: number;
}

export type PublicLinkState =
  | {
      status: 'ready';
      apk: PublicApkInfo;
      link: PublicLinkMeta;
    }
  | {
      status: 'pin_required';
      appName: string;
      versionName: string;
      label: string;
      expiresAt: string | null;
      maxDownloads: number | null;
      downloadCount: number;
    }
  | {
      status: 'unavailable';
      reason: 'not_found' | 'revoked' | 'expired' | 'limit_reached';
      message: string;
    };
