'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');

const publicFiles = ['index.html', 'style.css', 'app.js', 'modules.js', 'market.js', 'market.css', 'mapa.webp'];

async function build() {
  const output = path.join(__dirname, 'dist');
  await fs.mkdir(output, {recursive: true});
  await Promise.all(publicFiles.map(file => fs.copyFile(path.join(__dirname, file), path.join(output, file))));
}

build().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
