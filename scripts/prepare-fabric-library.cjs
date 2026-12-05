const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash } = require('node:crypto');
const sharp = require('sharp');

async function prepareFabricLibrary() {
  const groups = { Curtains: 'curtains1', Sheer: 'sheer' };
  const library = {};
  for (const [label, folder] of Object.entries(groups)) {
    const source = path.join('public', 'images', folder);
    const files = await fs.readdir(source, { withFileTypes: true }).catch(error => {
      if (error.code === 'ENOENT') return [];
      throw error;
    });
    library[label] = [];
    for (const file of files.sort((a, b) => a.name.localeCompare(b.name))) {
      if (!file.isFile() || !/\.(?:jpe?g|png|webp|avif)$/i.test(file.name)) continue;
      const input = path.join(source, file.name);
      const name = /^[a-z0-9_-][a-z0-9_.-]*$/i.test(file.name) ? file.name :
        createHash('sha256').update(file.name).digest('hex');
      const url = '/images/fabric-library/' + folder + '/' + name + '.webp';
      const output = path.join('public', url.slice(1));
      const stored = await fs.stat(output).catch(error => {
        if (error.code === 'ENOENT') return undefined;
        throw error;
      });
      if (!stored || stored.mtimeMs < (await fs.stat(input)).mtimeMs) {
        await fs.mkdir(path.dirname(output), { recursive: true });
        const temporary = output + '.' + process.pid + '.tmp';
        await sharp(input).rotate().resize(1600, 1600, { fit: 'inside', withoutEnlargement: true })
          .webp({ quality: 84 }).toFile(temporary);
        await fs.rename(temporary, output);
      }
      library[label].push({ name: file.name, path: url, original: '/images/' + folder + '/' + encodeURIComponent(file.name) });
    }
  }
  return library;
}

module.exports = { prepareFabricLibrary };

async function pruneOriginalsFromTraces(directory) {
  let removed = 0;
  for (const entry of await fs.readdir(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      removed += await pruneOriginalsFromTraces(file);
    } else if (entry.name.endsWith('.nft.json')) {
      const trace = JSON.parse(await fs.readFile(file, 'utf8'));
      const files = trace.files.filter(asset => !/\/public\/images\/(?:curtains1|sheer)\//.test('/' + asset.replace(/\\/g, '/')));
      if (files.length !== trace.files.length) {
        removed += trace.files.length - files.length;
        await fs.writeFile(file, JSON.stringify({ ...trace, files }));
      }
    }
  }
  return removed;
}

// Next's route trace exclusions can miss Windows path separators.
if (require.main === module) {
  pruneOriginalsFromTraces('.next').then(count => {
    console.log('Catalogue image build: removed ' + count + ' original-photo references from function traces.');
  }).catch(error => { console.error(error); process.exitCode = 1; });
}
