import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import process from 'node:process';

// Gradle esegue `node` mentre valuta il progetto, e il plugin Android cerca
// l'SDK in ANDROID_HOME. WebStorm e i processi non interattivi non leggono
// ~/.bashrc, dove stanno nvm e l'export dell'SDK: qui si ricostruiscono
// entrambi prima di lanciare Gradle, senza dipendere da come è partito pnpm.
const sdk = process.env.ANDROID_HOME || path.join(homedir(), 'Android', 'Sdk');
if (!existsSync(sdk)) {
  console.error(
    `SDK Android non trovata: imposta ANDROID_HOME o installala in ${sdk}`,
  );
  process.exit(1);
}
process.env.ANDROID_HOME = sdk;

process.env.PATH = `${path.dirname(process.execPath)}${path.delimiter}${process.env.PATH}`;

function run(command, args, options) {
  const done = spawnSync(command, args, {
    stdio: 'inherit',
    ...options,
  });
  if (done.error || done.status !== 0) {
    process.exit(done.status ?? 1);
  }
}

run(
  process.execPath,
  ['node_modules/expo/bin/cli', 'prebuild', '-p', 'android', '--clean', '--no-install'],
);

run('./gradlew', ['assembleRelease'], { cwd: 'android' });
