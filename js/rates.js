// EUR -> CZK exchange rate, cached in localStorage and refreshed once a day.
// Frankfurter (ECB reference rates) is the main source; open.er-api.com is the
// fallback. Both are free, key-less and CORS-friendly.
// Exposed as window.ContasRates (plain script, no ES modules).

(function (global) {
  const RATE_KEY = 'contas_rate_v1';
  const DEFAULT_RATE = 24.35; // used only if there is no cache and the network call fails
  // frankfurter.app now redirects to frankfurter.dev, so call the new host directly.
  const SOURCES = [
    {
      url: 'https://api.frankfurter.dev/v1/latest?base=EUR&symbols=CZK',
      pick: (data) => data?.rates?.CZK,
    },
    {
      url: 'https://open.er-api.com/v6/latest/EUR',
      pick: (data) => data?.rates?.CZK,
    },
  ];

  async function fetchRate() {
    let lastError;
    for (const source of SOURCES) {
      try {
        const res = await fetch(source.url);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const rate = source.pick(await res.json());
        if (!rate) throw new Error('Resposta sem taxa CZK');
        return rate;
      } catch (err) {
        lastError = err;
      }
    }
    throw lastError;
  }

  function readCache() {
    try {
      const raw = localStorage.getItem(RATE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function writeCache(data) {
    localStorage.setItem(RATE_KEY, JSON.stringify(data));
  }

  function isSameDay(isoTimestamp) {
    const d = new Date(isoTimestamp);
    const now = new Date();
    return (
      d.getFullYear() === now.getFullYear() &&
      d.getMonth() === now.getMonth() &&
      d.getDate() === now.getDate()
    );
  }

  // Returns { rate, fetchedAt, stale }. `stale` means the value is a cached/
  // fallback value, not a value fetched moments ago.
  async function getRate({ forceRefresh = false } = {}) {
    const cached = readCache();
    if (cached && !forceRefresh && isSameDay(cached.fetchedAt)) {
      return { ...cached, stale: false };
    }

    try {
      const rate = await fetchRate();
      const fresh = { rate, fetchedAt: new Date().toISOString() };
      writeCache(fresh);
      return { ...fresh, stale: false };
    } catch (err) {
      if (cached) return { ...cached, stale: true };
      return { rate: DEFAULT_RATE, fetchedAt: null, stale: true };
    }
  }

  global.ContasRates = { getRate };
})(window);
