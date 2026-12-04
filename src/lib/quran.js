// Quran text, translations and recitation from AlQuran Cloud (Islamic Network).
//
// Checked against the provider's own documentation on 2026-12-04:
//   API reference  https://alquran.cloud/api  (OpenAPI: api.alquran.cloud/v1/documentation/openapi/yaml)
//   Audio CDN      https://alquran.cloud/cdn  (cdn.islamic.network/quran/audio/{bitrate}/{edition}/{ayah}.mp3)
//   Terms          https://alquran.cloud/terms-and-conditions
// Terms in short: free, no key. Show the Quran text unaltered. Credit the
// translator by name. Translations and recitations stay the copyright of their
// translators and reciters; streaming for personal use is allowed.
//
// Every parser here returns null on anything unexpected. A misaligned
// translation next to the wrong ayah is worse than showing nothing.

export const QURAN_API = 'https://api.alquran.cloud/v1';
export const SURAH_COUNT = 114;

/** Text editions, all listed by the API (edition/language/ms, edition/language/en). */
export const TEXT_EDITIONS = {
  arabic: 'quran-uthmani',
  en: 'en.sahih',
  ms: 'ms.basmeih',
};

/**
 * Verse-by-verse Arabic recitations. Identifiers and names are copied from
 * api.alquran.cloud/v1/edition/format/audio (type "versebyverse").
 */
export const QARIS = [
  { id: 'ar.alafasy', name: 'Mishary Alafasy' },
  { id: 'ar.husary', name: 'Husary' },
  { id: 'ar.abdurrahmaansudais', name: 'Abdurrahmaan As-Sudais' },
  { id: 'ar.mahermuaiqly', name: 'Maher Al Muaiqly' },
  { id: 'ar.abdullahbasfar', name: 'Abdullah Basfar' },
  { id: 'ar.hudhaify', name: 'Hudhaify' },
];
export const DEFAULT_QARI = QARIS[0].id;

export const TRANSLATION_MODES = [
  { id: 'both', label: 'BM + EN' },
  { id: 'ms', label: 'Bahasa' },
  { id: 'en', label: 'English' },
  { id: 'none', label: 'Arabic' },
];

export const isSurahNumber = (n) => Number.isInteger(n) && n >= 1 && n <= SURAH_COUNT;
export const safeSurah = (n) => (isSurahNumber(n) ? n : 1);
export const safeQari = (id) => (QARIS.some((q) => q.id === id) ? id : DEFAULT_QARI);
export const safeMode = (id) => (TRANSLATION_MODES.some((m) => m.id === id) ? id : 'both');

export const surahListUrl = () => `${QURAN_API}/surah`;
export const surahTextUrl = (n) =>
  `${QURAN_API}/surah/${n}/editions/${[TEXT_EDITIONS.arabic, TEXT_EDITIONS.en, TEXT_EDITIONS.ms].join(',')}`;
export const surahAudioUrl = (n, qari) => `${QURAN_API}/surah/${n}/editions/${qari}`;

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const nonEmpty = (v) => typeof v === 'string' && v.trim().length > 0;
const okEnvelope = (json) => isObj(json) && json.code === 200 && Array.isArray(json.data);

/** /surah → [{ number, name, englishName, englishNameTranslation, numberOfAyahs, revelationType }] */
export function parseSurahList(json) {
  if (!okEnvelope(json) || json.data.length !== SURAH_COUNT) return null;
  const list = [];
  for (let i = 0; i < SURAH_COUNT; i++) {
    const s = json.data[i];
    if (!isObj(s) || s.number !== i + 1 || !nonEmpty(s.englishName) || !Number.isInteger(s.numberOfAyahs) || s.numberOfAyahs < 1) {
      return null;
    }
    list.push({
      number: s.number,
      name: nonEmpty(s.name) ? s.name : '',
      englishName: s.englishName,
      englishNameTranslation: nonEmpty(s.englishNameTranslation) ? s.englishNameTranslation : '',
      numberOfAyahs: s.numberOfAyahs,
      revelationType: nonEmpty(s.revelationType) ? s.revelationType : '',
    });
  }
  return list;
}

/** Find one edition's surah in a multi-edition response and check it is the surah asked for. */
function editionBlock(json, surah, identifier) {
  const block = json.data.find((d) => isObj(d) && isObj(d.edition) && d.edition.identifier === identifier);
  if (!block || block.number !== surah || !Array.isArray(block.ayahs) || !block.ayahs.length) return null;
  if (Number.isInteger(block.numberOfAyahs) && block.numberOfAyahs !== block.ayahs.length) return null;
  // Ayahs must run 1, 2, 3 … with no gaps, or the translations could slip out of line.
  for (let i = 0; i < block.ayahs.length; i++) {
    const a = block.ayahs[i];
    if (!isObj(a) || a.numberInSurah !== i + 1 || !Number.isInteger(a.number)) return null;
  }
  return block;
}

const editionCredit = (block) => ({
  identifier: block.edition.identifier,
  name: nonEmpty(block.edition.englishName) ? block.edition.englishName : block.edition.identifier,
});

/**
 * Arabic + English + Malay for one surah, line by line.
 * The Arabic is kept exactly as the API sends it.
 */
export function parseSurahText(json, surah) {
  if (!okEnvelope(json) || !isSurahNumber(surah)) return null;
  const ar = editionBlock(json, surah, TEXT_EDITIONS.arabic);
  const en = editionBlock(json, surah, TEXT_EDITIONS.en);
  const ms = editionBlock(json, surah, TEXT_EDITIONS.ms);
  if (!ar || !en || !ms) return null;
  if (en.ayahs.length !== ar.ayahs.length || ms.ayahs.length !== ar.ayahs.length) return null;

  const ayahs = [];
  for (let i = 0; i < ar.ayahs.length; i++) {
    const a = ar.ayahs[i];
    // The same ayah in every edition shares one global number (1–6236).
    if (en.ayahs[i].number !== a.number || ms.ayahs[i].number !== a.number) return null;
    if (!nonEmpty(a.text) || !nonEmpty(en.ayahs[i].text) || !nonEmpty(ms.ayahs[i].text)) return null;
    ayahs.push({
      number: a.number,
      numberInSurah: a.numberInSurah,
      arabic: a.text,
      en: en.ayahs[i].text,
      ms: ms.ayahs[i].text,
      sajda: Boolean(a.sajda),
    });
  }

  return {
    number: surah,
    name: nonEmpty(ar.name) ? ar.name : '',
    englishName: nonEmpty(ar.englishName) ? ar.englishName : `Surah ${surah}`,
    englishNameTranslation: nonEmpty(ar.englishNameTranslation) ? ar.englishNameTranslation : '',
    revelationType: nonEmpty(ar.revelationType) ? ar.revelationType : '',
    ayahs,
    credits: { arabic: editionCredit(ar), en: editionCredit(en), ms: editionCredit(ms) },
  };
}

const AUDIO_ORIGIN = 'https://cdn.islamic.network/';

/** One recitation of a surah → { qari, name, urls: { [numberInSurah]: mp3 url } } */
export function parseSurahAudio(json, surah, qari) {
  if (!okEnvelope(json) || !isSurahNumber(surah)) return null;
  const block = editionBlock(json, surah, qari);
  if (!block || block.edition.format !== 'audio') return null;
  const urls = {};
  for (const a of block.ayahs) {
    // Only play files from the provider's documented CDN.
    if (typeof a.audio !== 'string' || !a.audio.startsWith(AUDIO_ORIGIN) || !a.audio.endsWith('.mp3')) return null;
    urls[a.numberInSurah] = a.audio;
  }
  return { qari, name: editionCredit(block).name, urls };
}

/** Next ayah to play after `current`, or null at the end of the surah. */
export function nextAyah(current, total) {
  return Number.isInteger(current) && current >= 1 && current < total ? current + 1 : null;
}
