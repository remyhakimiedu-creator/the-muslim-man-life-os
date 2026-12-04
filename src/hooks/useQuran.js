import { useEffect, useState } from 'react';
import { parseSurahAudio, parseSurahList, parseSurahText, surahAudioUrl, surahListUrl, surahTextUrl } from '../lib/quran';

// Surahs you have opened are kept on the phone so they read offline next time.
// The Quran text never changes, so a saved copy is used before the network.
// The service worker only manages its own "life-os-shell-*" caches and leaves
// this one alone.
export const QURAN_CACHE = 'life-os-quran-v1';
const MAX_SAVED = 40; // responses; Al-Baqarah with three editions is ~350 KB

const hasCaches = () => typeof caches !== 'undefined';

async function readSaved(url) {
  if (!hasCaches()) return null;
  try {
    const hit = await (await caches.open(QURAN_CACHE)).match(url);
    return hit ? await hit.json() : null;
  } catch {
    return null;
  }
}

async function save(url, json) {
  if (!hasCaches()) return;
  try {
    const cache = await caches.open(QURAN_CACHE);
    await cache.delete(url); // re-insert so the newest is last
    await cache.put(url, new Response(JSON.stringify(json), { headers: { 'Content-Type': 'application/json' } }));
    const keys = await cache.keys();
    for (const old of keys.slice(0, Math.max(0, keys.length - MAX_SAVED))) await cache.delete(old);
  } catch {
    /* storage full or unavailable: reading still works online */
  }
}

/** Saved copy first, then the network. Resolves { value, source } or throws. */
async function load(url, parse) {
  const saved = await readSaved(url);
  const fromSaved = saved ? parse(saved) : null;
  if (fromSaved) return { value: fromSaved, source: 'saved' };
  const r = await fetch(url);
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const json = await r.json();
  const value = parse(json);
  if (!value) throw new Error('Unexpected response');
  await save(url, json);
  return { value, source: 'live' };
}

function useOnlineTick() {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const bump = () => setTick((n) => n + 1);
    window.addEventListener('online', bump);
    return () => window.removeEventListener('online', bump);
  }, []);
  return tick;
}

/** Status: loading | ready | unavailable. `key` changes reset the result. */
function useLoad(key, url, parse, enabled = true) {
  const online = useOnlineTick();
  const [result, setResult] = useState(null);

  useEffect(() => {
    if (!enabled) return undefined;
    let cancelled = false;
    load(url, parse)
      .then((r) => !cancelled && setResult({ key, status: 'ready', ...r }))
      .catch(() => !cancelled && setResult({ key, status: 'unavailable', value: null }));
    return () => {
      cancelled = true;
    };
    // parse is a stable module function; url follows key
  }, [key, url, parse, enabled, online]);

  if (!enabled) return { status: 'idle', value: null };
  return result?.key === key ? result : { status: 'loading', value: null };
}

export const useSurahList = () => useLoad('list', surahListUrl(), parseSurahList);

const parseTextFor = new Map();
const textParser = (n) => {
  if (!parseTextFor.has(n)) parseTextFor.set(n, (json) => parseSurahText(json, n));
  return parseTextFor.get(n);
};
export const useSurahText = (n) => useLoad(`text-${n}`, surahTextUrl(n), textParser(n));

const parseAudioFor = new Map();
const audioParser = (n, qari) => {
  const k = `${n}|${qari}`;
  if (!parseAudioFor.has(k)) parseAudioFor.set(k, (json) => parseSurahAudio(json, n, qari));
  return parseAudioFor.get(k);
};
export const useSurahAudio = (n, qari, enabled) =>
  useLoad(`audio-${n}-${qari}`, surahAudioUrl(n, qari), audioParser(n, qari), enabled);
