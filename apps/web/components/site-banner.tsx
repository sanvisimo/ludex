import { useHydrated } from '@tanstack/react-router';
import { useState } from 'react';

import { WrappedBanner } from '@/components/wrapped/wrapped-banner';
import { activeBanner, dismissBanner, isBannerDismissed } from '@/lib/banners';

/**
 * Lo spazio per un banner alla volta. Solo dopo l'idratazione: il server non sa
 * né che giorno è da chi guarda né se il banner è già stato chiuso.
 */
export function SiteBanner() {
  const hydrated = useHydrated();
  const [closed, setClosed] = useState(false);
  if (!hydrated || closed) return null;

  const id = activeBanner(new Date());
  if (!id || isBannerDismissed(id)) return null;

  const close = () => {
    dismissBanner(id);
    setClosed(true);
  };

  switch (id) {
    case 'wrapped-2026':
      return <WrappedBanner year={2026} onClose={close} />;
  }
}
