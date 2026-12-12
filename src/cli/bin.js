#!/usr/bin/env node
import { main } from './main.js';

// Exit quietly when the reader goes away, for example `figurehead | head`.
for (const stream of [process.stdout, process.stderr]) {
  stream.on('error', (err) => {
    if (/** @type {NodeJS.ErrnoException} */ (err).code === 'EPIPE') process.exit(process.exitCode ?? 0);
    throw err;
  });
}

main(process.argv.slice(2)).then(
  (code) => {
    process.exitCode = code;
  },
  (err) => {
    process.stderr.write(`figurehead: ${err?.stack || err}\n`);
    process.exitCode = 2;
  }
);
