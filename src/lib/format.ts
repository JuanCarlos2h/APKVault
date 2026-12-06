import type { ShareLinkPublicView } from '../types';

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const exp = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / Math.pow(1024, exp);
  return `${value.toFixed(exp === 0 ? 0 : 1)} ${units[exp]}`;
}

export function formatDateTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat('es-ES', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function formatShortDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat('es-ES', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function getLinkStatus(link: ShareLinkPublicView): {
  code: 'active' | 'revoked' | 'expired' | 'exhausted';
  label: string;
  toneClass: string;
} {
  if (link.revoked) {
    return {
      code: 'revoked',
      label: 'Revocado',
      toneClass: 'text-red-700',
    };
  }
  if (link.expiresAt && new Date(link.expiresAt).getTime() <= Date.now()) {
    return {
      code: 'expired',
      label: 'Expirado',
      toneClass: 'text-amber-700',
    };
  }
  if (link.maxDownloads !== null && link.downloadCount >= link.maxDownloads) {
    return {
      code: 'exhausted',
      label: 'Límite alcanzado',
      toneClass: 'text-amber-700',
    };
  }
  return {
    code: 'active',
    label: 'Activo',
    toneClass: 'text-emerald-700',
  };
}

export function buildPublicLandingUrl(token: string): string {
  return `${window.location.origin}/d/${encodeURIComponent(token)}`;
}

export function buildDirectDownloadUrl(token: string, ticket?: string): string {
  const base = `${window.location.origin}/api/public/links/${encodeURIComponent(token)}/download`;
  return ticket ? `${base}?ticket=${encodeURIComponent(ticket)}` : base;
}

export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    let copied = false;
    try {
      copied = document.execCommand('copy');
    } catch {
      copied = false;
    }
    document.body.removeChild(textarea);
    return copied;
  }
}
