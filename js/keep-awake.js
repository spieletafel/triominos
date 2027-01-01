/**
 * „Keine Bildschirmsperre“: verhindert, dass der Bildschirm während eines Spiels abschaltet.
 *
 * Zwei Wege, in dieser Reihenfolge:
 * 1. Screen Wake Lock API (Safari ab iOS 16.4, Chrome und Edge). Das System gibt die
 *    Sperre beim Wechsel in einen anderen Tab oder bei Sperren des Geräts frei. Deshalb
 *    wird sie bei jeder Rückkehr in die App neu angefordert.
 * 2. Fallback: ein winziges, stummes Video, das im Loop läuft. Ältere Browser halten den
 *    Bildschirm dann trotzdem wach. Die Videos sind hier eingebettet, damit keine Datei
 *    zusätzlich geladen werden muss.
 *
 * Auf iOS ist für das Abspielen eine Berührung nötig. Startet der Modus ohne Berührung,
 * wird beim ersten Tippen nachgeholt.
 */

const WEBM = 'data:video/webm;base64,GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQJChYECGFOAZwEAAAAAAAPkEU2bdLpNu4tTq4QVSalmU6yBoU27i1OrhBZUrmtTrIHYTbuMU6uEElTDZ1OsggElTbuMU6uEHFO7a1OsggPO7AEAAAAAAABZAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAVSalmsirXsYMPQkBNgI1MYXZmNjIuMTIuMTAyV0GNTGF2ZjYyLjEyLjEwMkSJiECPQAAAAAAAFlSua8iuAQAAAAAAAD/XgQFzxYjY8bCTNM+YppyBACK1nIN1bmSIgQCGhVZfVlA5g4EBI+ODhAJiWgDgkLCBELqBEJqBAlWwhFW5gQESVMNnQIBzc6BjwIBnyJpFo4dFTkNPREVSRIeNTGF2ZjYyLjEyLjEwMnNz2mPAi2PFiNjxsJM0z5imZ8ilRaOHRU5DT0RFUkSHmExhdmM2Mi4yOC4xMDIgbGlidnB4LXZwOWfIoUWjiERVUkFUSU9ORIeTMDA6MDA6MDEuMDAwMDAwMDAwAB9DtnVCHeeBAKOhgQAAgIJJg0IAAPAA9gA4JBwYQgAAMGAAABC///2LKgAAo5OBACgAhgBAkpwASUAAA2AAAEJAo5OBAFAAhgBAkpwASsAAA2AAAEJAo5OBAHgAhgBAkpwAScAAA2AAAEJAo5OBAKAAhgBAkpwASKAAA2AAAEJAo5OBAMgAhgBAkpwAR4AAA2AAAEJAo5OBAPAAhgBAkpwARuAAA2AAAEJAo5OBARgAhgBAkpwARkAAA2AAAEJAo5OBAUAAhgBAkpwARcAAA2AAAEJAo5OBAWgAhgBAkpwARUAAA2AAAEJAo5OBAZAAhgDAkpwAQQAAA2AAAEJAo5OBAbgAhgBAkpwAROAAA2AAAEJAo5OBAeAAhgBAkpwARGAAA2AAAEJAo5OBAggAhgBAkpwARAAAA2AAAEJAo5OBAjAAhgBAkpwAQ6AAA2AAAEJAo5OBAlgAhgBAkpwAQ0AAA2AAAEJAo5OBAoAAhgBAkpwAQwAAA2AAAEJAo5OBAqgAhgBAkpwAQsAAA2AAAEJAo5OBAtAAhgBAkpwAQoAAA2AAAEJAo5OBAvgAhgBAkpwAQkAAA2AAAEJAo5KBAyAAhgDAkpwAQAAAAgAAQkCjk4EDSACGAECSnABCAAADYAAAQkCjk4EDcACGAECSnABB4AADYAAAQkCjk4EDmACGAECSnABBwAADYAAAQkCjk4EDwACGAECSnABBgAADYAAAQkAcU7trkbuPs4EAt4r3gQHxggGr8IED';
const MP4 = 'data:video/mp4;base64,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';

export function createKeepAwake({ storageKey = 'triominos-zaehler:keep-awake', onChange = () => {} } = {}) {
  let wanted = readWanted(storageKey);
  let lock = null;
  let video = null;
  let videoPlaying = false;
  let active = false;

  const hasWakeLock = 'wakeLock' in navigator;

  function readWanted(key) {
    try {
      return localStorage.getItem(key) !== 'off';
    } catch {
      return true;
    }
  }

  function saveWanted(key, on) {
    try {
      localStorage.setItem(key, on ? 'on' : 'off');
    } catch {
      /* Speicher nicht verfügbar: die Einstellung gilt dann nur für diese Sitzung. */
    }
  }

  async function requestLock() {
    if (!hasWakeLock || document.visibilityState !== 'visible') return;
    try {
      lock = await navigator.wakeLock.request('screen');
      lock.addEventListener('release', () => {
        lock = null;
        refresh();
      });
    } catch {
      lock = null;
    }
  }

  function getVideo() {
    if (video) return video;
    video = document.createElement('video');
    video.muted = true;
    video.loop = true;
    video.playsInline = true;
    video.setAttribute('playsinline', '');
    video.setAttribute('aria-hidden', 'true');
    video.tabIndex = -1;
    Object.assign(video.style, {
      position: 'fixed',
      width: '1px',
      height: '1px',
      opacity: '0',
      pointerEvents: 'none',
      left: '-10px',
      top: '-10px',
    });
    video.src = video.canPlayType('video/webm') ? WEBM : MP4;
    document.body.append(video);
    return video;
  }

  async function playVideo() {
    try {
      await getVideo().play();
      videoPlaying = true;
    } catch {
      videoPlaying = false;
    }
  }

  function stopAll() {
    if (lock) {
      lock.release().catch(() => {});
      lock = null;
    }
    if (video) video.pause();
    videoPlaying = false;
  }

  /** Gleicht den Zustand mit der Einstellung ab. Läuft nur bei sichtbarer Seite. */
  async function refresh() {
    if (!wanted) {
      stopAll();
      setActive(false);
      return;
    }
    if (document.visibilityState !== 'visible') {
      setActive(false);
      return;
    }
    if (!lock) await requestLock();
    if (!lock && !videoPlaying) await playVideo();
    setActive(Boolean(lock) || videoPlaying);
  }

  function setActive(value) {
    const changed = active !== value;
    active = value;
    if (changed || value === false) onChange({ wanted, active });
  }

  /** Ohne Berührung kann iOS das Video nicht starten: beim nächsten Tippen nachholen. */
  function armOnGesture() {
    if (!wanted || active) return;
    const retry = () => {
      refresh();
      document.removeEventListener('pointerdown', retry);
      document.removeEventListener('keydown', retry);
    };
    document.addEventListener('pointerdown', retry);
    document.addEventListener('keydown', retry);
  }

  return {
    get wanted() {
      return wanted;
    },
    get active() {
      return active;
    },
    /** Startet den Modus und prüft, ob er wirklich läuft. */
    async start() {
      document.addEventListener('visibilitychange', refresh);
      await refresh();
      armOnGesture();
    },
    /** Schaltet den Modus um, z. B. durch einen Knopf. */
    async toggle() {
      wanted = !wanted;
      saveWanted(storageKey, wanted);
      await refresh();
      if (wanted) armOnGesture();
    },
  };
}
