import '../env';

import { db } from '@repo/db';
import { sql } from '@repo/db/orm';

// Misure dei prezzi console prima di scrivere i client (plans/prezzi-console.md):
// quanti giochi del catalogo si agganciano, che campi arrivano, quanto si può
// chiedere in blocco. Legge il database e **non scrive niente**.
//
//   pnpm --filter api console-prices:probe [xbox] [nintendo] [psn]
//
// Solo cataloghi pubblici, senza account né chiavi, mercato IT. Il tetto di
// richieste è una rete di sicurezza: nessuno di questi negozi dichiara un
// limite, e un 429 sull'IP di sviluppo è il rischio vero.

const MAX_RICHIESTE = 120;
const PAUSA_MS = 400;
const CAMPIONE_XBOX = 100;
const CAMPIONE_NOMI_NINTENDO = 40;
const CAMPIONE_PSN = 40;

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/152.0.0.0 Safari/537.36';

let richieste = 0;

async function chiedi(
  url: string,
  headers: Record<string, string> = {},
): Promise<{ status: number; body: unknown }> {
  if (++richieste > MAX_RICHIESTE)
    throw new Error(`Tetto di ${MAX_RICHIESTE} richieste raggiunto`);
  await new Promise((r) => setTimeout(r, PAUSA_MS));
  const res = await fetch(url, {
    headers: { 'User-Agent': UA, Accept: 'application/json', ...headers },
  });
  if (res.status === 429) throw new Error(`429 su ${new URL(url).host}`);
  const text = await res.text();
  let body: unknown = text;
  try {
    body = JSON.parse(text);
  } catch {
    /* resta testo */
  }
  return { status: res.status, body };
}

/** Dove porta un indirizzo, seguendo i redirect. */
async function segui(url: string) {
  if (++richieste > MAX_RICHIESTE)
    throw new Error(`Tetto di ${MAX_RICHIESTE} richieste raggiunto`);
  await new Promise((r) => setTimeout(r, PAUSA_MS));
  const res = await fetch(url, { headers: { 'User-Agent': UA } });
  await res.body?.cancel();
  return `${res.status} ${res.url}`;
}

const normalizza = (s: string) =>
  s
    .toLowerCase()
    .replace(/[™®©]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

const conta = (m: Map<string, number>, k: string) =>
  m.set(k, (m.get(k) ?? 0) + 1);
const stampa = (m: Map<string, number>) =>
  [...m]
    .sort((a, b) => b[1] - a[1])
    .forEach(([k, n]) => console.log(`  ${k}: ${n}`));

// ─── Xbox ────────────────────────────────────────────────────────────────────

type XboxPrice = { CurrencyCode?: string; ListPrice?: number; MSRP?: number };
type XboxProduct = {
  ProductId: string;
  LocalizedProperties?: { ProductTitle?: string }[];
  DisplaySkuAvailabilities?: {
    Availabilities?: {
      Actions?: string[];
      RemediationRequired?: boolean;
      Conditions?: { EndDate?: string };
      OrderManagementData?: { Price?: XboxPrice };
    }[];
  }[];
};

/** La disponibilità che si compra: `Purchase`, in euro, senza rimedi. */
function prezzoXbox(p: XboxProduct) {
  const buone = (p.DisplaySkuAvailabilities?.[0]?.Availabilities ?? []).filter(
    (a) =>
      a.Actions?.includes('Purchase') &&
      !a.RemediationRequired &&
      a.OrderManagementData?.Price?.CurrencyCode === 'EUR',
  );
  if (buone.length === 0) return null;
  const a = buone.reduce((min, x) =>
    (x.OrderManagementData!.Price!.ListPrice ?? Infinity) <
    (min.OrderManagementData!.Price!.ListPrice ?? Infinity)
      ? x
      : min,
  );
  const pr = a.OrderManagementData!.Price!;
  return {
    adesso: pr.ListPrice ?? null,
    pieno: pr.MSRP ?? null,
    fine: a.Conditions?.EndDate ?? null,
  };
}

async function catalogoXbox(ids: string[]) {
  return chiedi(
    `https://displaycatalog.mp.microsoft.com/v7.0/products?bigIds=${ids.join(',')}&market=IT&languages=it-IT`,
  );
}

async function xbox() {
  console.log('\n== Xbox ==');
  const righe = await db.execute<{ external_id: string }>(sql`
    select external_id from external_ids
    where source = 'xbox' and external_id ~ '^[0-9A-Z]{12}$'
    order by random()`);
  const ids = righe.map((r) => r.external_id);
  console.log(`giochi con un productId: ${ids.length}`);

  let blocco = 20;
  for (const n of [20, 50, 100]) {
    const { status, body } = await catalogoXbox(ids.slice(0, n));
    const prodotti = (body as { Products?: unknown[] })?.Products?.length ?? 0;
    console.log(`bigIds da ${n}: ${status}, ${prodotti} prodotti`);
    if (status === 200 && prodotti > 0) blocco = n;
  }

  const esiti = new Map<string, number>();
  const esempi: string[] = [];
  const campione = ids.slice(0, CAMPIONE_XBOX);
  for (let i = 0; i < campione.length; i += blocco) {
    const pezzo = campione.slice(i, i + blocco);
    const { body } = await catalogoXbox(pezzo);
    const prodotti = (body as { Products?: XboxProduct[] })?.Products ?? [];
    const trovati = new Set(prodotti.map((p) => p.ProductId));
    for (const id of pezzo)
      if (!trovati.has(id)) conta(esiti, 'assente dal catalogo IT');
    for (const p of prodotti) {
      const pr = prezzoXbox(p);
      if (!pr) conta(esiti, 'senza prezzo in vendita');
      else if (pr.pieno === 0) conta(esiti, 'gratuito');
      else if (
        pr.adesso !== null &&
        pr.pieno !== null &&
        pr.adesso < pr.pieno
      ) {
        conta(esiti, 'scontato');
        if (esempi.length < 3)
          esempi.push(
            `${p.LocalizedProperties?.[0]?.ProductTitle}: ${pr.adesso} su ${pr.pieno}, fino al ${pr.fine}`,
          );
      } else conta(esiti, 'prezzo pieno');
    }
  }
  console.log(`campione di ${campione.length}, blocchi da ${blocco}:`);
  stampa(esiti);
  esempi.forEach((e) => console.log(`  es. ${e}`));
}

// ─── Nintendo ────────────────────────────────────────────────────────────────

type NinDoc = {
  title?: string;
  nsuid_txt?: string[];
  application_id_s?: string;
  price_regular_f?: number;
  price_lowest_f?: number;
  price_discount_percentage_f?: number;
  system_names_txt?: string[];
  dates_released_dts?: string[];
  url?: string;
};

const SOLR = 'https://searching.nintendo-europe.com/it/select';

async function solr(q: string, fq: string, rows: number) {
  const url = new URL(SOLR);
  url.searchParams.set('q', q);
  url.searchParams.set('fq', fq);
  url.searchParams.set('rows', String(rows));
  url.searchParams.set('wt', 'json');
  const { status, body } = await chiedi(url.toString());
  return {
    status,
    docs: (body as { response?: { docs?: NinDoc[] } })?.response?.docs ?? [],
  };
}

async function nintendo() {
  console.log('\n== Nintendo ==');
  const titleIds = (
    await db.execute<{ external_id: string }>(sql`
      select external_id from external_ids
      where source = 'nintendo' and external_id ~* '^0100[0-9a-f]{12}$'`)
  ).map((r) => r.external_id);

  // Solr confronta le stringhe esatte: le due grafie, finché non si sa quale usa.
  const varianti = titleIds.flatMap((t) => [t.toUpperCase(), t.toLowerCase()]);
  const { status, docs } = await solr(
    '*',
    `application_id_s:(${varianti.join(' OR ')})`,
    200,
  );
  const perId = new Set(docs.map((d) => d.application_id_s?.toLowerCase()));
  const agganciati = titleIds.filter((t) => perId.has(t.toLowerCase()));
  console.log(
    `per titleId: ${status}, ${agganciati.length} su ${titleIds.length} (grafia nel catalogo: ${docs[0]?.application_id_s ?? '—'})`,
  );

  const nsuids: string[] = [];
  for (const d of docs) if (d.nsuid_txt?.[0]) nsuids.push(d.nsuid_txt[0]);

  const giochi = await db.execute<{ name: string; anno: number | null }>(sql`
    select g.name, extract(year from g.first_release_date)::int as anno
    from games g
    where g.platform_igdb_ids && array[130, 508]
      and not exists (
        select 1 from external_ids e
        where e.game_id = g.id and e.source = 'nintendo')
    order by random()
    limit ${CAMPIONE_NOMI_NINTENDO}`);
  const esiti = new Map<string, number>();
  const mancati: string[] = [];
  const anni: string[] = [];
  let primo: NinDoc | undefined;
  const annoDi = (d: NinDoc) =>
    d.dates_released_dts?.[0]
      ? Number(d.dates_released_dts[0].slice(0, 4))
      : null;
  for (const { name, anno } of giochi) {
    const { docs: trovati } = await solr(name, 'type:GAME', 5);
    const uguali = trovati.filter(
      (d) => d.title && normalizza(d.title) === normalizza(name),
    );
    const stessoAnno = uguali.filter((d) => annoDi(d) === anno);
    if (uguali.length === 1) {
      const scarto =
        anno === null || annoDi(uguali[0]!) === null
          ? null
          : annoDi(uguali[0]!)! - anno;
      conta(
        esiti,
        scarto === null
          ? 'un titolo uguale, anno ignoto'
          : scarto === 0
            ? 'un titolo uguale, stesso anno'
            : `un titolo uguale, anno ${scarto > 0 ? '+' : ''}${scarto}`,
      );
      if (scarto)
        anni.push(
          `${name} (${anno}) → ${uguali[0]!.title} (${annoDi(uguali[0]!)})`,
        );
      if (uguali[0]!.nsuid_txt?.[0]) nsuids.push(uguali[0]!.nsuid_txt[0]);
      primo ??= uguali[0];
    } else if (uguali.length > 1) {
      conta(esiti, `più titoli uguali, ${stessoAnno.length} dello stesso anno`);
      anni.push(
        `${name} (${anno}) → ${uguali.map((d) => `${d.title} (${annoDi(d)}, ${d.system_names_txt?.join('/')})`).join('; ')}`,
      );
    } else {
      conta(
        esiti,
        trovati.length ? 'risultati, nessuno uguale' : 'nessun risultato',
      );
      if (mancati.length < 6)
        mancati.push(`${name} → ${trovati[0]?.title ?? '—'}`);
    }
  }
  console.log(`per nome, ${giochi.length} giochi Switch senza id Nintendo:`);
  stampa(esiti);
  mancati.forEach((m) => console.log(`  es. ${m}`));
  anni.forEach((m) => console.log(`  anno: ${m}`));

  if (primo?.url && primo.nsuid_txt?.[0]) {
    console.log(`link di ${primo.title}:`);
    console.log(
      `  url della ricerca: ${await segui(`https://www.nintendo.com${primo.url}`)}`,
    );
    console.log(
      `  per nsuid: ${await segui(`https://ec.nintendo.com/IT/it/titles/${primo.nsuid_txt[0]}`)}`,
    );
  }

  const conPrezzo = docs.filter((d) => d.price_regular_f !== undefined);
  const scontati = docs.filter((d) => (d.price_discount_percentage_f ?? 0) > 0);
  console.log(
    `prezzi nella ricerca: ${conPrezzo.length} su ${docs.length} con prezzo pieno, ${scontati.length} scontati`,
  );

  const lotto = [...new Set(nsuids)].slice(0, 50);
  if (lotto.length === 0) return;
  const { status: st, body } = await chiedi(
    `https://api.ec.nintendo.com/v1/price?country=IT&lang=it&ids=${lotto.join(',')}`,
  );
  type Prezzo = {
    title_id?: number;
    sales_status?: string;
    regular_price?: { raw_value?: string };
    discount_price?: { raw_value?: string; end_datetime?: string };
  };
  const prezzi = (body as { prices?: Prezzo[] })?.prices ?? [];
  const stati = new Map<string, number>();
  prezzi.forEach((p) =>
    conta(
      stati,
      `${p.sales_status ?? '?'}${p.discount_price ? ', scontato' : ''}`,
    ),
  );
  console.log(
    `api.ec.nintendo.com/v1/price, ${lotto.length} nsuid: ${st}, ${prezzi.length} prezzi`,
  );
  stampa(stati);
  const es = prezzi.find((p) => p.discount_price) ?? prezzi[0];
  if (es) console.log(`  es. ${JSON.stringify(es)}`);
}

// ─── PSN ─────────────────────────────────────────────────────────────────────

// La query persistente della pagina del concept, con l'hash copiato dal browser
// il 14/12/2026: il gateway accetta solo le query della sua lista ("Query not
// whitelisted" su una nostra), e l'hash non si ricostruisce dal bundle.
const PSN_HASH =
  '906eef4a71644e7c6c9c7b300b68754e385f01149240c1767bbca493c5d92485';

type PsnConcept = {
  data?: {
    conceptRetrieve?: {
      name?: string;
      defaultProduct?: {
        id?: string;
        webctas?: {
          price?: {
            basePrice?: string;
            discountedPrice?: string;
            serviceBranding?: string[];
          };
        }[];
      } | null;
    } | null;
  };
};

async function conceptPsn(id: string, locale = 'it-IT') {
  const url = new URL('https://web.np.playstation.com/api/graphql/v1/op');
  url.searchParams.set('operationName', 'queryRetrieveTelemetryDataPDPConcept');
  url.searchParams.set('variables', JSON.stringify({ conceptId: id }));
  url.searchParams.set(
    'extensions',
    JSON.stringify({ persistedQuery: { version: 1, sha256Hash: PSN_HASH } }),
  );
  return chiedi(url.toString(), {
    'Content-Type': 'application/json',
    'X-PSN-Store-Locale-Override': locale,
    'x-apollo-operation-name': 'queryRetrieveTelemetryDataPDPConcept',
  });
}

async function psn() {
  console.log('\n== PSN ==');
  const concept = await db.execute<{ id: string }>(sql`
    with c as (
      select external_id as id from external_ids
      where source = 'psn' and external_id ~ '^[0-9]+$'
      union
      select substring(w->>'url' from '/concept/([0-9]+)')
      from games g, jsonb_array_elements(g.websites) w
      where w->>'type' = 'psn' and w->>'url' ~ '/concept/[0-9]+'
    )
    select id from c order by random()`);
  console.log(`concept noti: ${concept.length}`);

  const esiti = new Map<string, number>();
  const esempi: string[] = [];
  const strani: string[] = [];
  const testi = new Set<string>();
  const regioni = new Map<string, number>();
  let fuoriEuropa: string | undefined;
  let peso = 0;
  const campione = concept.slice(0, CAMPIONE_PSN);
  for (const { id } of campione) {
    const { status, body } = await conceptPsn(id);
    peso += JSON.stringify(body).length;
    if (status !== 200) {
      conta(esiti, `${status}`);
      continue;
    }
    const c = (body as PsnConcept).data?.conceptRetrieve;
    const prodotto = c?.defaultProduct;
    const prezzi = (prodotto?.webctas ?? []).flatMap((w) =>
      w.price ? [w.price] : [],
    );
    for (const p of prezzi)
      for (const s of [p.basePrice, p.discountedPrice])
        if (s && !/^€\d{1,3},\d{2}$/.test(s)) testi.add(s);
    if (prodotto?.id) {
      const r = prodotto.id.slice(0, 2);
      conta(regioni, r);
      if (r !== 'EP') fuoriEuropa ??= id;
    }
    const acquisto = prezzi.find((p) => p.serviceBranding?.includes('NONE'));
    const plus = prezzi.some((p) => p.serviceBranding?.includes('PS_PLUS'));
    if (!c) {
      conta(esiti, 'concept sconosciuto');
      strani.push(`${id}: sconosciuto`);
    } else if (!prodotto) {
      conta(esiti, 'senza prodotto');
      strani.push(`${id} ${c.name}: senza prodotto`);
    } else if (!acquisto) {
      conta(esiti, plus ? 'solo nel Plus' : 'senza prezzo');
      strani.push(
        `${id} ${c.name} (${prodotto.id}): ${JSON.stringify(prodotto.webctas)}`,
      );
    } else {
      const scontato = acquisto.discountedPrice !== acquisto.basePrice;
      conta(
        esiti,
        `${scontato ? 'scontato' : 'prezzo pieno'}${plus ? ', anche nel Plus' : ''}`,
      );
      if (esempi.length < 3 && scontato)
        esempi.push(
          `${c.name} (${prodotto.id?.slice(0, 2)}): ${acquisto.discountedPrice} su ${acquisto.basePrice}`,
        );
    }
  }
  console.log(
    `queryRetrieveTelemetryDataPDPConcept su ${campione.length} concept, ${(peso / Math.max(campione.length, 1) / 1024).toFixed(1)} KB l'uno:`,
  );
  stampa(esiti);
  esempi.forEach((e) => console.log(`  es. ${e}`));
  strani.forEach((e) => console.log(`  caso: ${e}`));
  console.log('regione del prodotto predefinito:');
  stampa(regioni);
  console.log(
    `testi di prezzo fuori dalla forma €N,NN: ${[...testi].join(' | ') || 'nessuno'}`,
  );

  // Un prodotto non europeo con il prezzo in euro: lo stesso concept chiesto
  // come negozio USA dice se la valuta segue il locale o il prodotto.
  if (fuoriEuropa) {
    for (const locale of ['it-IT', 'en-US']) {
      const { body } = await conceptPsn(fuoriEuropa, locale);
      const p = (body as PsnConcept).data?.conceptRetrieve?.defaultProduct;
      console.log(
        `  ${fuoriEuropa} in ${locale}: ${p?.id} ${JSON.stringify(p?.webctas?.map((w) => w.price?.discountedPrice))}`,
      );
    }
  }
}

const sezioni = { xbox, nintendo, psn };
const scelte = process.argv
  .slice(2)
  .filter((a): a is keyof typeof sezioni => a in sezioni);

try {
  for (const s of scelte.length
    ? scelte
    : (Object.keys(sezioni) as (keyof typeof sezioni)[]))
    await sezioni[s]();
} finally {
  console.log(`\nrichieste: ${richieste}`);
  process.exit(0);
}
