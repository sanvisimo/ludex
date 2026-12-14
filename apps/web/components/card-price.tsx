import type { HomeGame, Store } from '@repo/contracts';
import { BrandIcon, brandTitle, Tooltip, type Brand } from '@repo/ui';
import { ArrowUpRight } from '@repo/ui/icons';
import { useQuery } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'use-intl';

import {
  type CardOffer,
  discountPercent,
  pickCardPrice,
} from '@/lib/card-price';
import { useStoreLabels } from '@/lib/labels';
import { api } from '@/lib/orpc';
import { STORE_BRAND } from '@/lib/store-brand';

import './card-price.css';

/** `store` è il negozio della fascia: lì la card mostra il suo prezzo. */
export function useCardPrices(games: HomeGame[], store?: Store) {
  const gameIds = games.filter((game) => !game.status).map((game) => game.id);
  const { data } = useQuery({
    ...api.games.prices.queryOptions({ input: { gameIds } }),
    enabled: gameIds.length > 0,
  });
  return (game: HomeGame) => (
    <CardPrice
      offer={game.status ? null : pickCardPrice(data?.[game.id], store)}
    />
  );
}

type CardView = {
  url: string;
  amount: number | null;
  currency: string;
  shop: string;
  brand: Brand;
  brandName: string;
  badge: { full: string; short: string } | null;
};

function useCardView(offer: CardOffer | null): CardView | null {
  const t = useTranslations('game');
  const format = useFormatter();
  const storeLabels = useStoreLabels();
  if (!offer) return null;

  if (offer.source === 'itad') {
    const { url, current } = offer.price;
    return {
      url,
      amount: current?.amount ?? null,
      currency: current?.currency ?? 'EUR',
      shop: current?.shop ?? 'ITAD',
      brand: 'itad',
      brandName: brandTitle('itad'),
      badge: current?.historicalLow
        ? { full: t('itadHistoricalLow'), short: t('itadLowShort') }
        : null,
    };
  }

  const price = offer.price;
  const cut = discountPercent(price);
  const cutText = format.number(-cut / 100, { style: 'percent' });
  return {
    url: price.url,
    amount: price.amount,
    currency: price.currency,
    shop: storeLabels[price.store],
    brand: STORE_BRAND[price.store] ?? 'itad',
    brandName: storeLabels[price.store],
    badge: cut > 0 ? { full: cutText, short: cutText } : null,
  };
}

function CardPrice({ offer }: { offer: CardOffer | null }) {
  const t = useTranslations('game');
  const format = useFormatter();
  const view = useCardView(offer);
  if (!view) return <div className="wishlist-price-slot" aria-hidden="true" />;

  const priced = view.amount !== null;
  const priceText = !priced
    ? t('itadPriceUnavailable')
    : view.amount === 0
      ? t('itadFree')
      : format.number(view.amount!, {
          style: 'currency',
          currency: view.currency,
        });
  const hint = [
    priced ? t('itadOffer', { price: priceText, shop: view.shop }) : priceText,
    view.badge?.full,
  ]
    .filter(Boolean)
    .join(' · ');
  const label = `${hint} — ${t('openOn', { name: view.brandName })}`;

  return (
    <div className="wishlist-price-slot">
      <Tooltip content={label}>
        <a
          className="wishlist-price"
          href={view.url}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={label}
        >
          <span className="wishlist-price-line">
            <span
              className={
                priced ? 'wishlist-price-amount' : 'wishlist-price-shop'
              }
            >
              {priceText}
            </span>
            {view.badge && (
              <span className="wishlist-price-minimum">
                <span className="wishlist-price-minimum-full">
                  {view.badge.full}
                </span>
                <span className="wishlist-price-minimum-short">
                  {view.badge.short}
                </span>
              </span>
            )}
          </span>
          <span className="wishlist-price-line wishlist-price-shop">
            <BrandIcon brand={view.brand} size={12} />
            <span className="wishlist-price-store">{view.shop}</span>
            <ArrowUpRight size={13} aria-hidden />
          </span>
        </a>
      </Tooltip>
    </div>
  );
}
