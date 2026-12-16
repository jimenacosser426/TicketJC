const fs = require('node:fs/promises');
const path = require('node:path');
const { DATA_DIR } = require('../config/paths');

// Cola en memoria por archivo para evitar escrituras simultáneas que corrompan el JSON
const writeQueues = new Map();

function resolveDataFile(filename) {
  const safeName = path.basename(filename);
  return path.join(DATA_DIR, safeName);
}

async function readJson(filename, fallbackValue = []) {
  const filePath = resolveDataFile(filename);

  try {
    const raw = await fs.readFile(filePath, 'utf8');
    return JSON.parse(raw);
  } catch (err) {
    if (err.code === 'ENOENT') {
      const clonedFallback = structuredClone(fallbackValue);
      await writeJson(filename, clonedFallback);
      return clonedFallback;
    }
    throw err;
  }
}

function writeJson(filename, data) {
  const filePath = resolveDataFile(filename);
  const previousTask = writeQueues.get(filePath) || Promise.resolve();

  const nextTask = previousTask.then(async () => {
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    const tempPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
    const serialized = JSON.stringify(data, null, 2);
    await fs.writeFile(tempPath, serialized, 'utf8');
    await fs.rename(tempPath, filePath);
  });

  writeQueues.set(
    filePath,
    nextTask.catch(() => {})
  );

  return nextTask;
}

module.exports = {
  readJson,
  writeJson
};