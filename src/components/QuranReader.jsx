import { ChevronLeft, ChevronRight, Pause, Play, WifiOff } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useSurahAudio, useSurahList, useSurahText } from '../hooks/useQuran';
import { nextAyah, QARIS, safeMode, safeQari, safeSurah, SURAH_COUNT, TRANSLATION_MODES } from '../lib/quran';
import { useStore } from '../store/context';
import { sound } from '../utils/sound';
import { BottomSheet } from './overlays';

const SURAH_NUMBERS = Array.from({ length: SURAH_COUNT }, (_, i) => i + 1);

function SurahPicker({ surah, list, onChange }) {
  return (
    <select
      value={surah}
      onChange={(e) => onChange(Number(e.target.value))}
      aria-label="Surah"
      data-testid="quran-surah"
      className="h-10 min-w-0 flex-1 rounded-xl bg-elevated px-2 text-white"
    >
      {SURAH_NUMBERS.map((n) => {
        const s = list?.[n - 1];
        return (
          <option key={n} value={n}>
            {s ? `${n}. ${s.englishName} (${s.numberOfAyahs})` : `Surah ${n}`}
          </option>
        );
      })}
    </select>
  );
}

function Ayah({ ayah, mode, active, playing, onPlay }) {
  return (
    <li
      data-testid="ayah"
      data-ayah={ayah.numberInSurah}
      className={`rounded-2xl border p-3 transition-colors ${active ? 'border-sysblue/50 bg-sysblue/10' : 'border-white/5 bg-elevated/50'}`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="tabular flex h-7 min-w-7 items-center justify-center rounded-full border border-gold/40 px-1.5 text-[12px] font-semibold text-gold">
          {ayah.numberInSurah}
        </span>
        {ayah.sajda && <span className="text-[11px] font-semibold text-gold">Sajdah</span>}
        <button
          type="button"
          onClick={onPlay}
          aria-label={active && playing ? `Pause ayah ${ayah.numberInSurah}` : `Play ayah ${ayah.numberInSurah}`}
          className="ios-press flex h-9 w-9 items-center justify-center rounded-full bg-black/40 text-sysblue"
        >
          {active && playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
        </button>
      </div>
      <p className="mt-2 text-right font-arabic text-[24px] leading-[2] text-white" dir="rtl" lang="ar">
        {ayah.arabic}
      </p>
      {(mode === 'both' || mode === 'ms') && (
        <p className="mt-1.5 text-[14px] leading-relaxed text-ivory/90" lang="ms" data-testid="ayah-ms">
          {ayah.ms}
        </p>
      )}
      {(mode === 'both' || mode === 'en') && (
        <p className={`mt-1.5 text-[14px] leading-relaxed ${mode === 'both' ? 'text-mute' : 'text-ivory/90'}`} lang="en" data-testid="ayah-en">
          {ayah.en}
        </p>
      )}
    </li>
  );
}

export function QuranReader({ open, onClose }) {
  const { state, dispatch } = useStore();
  const surah = safeSurah(state.settings.quranSurah);
  const qari = safeQari(state.settings.quranQari);
  const mode = safeMode(state.settings.quranMode);
  const set = (key, value) => dispatch({ type: 'SET_SETTING', key, value });

  const list = useSurahList();
  const text = useSurahText(surah);
  const audio = useSurahAudio(surah, qari, open);

  const audioRef = useRef(null);
  const listRef = useRef(null);
  // Playback belongs to one surah + reciter; switching either starts from silence.
  const scope = `${surah}|${qari}`;
  const [play, setPlay] = useState(null); // { scope, n }: ayah (numberInSurah) being recited
  const [playing, setPlaying] = useState(false); // follows the element's own play/pause events
  const [error, setError] = useState(null); // { scope, text }
  const current = play?.scope === scope ? play.n : null;
  const audioError = error?.scope === scope ? error.text : null;
  const setAudioError = (text) => setError(text ? { scope, text } : null);

  // Silence the element when the surah or reciter changes, when the sheet closes, and on unmount.
  useEffect(() => {
    const el = audioRef.current;
    if (!el || (open && el.dataset.scope === scope)) return;
    el.pause();
    el.removeAttribute('src');
    el.load();
  }, [open, scope]);
  useEffect(() => () => audioRef.current?.pause(), []);

  const urls = audio.status === 'ready' ? audio.value.urls : null;

  // Called from a tap, so iOS allows the first play().
  const playAyah = useCallback(
    (n) => {
      const el = audioRef.current;
      if (!el || !urls?.[n]) return;
      setAudioError(null);
      setPlay({ scope, n });
      el.dataset.scope = scope;
      el.src = urls[n];
      el.play()
        .then(() => setPlaying(true))
        .catch(() => {
          setPlaying(false);
          setAudioError('Recitation could not start. Check your connection and tap play again.');
        });
    },
    // setAudioError only closes over scope
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [urls, scope],
  );

  const toggleAyah = (n) => {
    sound.playTap();
    const el = audioRef.current;
    if (current === n && el) {
      if (playing) {
        el.pause();
        setPlaying(false);
      } else {
        el.play().then(() => setPlaying(true)).catch(() => setAudioError('Recitation could not resume.'));
      }
      return;
    }
    playAyah(n);
  };

  // Keep the ayah being recited in view.
  useEffect(() => {
    if (current == null) return;
    listRef.current?.querySelector(`[data-ayah="${current}"]`)?.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
  }, [current]);

  const total = text.status === 'ready' ? text.value.ayahs.length : 0;
  const goSurah = (n) => {
    sound.playTap();
    set('quranSurah', safeSurah(n));
    listRef.current?.closest('.overflow-y-auto')?.scrollTo?.({ top: 0 });
  };

  const meta = text.status === 'ready' ? text.value : list.value?.[surah - 1];
  const qariName = QARIS.find((q) => q.id === qari).name;

  const audioUnavailable = audio.status === 'unavailable';
  const footer = (
    <div className="space-y-2 pb-2" data-testid="quran-player">
      <div className="flex items-center gap-3">
        <button
          type="button"
          disabled={!urls || !total}
          onClick={() => (current == null ? (sound.playTap(), playAyah(1)) : toggleAyah(current))}
          aria-label={playing ? 'Pause recitation' : 'Play recitation'}
          data-testid="quran-play"
          className="ios-press flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-sysblue text-white disabled:opacity-40"
        >
          {playing ? <Pause className="h-5 w-5" /> : <Play className="ml-0.5 h-5 w-5" />}
        </button>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[14px] font-semibold text-white" data-testid="quran-now">
            {current != null && total ? `Ayah ${current} of ${total}` : 'Recite from the start'}
          </p>
          <p className="truncate text-[12px] text-mute">
            {audioUnavailable ? 'Recitation needs a connection' : audio.status === 'loading' ? 'Preparing recitation…' : qariName}
          </p>
        </div>
        <select
          value={qari}
          onChange={(e) => {
            sound.playTap();
            set('quranQari', safeQari(e.target.value));
          }}
          aria-label="Reciter (Qari)"
          data-testid="quran-qari"
          className="h-10 w-[140px] shrink-0 rounded-xl bg-elevated px-2 text-white"
        >
          {QARIS.map((q) => (
            <option key={q.id} value={q.id}>
              {q.name}
            </option>
          ))}
        </select>
      </div>
      {audioError && (
        <p className="text-[12px] text-danger" role="alert">
          {audioError}
        </p>
      )}
    </div>
  );

  return (
    <>
      <audio
        ref={audioRef}
        preload="none"
        onEnded={() => {
          const next = nextAyah(current, total);
          if (next) playAyah(next);
          else setPlay(null);
        }}
        onPause={() => setPlaying(false)}
        onPlay={() => setPlaying(true)}
        onError={() => {
          if (audioRef.current?.getAttribute('src')) {
            setPlaying(false);
            setAudioError('That recitation file could not be loaded. Check your connection.');
          }
        }}
      />
      <BottomSheet
        open={open}
        onClose={onClose}
        title="Al-Quran"
        subtitle={meta ? `${meta.englishName}${meta.englishNameTranslation ? ` · ${meta.englishNameTranslation}` : ''}` : `Surah ${surah}`}
        footer={footer}
        testId="quran-sheet"
      >
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => goSurah(surah - 1)}
              disabled={surah <= 1}
              aria-label="Previous surah"
              className="ios-press flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-elevated text-white disabled:opacity-30"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <SurahPicker surah={surah} list={list.value} onChange={goSurah} />
            <button
              type="button"
              onClick={() => goSurah(surah + 1)}
              disabled={surah >= SURAH_COUNT}
              aria-label="Next surah"
              className="ios-press flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-elevated text-white disabled:opacity-30"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          <div className="grid grid-cols-4 gap-1 rounded-xl bg-black/40 p-1" role="radiogroup" aria-label="Translation">
            {TRANSLATION_MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                role="radio"
                aria-checked={mode === m.id}
                onClick={() => {
                  sound.playTap();
                  set('quranMode', m.id);
                }}
                data-testid={`quran-mode-${m.id}`}
                className={`ios-press h-8 rounded-lg text-[12px] font-semibold ${mode === m.id ? 'bg-elevated text-white' : 'text-mute'}`}
              >
                {m.label}
              </button>
            ))}
          </div>

          {text.status === 'loading' && (
            <p className="py-10 text-center text-[13px] text-mute" data-testid="quran-status">
              Loading surah…
            </p>
          )}

          {text.status === 'unavailable' && (
            <div className="flex flex-col items-center gap-2 rounded-2xl bg-elevated/60 px-4 py-8 text-center" data-testid="quran-status">
              <WifiOff className="h-6 w-6 text-mute" aria-hidden="true" />
              <p className="text-[14px] font-semibold text-white">This surah isn’t saved on your phone yet</p>
              <p className="text-[13px] leading-snug text-mute">
                Open it once with a connection and it will read offline after that. Surahs you have opened before still work.
              </p>
            </div>
          )}

          {text.status === 'ready' && (
            <>
              <div className="text-center">
                {text.value.name && (
                  <p className="font-arabic text-[26px] text-gold" lang="ar" dir="rtl">
                    {text.value.name}
                  </p>
                )}
                <p className="text-[12px] text-mute" data-testid="quran-status">
                  {[text.value.revelationType, `${total} ayahs`, text.source === 'saved' ? 'Saved on this phone' : null].filter(Boolean).join(' · ')}
                </p>
              </div>
              <ol className="space-y-2" ref={listRef}>
                {text.value.ayahs.map((a) => (
                  <Ayah
                    key={a.number}
                    ayah={a}
                    mode={mode}
                    active={current === a.numberInSurah}
                    playing={playing}
                    onPlay={() => (urls ? toggleAyah(a.numberInSurah) : setAudioError('Recitation needs a connection.'))}
                  />
                ))}
              </ol>
              <p className="text-[11px] leading-snug text-mute" data-testid="quran-credits">
                Arabic text: {text.value.credits.arabic.name}. Malay: {text.value.credits.ms.name}. English:{' '}
                {text.value.credits.en.name}. Recitation: {qariName}. Served by AlQuran Cloud (Islamic Network).
                Translations convey the meaning in another language and are not the Quran itself; translations and
                recitations remain the copyright of their translators and reciters.
              </p>
            </>
          )}
        </div>
      </BottomSheet>
    </>
  );
}
