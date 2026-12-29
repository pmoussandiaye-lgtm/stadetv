import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { ExternalLink, Megaphone, QrCode, Settings, X } from 'lucide-react';
import {
  getPromoMonogram,
  isSafePromoUrl,
  type PromoAppItem,
  type PromoShowcaseConfig,
} from '../utils/promoApps';

interface PromoShowcaseSectionProps {
  config: PromoShowcaseConfig;
  onOpenPromoEditor: () => void;
}

export const PromoShowcaseSection: React.FC<PromoShowcaseSectionProps> = ({
  config,
  onOpenPromoEditor,
}) => {
  const [qrModalApp, setQrModalApp] = useState<PromoAppItem | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');

  const visibleApps = config.apps.filter((app) => app.enabled);

  useEffect(() => {
    let active = true;
    if (!qrModalApp || !isSafePromoUrl(qrModalApp.url)) {
      setQrDataUrl('');
      return;
    }
    QRCode.toDataURL(qrModalApp.url, {
      width: 240,
      margin: 2,
      color: { dark: '#111316', light: '#FFFFFF' },
    })
      .then((dataUrl) => {
        if (active) setQrDataUrl(dataUrl);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [qrModalApp]);

  if (!config.enabled || visibleApps.length === 0) return null;

  return (
    <section
      aria-labelledby="welcome-promo-heading"
      data-testid="welcome-promo-showcase"
      className="mt-6 pt-5 border-t border-[#DDDCD5] dark:border-[#1E2128]"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3.5">
        <div className="flex items-center gap-2">
          <Megaphone className="w-4 h-4 text-[#D9381E]" aria-hidden="true" />
          <h2
            id="welcome-promo-heading"
            className="font-display text-lg font-semibold uppercase tracking-wide text-[#121316] dark:text-[#F3F2EE]"
          >
            {config.sectionTitle}
          </h2>
        </div>
        <button
          type="button"
          data-testid="welcome-manage-promos-btn"
          onClick={onOpenPromoEditor}
          className="px-2.5 h-8 border border-[#DDDCD5] dark:border-[#2A2D34] bg-white dark:bg-[#14171C] hover:border-[#D9381E] text-[11px] font-semibold text-[#5C5F66] dark:text-[#A4A8B2] hover:text-[#121316] dark:hover:text-[#F3F2EE] inline-flex items-center gap-1.5 transition-colors"
        >
          <Settings className="w-3.5 h-3.5" />
          <span>Modifier les pubs</span>
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
        {visibleApps.map((app) => {
          const hasValidLink = isSafePromoUrl(app.url);
          return (
            <article
              key={app.id}
              data-testid={`promo-card-${app.id}`}
              className="bg-white dark:bg-[#111316] border border-[#DDDCD5] dark:border-[#242830] p-4 flex flex-col justify-between gap-3.5"
              style={{ borderTopWidth: '3px', borderTopColor: app.accentColor }}
            >
              <div className="flex items-start gap-3">
                <div
                  className="w-11 h-11 shrink-0 flex items-center justify-center border border-black/10 dark:border-white/15 overflow-hidden"
                  style={{
                    backgroundColor: app.logoDataUrl ? 'transparent' : app.accentColor,
                  }}
                >
                  {app.logoDataUrl ? (
                    <img
                      src={app.logoDataUrl}
                      alt={app.name}
                      className="w-full h-full object-contain"
                    />
                  ) : (
                    <span className="font-display text-base font-bold tracking-wider text-white">
                      {getPromoMonogram(app.name)}
                    </span>
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-display text-lg font-semibold uppercase tracking-wide text-[#121316] dark:text-[#F3F2EE] truncate">
                      {app.name}
                    </h3>
                    <span className="text-[10px] font-mono-num font-semibold uppercase tracking-wider text-[#5C5F66] dark:text-[#8E929B] shrink-0">
                      {app.badge}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-[#5C5F66] dark:text-[#9EA2AC] leading-relaxed line-clamp-2">
                    {app.tagline || `Découvrez ${app.name} sur vos appareils.`}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 pt-2.5 border-t border-[#ECEAE3] dark:border-[#1E2128]">
                {hasValidLink ? (
                  <>
                    <a
                      href={app.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex-1 h-9 px-3 bg-[#121316] dark:bg-[#1B1F27] hover:bg-[#D9381E] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <span>Découvrir</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                    <button
                      type="button"
                      data-testid={`promo-qr-btn-${app.id}`}
                      onClick={() => setQrModalApp(app)}
                      aria-label={`Afficher le QR Code pour ${app.name}`}
                      className="h-9 px-3 border border-[#DDDCD5] dark:border-[#2A2D34] bg-[#F8F7F4] dark:bg-[#14171C] hover:border-[#D9381E] text-[#121316] dark:text-[#F3F2EE] text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 transition-colors"
                    >
                      <QrCode className="w-3.5 h-3.5" />
                      <span>QR TV</span>
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={onOpenPromoEditor}
                    className="w-full h-9 px-3 border border-dashed border-[#C9C7BE] dark:border-[#2E333D] bg-[#FAF9F6] dark:bg-[#0D0F12] hover:border-[#D9381E] text-[11px] font-medium text-[#5C5F66] dark:text-[#9699A0] hover:text-[#121316] dark:hover:text-[#F3F2EE] inline-flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <span>Ajouter le lien &amp; QR Code dans Paramètres →</span>
                  </button>
                )}
              </div>
            </article>
          );
        })}
      </div>

      {/* Offline Scannable QR Modal for Fire TV Viewers */}
      {qrModalApp && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`QR Code ${qrModalApp.name}`}
          data-testid="promo-qr-modal"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80"
          onClick={(e) => {
            if (e.target === e.currentTarget) setQrModalApp(null);
          }}
        >
          <div className="bg-white dark:bg-[#111316] border border-[#DDDCD5] dark:border-[#2A2D34] w-full max-w-sm p-6 text-center space-y-4 shadow-2xl">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-xl font-semibold uppercase tracking-wide text-[#121316] dark:text-[#F3F2EE]">
                {qrModalApp.name}
              </h3>
              <button
                type="button"
                onClick={() => setQrModalApp(null)}
                aria-label="Fermer le QR Code"
                className="px-2.5 h-8 border border-[#DDDCD5] dark:border-[#2A2D34] text-xs font-semibold text-[#5C5F66] dark:text-[#F3F2EE] inline-flex items-center gap-1"
              >
                <X className="w-3.5 h-3.5" />
                <span>Fermer</span>
              </button>
            </div>
            <p className="text-xs text-[#5C5F66] dark:text-[#9699A0]">
              Scannez ce QR Code avec votre téléphone pour ouvrir <strong>{qrModalApp.name}</strong>.
            </p>
            {qrDataUrl && (
              <div className="inline-block p-3 bg-white border border-[#DDDCD5]">
                <img
                  src={qrDataUrl}
                  alt={`QR Code vers ${qrModalApp.name}`}
                  className="w-48 h-48 mx-auto"
                />
              </div>
            )}
            <p className="text-[11px] font-mono-num text-[#7E828C] break-all">
              {qrModalApp.url}
            </p>
          </div>
        </div>
      )}
    </section>
  );
};
