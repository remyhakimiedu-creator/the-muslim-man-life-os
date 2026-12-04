import { describe, expect, it } from 'vitest';
import {
  nextAyah,
  parseSurahAudio,
  parseSurahList,
  parseSurahText,
  safeMode,
  safeQari,
  safeSurah,
  surahAudioUrl,
  surahTextUrl,
} from './quran';

// Shape-only stand-ins for AlQuran Cloud responses. The strings are placeholders,
// deliberately NOT Quran text or translation: these tests check structure and
// alignment, never content. Field names follow the provider's OpenAPI spec and a
// live response to /surah/112/editions/quran-uthmani,en.sahih,ms.basmeih,ar.alafasy
// inspected on 2026-12-04 (the sandbox could not save that response verbatim).

const block = (identifier, surah, count, { format = 'text', firstGlobal = 6222, audio = false } = {}) => ({
  number: surah,
  name: 'NAME',
  englishName: 'English Name',
  englishNameTranslation: 'Meaning',
  revelationType: 'Meccan',
  numberOfAyahs: count,
  ayahs: Array.from({ length: count }, (_, i) => ({
    number: firstGlobal + i,
    numberInSurah: i + 1,
    text: `${identifier} placeholder ${i + 1}`,
    sajda: false,
    ...(audio
      ? {
          audio: `https://cdn.islamic.network/quran/audio/128/${identifier}/${firstGlobal + i}.mp3`,
          audioSecondary: [`https://cdn.islamic.network/quran/audio/64/${identifier}/${firstGlobal + i}.mp3`],
        }
      : {}),
  })),
  edition: { identifier, englishName: `${identifier} name`, format, type: format === 'audio' ? 'versebyverse' : 'translation' },
});

const textResponse = (surah = 112, count = 4) => ({
  code: 200,
  status: 'OK',
  data: [block('quran-uthmani', surah, count), block('en.sahih', surah, count), block('ms.basmeih', surah, count)],
});

describe('Quran reader (AlQuran Cloud)', () => {
  it('builds documented URLs', () => {
    expect(surahTextUrl(1)).toBe('https://api.alquran.cloud/v1/surah/1/editions/quran-uthmani,en.sahih,ms.basmeih');
    expect(surahAudioUrl(36, 'ar.husary')).toBe('https://api.alquran.cloud/v1/surah/36/editions/ar.husary');
  });

  it('lines up Arabic, Malay and English ayah by ayah', () => {
    const s = parseSurahText(textResponse(), 112);
    expect(s.ayahs).toHaveLength(4);
    expect(s.ayahs[2]).toMatchObject({ numberInSurah: 3, arabic: 'quran-uthmani placeholder 3', en: 'en.sahih placeholder 3', ms: 'ms.basmeih placeholder 3' });
    expect(s.credits.ms.name).toBe('ms.basmeih name');
  });

  it('accepts the editions in any order', () => {
    const json = textResponse();
    json.data.reverse();
    expect(parseSurahText(json, 112)?.ayahs).toHaveLength(4);
  });

  it('refuses anything that could put a translation next to the wrong ayah', () => {
    const missing = textResponse();
    missing.data.pop();
    expect(parseSurahText(missing, 112)).toBeNull();

    const short = textResponse();
    short.data[1].ayahs.pop();
    short.data[1].numberOfAyahs = 3;
    expect(parseSurahText(short, 112)).toBeNull();

    const shifted = textResponse();
    shifted.data[2].ayahs[1].number += 1;
    expect(parseSurahText(shifted, 112)).toBeNull();

    const gap = textResponse();
    gap.data[0].ayahs[2].numberInSurah = 4;
    expect(parseSurahText(gap, 112)).toBeNull();

    const blank = textResponse();
    blank.data[1].ayahs[0].text = ' ';
    expect(parseSurahText(blank, 112)).toBeNull();

    expect(parseSurahText(textResponse(113), 112)).toBeNull(); // wrong surah
    expect(parseSurahText({ code: 404, status: 'Not found', data: 'x' }, 112)).toBeNull();
    expect(parseSurahText(null, 112)).toBeNull();
  });

  it('reads recitation URLs only from the documented CDN', () => {
    const json = { code: 200, status: 'OK', data: [block('ar.alafasy', 112, 4, { format: 'audio', audio: true })] };
    const a = parseSurahAudio(json, 112, 'ar.alafasy');
    expect(a.urls[1]).toBe('https://cdn.islamic.network/quran/audio/128/ar.alafasy/6222.mp3');
    expect(Object.keys(a.urls)).toHaveLength(4);

    expect(parseSurahAudio(json, 112, 'ar.husary')).toBeNull(); // different reciter than asked for
    const foreign = structuredClone(json);
    foreign.data[0].ayahs[0].audio = 'https://example.com/x.mp3';
    expect(parseSurahAudio(foreign, 112, 'ar.alafasy')).toBeNull();
    const textOnly = { code: 200, data: [block('ar.alafasy', 112, 4)] };
    expect(parseSurahAudio(textOnly, 112, 'ar.alafasy')).toBeNull();
  });

  it('validates the surah list', () => {
    const data = Array.from({ length: 114 }, (_, i) => ({ number: i + 1, name: 'N', englishName: `S${i + 1}`, englishNameTranslation: 'M', numberOfAyahs: 5, revelationType: 'Meccan' }));
    expect(parseSurahList({ code: 200, data })).toHaveLength(114);
    expect(parseSurahList({ code: 200, data: data.slice(1) })).toBeNull();
  });

  it('cleans settings from disk or a backup', () => {
    expect(safeSurah(0)).toBe(1);
    expect(safeSurah(115)).toBe(1);
    expect(safeSurah(2.5)).toBe(1);
    expect(safeSurah(18)).toBe(18);
    expect(safeQari('ar.unknown')).toBe('ar.alafasy');
    expect(safeQari('ar.husary')).toBe('ar.husary');
    expect(safeMode('fr')).toBe('both');
  });

  it('advances ayah by ayah and stops at the end', () => {
    expect(nextAyah(1, 7)).toBe(2);
    expect(nextAyah(7, 7)).toBeNull();
    expect(nextAyah(null, 7)).toBeNull();
  });
});
