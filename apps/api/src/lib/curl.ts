// Un cURL «Copia come bash» di Chrome o Firefox: lo incollano le probe che
// rifanno una richiesta del browser, e l'utente per la wishlist Nintendo.

/**
 * Spezza un comando shell nei suoi argomenti. Gestisce quello che i browser
 * producono: apici singoli, apici doppi, `$'…'` con le sequenze di escape, e la
 * barra rovesciata a fine riga.
 */
function tokenize(command: string): string[] {
  const tokens: string[] = [];
  let current = '';
  let inToken = false;
  let i = 0;

  const push = () => {
    if (inToken) tokens.push(current);
    current = '';
    inToken = false;
  };

  while (i < command.length) {
    const c = command[i]!;

    if (c === '\\' && command[i + 1] === '\n') {
      i += 2;
    } else if (c === '\\' && command[i + 1] === '\r') {
      i += command[i + 2] === '\n' ? 3 : 2;
    } else if (/\s/.test(c)) {
      push();
      i++;
    } else if (c === "'") {
      inToken = true;
      const end = command.indexOf("'", i + 1);
      if (end < 0) throw new Error('apice singolo non chiuso');
      current += command.slice(i + 1, end);
      i = end + 1;
    } else if (c === '$' && command[i + 1] === "'") {
      inToken = true;
      i += 2;
      while (i < command.length && command[i] !== "'") {
        if (command[i] === '\\') {
          const n = command[i + 1]!;
          if (n === 'n') current += '\n';
          else if (n === 't') current += '\t';
          else if (n === 'r') current += '\r';
          else if (n === 'u') {
            current += String.fromCharCode(
              parseInt(command.slice(i + 2, i + 6), 16),
            );
            i += 4;
          } else if (n === 'x') {
            current += String.fromCharCode(
              parseInt(command.slice(i + 2, i + 4), 16),
            );
            i += 2;
          } else current += n;
          i += 2;
        } else {
          current += command[i++];
        }
      }
      i++;
    } else if (c === '"') {
      inToken = true;
      i++;
      while (i < command.length && command[i] !== '"') {
        if (command[i] === '\\' && '"\\$`'.includes(command[i + 1] ?? '')) {
          current += command[i + 1];
          i += 2;
        } else {
          current += command[i++];
        }
      }
      i++;
    } else {
      inToken = true;
      current += c;
      i++;
    }
  }
  push();
  return tokens;
}

export type Parsed = {
  url: string;
  /** `-X`, se c'è; altrimenti POST con un corpo e GET senza. */
  method: string | null;
  headers: Record<string, string>;
  body: string;
  /** Il valore dell'header dei cookie, da `-H 'cookie: …'` o da `-b`. */
  cookie: string;
};

export function parseCurl(command: string): Parsed {
  const tokens = tokenize(command.trim());
  if (tokens[0] !== 'curl') throw new Error('non è un comando curl');

  let url = '';
  let method: string | null = null;
  let body = '';
  let cookie = '';
  const headers: Record<string, string> = {};

  for (let i = 1; i < tokens.length; i++) {
    const t = tokens[i]!;
    if (t === '-H' || t === '--header') {
      const raw = tokens[++i] ?? '';
      const at = raw.indexOf(':');
      const name = raw.slice(0, at).trim().toLowerCase();
      const value = raw.slice(at + 1).trim();
      if (name === 'cookie') cookie = value;
      else if (name) headers[name] = value;
    } else if (t === '-X' || t === '--request') {
      method = (tokens[++i] ?? '').toUpperCase();
    } else if (t === '-b' || t === '--cookie') {
      cookie = tokens[++i] ?? '';
    } else if (
      t === '--data-raw' ||
      t === '--data' ||
      t === '--data-binary' ||
      t === '-d'
    ) {
      body = tokens[++i] ?? '';
    } else if (!t.startsWith('-') && !url) {
      url = t;
    }
  }

  if (!url) throw new Error('nel cURL non trovo l’indirizzo');
  return { url, method, headers, body, cookie };
}
