import { useCallback, useEffect, useRef, useState } from 'react';

function getSpeechRecognitionCtor() {
  if (typeof window === 'undefined') return null;
  return window.SpeechRecognition || window.webkitSpeechRecognition || null;
}

const ERROR_MESSAGES = {
  'not-allowed': 'Microphone permission was denied. Allow mic access in your browser settings.',
  'service-not-allowed': 'Speech recognition is blocked in this browser.',
  'audio-capture': 'No microphone was found on this device.',
  'no-speech': 'No speech heard. Tap the mic and try again.',
  network: 'Speech recognition needs a network connection or on-device speech pack.',
};

/**
 * Lightweight, zero-dependency React hook wrapping the browser's built-in
 * Web Speech API (SpeechRecognition / webkitSpeechRecognition).
 */
export function useSpeechToText({ onResult, lang } = {}) {
  const supported = !!getSpeechRecognitionCtor();
  const [listening, setListening] = useState(false);
  const [interimText, setInterimText] = useState('');
  const [error, setError] = useState('');

  const recRef = useRef(null);
  const onResultRef = useRef(onResult);
  useEffect(() => {
    onResultRef.current = onResult;
  }, [onResult]);

  const stop = useCallback(() => {
    const rec = recRef.current;
    recRef.current = null;
    if (rec) {
      try {
        rec.stop();
      } catch {
        // Ignore stop errors if recognition already ended.
      }
    }
    setListening(false);
    setInterimText('');
  }, []);

  const start = useCallback(() => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setError('Voice typing is not supported in this browser. Type your entry instead.');
      return;
    }
    stop();
    setError('');
    setInterimText('');

    const rec = new Ctor();
    rec.lang = lang || (typeof navigator !== 'undefined' && navigator.language) || 'en-IN';
    rec.interimResults = true;
    rec.continuous = false;
    rec.maxAlternatives = 1;

    let finalTranscript = '';

    rec.onstart = () => {
      setListening(true);
    };

    rec.onresult = (event) => {
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        const transcript = res[0]?.transcript || '';
        if (res.isFinal) {
          finalTranscript += (finalTranscript ? ' ' : '') + transcript.trim();
        } else {
          interim += transcript;
        }
      }
      setInterimText(interim.trim());
      const combined = (finalTranscript + (interim ? ' ' + interim : '')).trim();
      if (combined && onResultRef.current) {
        onResultRef.current(combined, { isFinal: !interim });
      }
    };

    rec.onerror = (event) => {
      const code = event?.error;
      if (code === 'aborted') return;
      setError(ERROR_MESSAGES[code] || 'Could not capture voice input. Please try again.');
      setListening(false);
      setInterimText('');
    };

    rec.onend = () => {
      recRef.current = null;
      setListening(false);
      setInterimText('');
    };

    recRef.current = rec;
    try {
      rec.start();
    } catch {
      recRef.current = null;
      setListening(false);
      setError('Could not start microphone. Please try again.');
    }
  }, [lang, stop]);

  const toggle = useCallback(() => {
    if (listening) stop();
    else start();
  }, [listening, start, stop]);

  useEffect(() => () => stop(), [stop]);

  return {
    supported,
    listening,
    interimText,
    error,
    setError,
    start,
    stop,
    toggle,
  };
}
