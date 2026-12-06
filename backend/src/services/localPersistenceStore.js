const fs = require('fs');
const path = require('path');

/**
 * File-Backed Persistent Disk Store
 * Uses Render's mounted persistent disk (/var/data) when available,
 * or backend/data/ locally, so operational data survives restarts without
 * requiring the user to manually configure DATABASE_URL or MONGODB_URI.
 */
function resolvePersistencePath() {
  if (process.env.PERSISTENCE_PATH) return process.env.PERSISTENCE_PATH;
  const renderDiskDir = '/var/data';
  if (fs.existsSync(renderDiskDir)) {
    return path.join(renderDiskDir, 'resqflow-state.json');
  }
  return path.join(__dirname, '../../data/resqflow-state.json');
}

class LocalPersistenceStore {
  constructor() {
    this.filePath = resolvePersistencePath();
  }

  getStorageMode() {
    return fs.existsSync('/var/data') ? 'render_persistent_disk' : 'local_disk_json';
  }

  loadState() {
    try {
      if (!fs.existsSync(this.filePath)) return null;
      const raw = fs.readFileSync(this.filePath, 'utf8');
      return JSON.parse(raw);
    } catch (_) {
      return null;
    }
  }

  saveState(snapshot) {
    try {
      const dir = path.dirname(this.filePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      const tmpPath = `${this.filePath}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(snapshot, null, 2), 'utf8');
      fs.renameSync(tmpPath, this.filePath);
      return true;
    } catch (_) {
      return false;
    }
  }
}

const localPersistenceStore = new LocalPersistenceStore();

module.exports = {
  LocalPersistenceStore,
  localPersistenceStore,
  resolvePersistencePath
};
