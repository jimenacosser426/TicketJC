const path = require('node:path');

const ROOT_DIR = path.resolve(__dirname, '..', '..');
const SERVER_DIR = path.join(ROOT_DIR, 'server');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const DATA_DIR = path.join(SERVER_DIR, 'data');
const UPLOADS_DIR = path.join(SERVER_DIR, 'uploads');

module.exports = {
  ROOT_DIR,
  SERVER_DIR,
  PUBLIC_DIR,
  DATA_DIR,
  UPLOADS_DIR
};