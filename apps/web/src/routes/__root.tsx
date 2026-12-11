import {
  createRootRoute,
  HeadContent,
  Outlet,
  Scripts,
} from '@tanstack/react-router';
import { IntlProvider } from 'use-intl';

import { Providers } from '@/components/providers';
import { previewMeta } from '@/lib/link-preview';
import { getI18n } from '@/src/i18n';
import { getOrigin } from '@/src/origin';
import { NotFoundPage } from '@/src/components/not-found-page';

import inter from '@fontsource-variable/inter/index.css?url';
import spaceGrotesk from '@fontsource-variable/space-grotesk/index.css?url';

import globals from '../globals.css?url';
import tamaguiCss from '../tamagui.generated.css?url';

export const Route = createRootRoute({
  // La lingua si decide una volta e poi resta: navigando non cambia, e senza
  // questo ogni cambio di pagina la richiederebbe al server. A cambiarla è
  // `router.invalidate()`, dopo che il selettore ha scritto il cookie.
  loader: async () => {
    const [i18n, origin] = await Promise.all([getI18n(), getOrigin()]);
    return { ...i18n, origin };
  },
  staleTime: Infinity,
  head: ({ loaderData }) => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      { title: loaderData?.messages.app.title },
      { name: 'description', content: loaderData?.messages.app.description },
      { property: 'og:site_name', content: 'PileCue' },
      { property: 'og:type', content: 'website' },
      {
        property: 'og:locale',
        content: loaderData?.locale === 'en' ? 'en_US' : 'it_IT',
      },
      ...(loaderData
        ? previewMeta(
            {
              title: loaderData.messages.app.title,
              description: loaderData.messages.app.description,
            },
            loaderData.origin,
          )
        : []),
    ],
    // I caratteri li serve l'app, non Google: `@fontsource` li mette nel
    // bundle. Ogni file è diviso per alfabeto (`unicode-range`), e il browser
    // scarica solo quello che la pagina usa.
    links: [
      // Il simbolo: l'SVG per i browser che lo leggono, l'`.ico` (16, 32 e
      // 48) per gli altri, e per iOS un PNG su fondo pieno, che lì le icone
      // trasparenti diventano nere.
      {
        rel: 'icon',
        href: '/favicon.ico?v=20261111',
        sizes: '16x16 32x32 48x48',
      },
      {
        rel: 'icon',
        href: '/favicon.svg?v=20261111',
        type: 'image/svg+xml',
        sizes: 'any',
      },
      { rel: 'apple-touch-icon', href: '/apple-touch-icon.png' },
      { rel: 'stylesheet', href: inter },
      { rel: 'stylesheet', href: spaceGrotesk },
      { rel: 'stylesheet', href: tamaguiCss },
      { rel: 'stylesheet', href: globals },
    ],
  }),
  shellComponent: RootDocument,
  notFoundComponent: NotFoundPage,
  component: () => <Outlet />,
});

function RootDocument({ children }: { children: React.ReactNode }) {
  const { locale, messages, timeZone } = Route.useLoaderData();

  return (
    // `suppressHydrationWarning` è richiesto da next-themes: la classe del tema
    // la scrive uno script prima dell'idratazione, quindi il markup del server
    // non può combaciare. Vale solo per questo elemento, non per i figli.
    //
    <html lang={locale} suppressHydrationWarning>
      <head>
        <HeadContent />
        {/* Il colore della barra del browser su mobile: il fondo dell'app,
            uno per tema. Stanno qui e non in `head()` perché il router tiene
            una sola `meta` per `name` e la seconda sparirebbe. Seguono il
            tema del sistema e non quello scelto nell'app: il browser le
            legge prima di qualunque nostro script. */}
        <meta
          name="theme-color"
          content="#F5F6FF"
          media="(prefers-color-scheme: light)"
        />
        <meta
          name="theme-color"
          content="#101426"
          media="(prefers-color-scheme: dark)"
        />
      </head>
      <body className="font-sans antialiased">
        <IntlProvider locale={locale} messages={messages} timeZone={timeZone}>
          <Providers>{children}</Providers>
        </IntlProvider>
        <Scripts />
      </body>
    </html>
  );
}
