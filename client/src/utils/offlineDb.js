export async function openMatchDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('krikbuzz-live', 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('scorecards')) db.createObjectStore('scorecards');
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function cacheScorecard(snapshot) {
  if (!('indexedDB' in window)) return;
  const db = await openMatchDatabase();
  await new Promise((resolve, reject) => {
    const tx = db.transaction('scorecards', 'readwrite');
    tx.objectStore('scorecards').put({ snapshot, cachedAt: new Date().toISOString() }, 'demo');
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function readCachedScorecard() {
  if (!('indexedDB' in window)) return null;
  const db = await openMatchDatabase();
  const value = await new Promise((resolve, reject) => {
    const tx = db.transaction('scorecards', 'readonly');
    const request = tx.objectStore('scorecards').get('demo');
    request.onsuccess = () => resolve(request.result || null);
    request.onerror = () => reject(request.error);
  });
  db.close();
  return value;
}
