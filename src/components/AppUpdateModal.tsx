import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  ExternalLink,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  formatApkSizeMb,
  isSafeGithubApkUrl,
  type AppUpdateCheckResult,
  type NativeApkUpdateStatus,
} from '../utils/appUpdater';
import {
  formatDvrBytes,
  getNativeApkUpdateStatus,
  getNativeCapabilities,
  installDownloadedNativeApk,
  openNativeInstallPermissionSettings,
  startNativeApkUpdate,
} from '../utils/nativeAndroidBridge';

interface AppUpdateModalProps {
  updateInfo: AppUpdateCheckResult;
  onClose: () => void;
}

export const AppUpdateModal: React.FC<AppUpdateModalProps> = ({ updateInfo, onClose }) => {
  const [nativeCaps] = useState(() => getNativeCapabilities());
  const [installState, setInstallState] = useState<NativeApkUpdateStatus>({
    state: 'idle',
    progress: 0,
    bytesDownloaded: 0,
    totalBytes: 0,
  });
  const primaryBtnRef = useRef<HTMLButtonElement | null>(null);
  const remote = updateInfo.remote;

  useEffect(() => {
    const t = window.setTimeout(() => {
      primaryBtnRef.current?.focus();
    }, 60);
    return () => window.clearTimeout(t);
  }, []);

  // Poll native Android APK download progress while active
  useEffect(() => {
    if (
      !nativeCaps.inAppUpdater ||
      (installState.state !== 'downloading' && installState.state !== 'verifying')
    ) {
      return;
    }
    const timer = window.setInterval(() => {
      const next = getNativeApkUpdateStatus();
      if (next) {
        setInstallState(next);
      }
    }, 450);
    return () => window.clearInterval(timer);
  }, [nativeCaps.inAppUpdater, installState.state]);

  if (!remote) return null;

  const safeApkUrl = isSafeGithubApkUrl(remote.apkUrl) ? remote.apkUrl : '';
  const sizeLabel = formatApkSizeMb(remote.fileSizeBytes);
  const isBusy = installState.state === 'downloading' || installState.state === 'verifying';

  const handleStartTvUpdate = () => {
    if (!safeApkUrl) return;
    if (!nativeCaps.inAppUpdater) return;
    const initial = startNativeApkUpdate({
      apkUrl: safeApkUrl,
      expectedSha256: remote.sha256,
      versionName: remote.versionName,
    });
    setInstallState(initial);
  };

  const handleRetryInstallAfterPermission = () => {
    const next = installDownloadedNativeApk();
    setInstallState(next);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Mise à jour Xalam Pro disponible"
      data-tv-dialog="true"
      data-testid="app-update-modal"
      className="fixed inset-0 z-[95] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div className="w-full max-w-lg bg-[#111316] border border-[#2B2F37] shadow-2xl overflow-hidden flex flex-col">
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#22252A] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 bg-[#D9381E]/15 border border-[#D9381E]/50 flex items-center justify-center shrink-0">
              <Download className="w-4 h-4 text-[#FF5A36]" />
            </span>
            <div className="min-w-0">
              <h2 className="font-display text-lg font-bold uppercase tracking-wide text-[#F3F2EE] truncate">
                Mise à jour Xalam Pro disponible
              </h2>
              <p className="text-[11px] font-mono-num text-[#9699A0]">
                v{updateInfo.installed.versionName} → <strong className="text-[#FF5A36]">v{remote.versionName}</strong>
                {sizeLabel ? ` · ${sizeLabel}` : ''}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer la fenêtre de mise à jour"
            className="w-9 h-9 border border-[#2A2D34] text-[#9699A0] hover:text-white hover:border-[#D9381E] inline-flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          <div className="p-3.5 border border-[#22252A] bg-[#0B0D10] space-y-1.5">
            <p className="text-xs font-semibold text-[#F3F2EE]">
              Mise à jour directe sans désinstaller
            </p>
            <p className="text-xs text-[#A4A8B2] leading-relaxed">
              {remote.notes || 'Nouvelle version Xalam Pro publiée sur GitHub.'}
            </p>
            <p className="text-[11px] text-emerald-400 flex items-center gap-1.5 pt-1">
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
              <span>Vos codes Xtream, favoris et réglages TV sont conservés.</span>
            </p>
          </div>

          {/* Live Download / Verification Progress */}
          {(isBusy || installState.state === 'installing') && (
            <div className="p-3.5 border border-[#D9381E]/40 bg-[#D9381E]/10 space-y-2">
              <div className="flex items-center justify-between text-xs text-[#F3F2EE]">
                <span className="inline-flex items-center gap-2 font-semibold">
                  <RefreshCw className="w-3.5 h-3.5 animate-spin text-[#FF5A36]" />
                  {installState.state === 'verifying'
                    ? 'Vérification SHA-256 de l’APK…'
                    : installState.state === 'installing'
                      ? 'Ouverture de l’installateur Android TV…'
                      : 'Téléchargement depuis GitHub…'}
                </span>
                <span className="font-mono-num font-bold text-[#FF5A36]">
                  {installState.progress}%
                </span>
              </div>
              <div className="w-full h-2 bg-[#1B1E24] overflow-hidden">
                <div
                  className="h-full bg-[#D9381E] transition-all duration-300"
                  style={{ width: `${Math.max(4, installState.progress)}%` }}
                />
              </div>
              {installState.bytesDownloaded > 0 && (
                <p className="text-[11px] font-mono-num text-[#9699A0]">
                  {formatDvrBytes(installState.bytesDownloaded)}
                  {installState.totalBytes > 0 ? ` / ${formatDvrBytes(installState.totalBytes)}` : ''}
                </p>
              )}
            </div>
          )}

          {/* Fire TV / Android Permission Required Step */}
          {installState.state === 'permission_required' && (
            <div className="p-3.5 border border-amber-500/50 bg-amber-950/30 space-y-2.5 text-xs text-amber-200">
              <p className="font-semibold flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                <span>Autorisation « Installer des applications inconnues » requise</span>
              </p>
              <p className="text-[11px] leading-relaxed text-amber-100/90">
                Activez l’autorisation pour <strong>Xalam Pro</strong> dans les paramètres de la TV, appuyez sur <strong>Retour</strong>, puis cliquez sur <strong>Installer maintenant</strong>.
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleRetryInstallAfterPermission}
                  className="px-3.5 h-9 bg-[#D9381E] hover:bg-[#B82D16] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Installer maintenant</span>
                </button>
                <button
                  type="button"
                  onClick={() => openNativeInstallPermissionSettings()}
                  className="px-3 h-9 border border-amber-500/50 text-amber-200 hover:bg-amber-900/40 text-xs font-semibold"
                >
                  Ouvrir les paramètres TV
                </button>
              </div>
            </div>
          )}

          {/* Error state */}
          {installState.state === 'error' && installState.error && (
            <div className="p-3 border border-red-700/60 bg-red-950/40 text-xs text-red-200">
              {installState.error}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3.5 border-t border-[#22252A] bg-[#0B0D10] flex flex-wrap items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="px-4 h-10 border border-[#2A2D34] bg-[#16191F] hover:border-[#D9381E] text-xs font-semibold text-[#EAECEF]"
          >
            Plus tard
          </button>

          {nativeCaps.inAppUpdater ? (
            <button
              ref={primaryBtnRef}
              type="button"
              disabled={isBusy || !safeApkUrl}
              onClick={
                installState.state === 'permission_required'
                  ? handleRetryInstallAfterPermission
                  : handleStartTvUpdate
              }
              data-testid="install-tv-update-btn"
              className="px-5 h-10 bg-[#D9381E] hover:bg-[#B82D16] disabled:opacity-50 text-white text-xs font-bold uppercase tracking-wider inline-flex items-center gap-2"
            >
              <Download className="w-4 h-4" />
              <span>
                {isBusy
                  ? 'Téléchargement…'
                  : installState.state === 'permission_required'
                    ? 'Installer maintenant'
                    : 'Télécharger & Mettre à jour'}
              </span>
            </button>
          ) : (
            safeApkUrl && (
              <a
                href={safeApkUrl}
                download="Xalam-Pro-FireTV.apk"
                data-testid="download-github-apk-link"
                className="px-5 h-10 bg-[#D9381E] hover:bg-[#B82D16] text-white text-xs font-bold uppercase tracking-wider inline-flex items-center gap-2"
              >
                <Download className="w-4 h-4" />
                <span>Télécharger l’APK (v{remote.versionName})</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )
          )}
        </div>
      </div>
    </div>
  );
};
