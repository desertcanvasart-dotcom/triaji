'use client';

import { useState, useRef, useCallback, useEffect } from 'react';
import { VoiceRecorder } from '@/lib/voice/recorder';

interface VoiceButtonProps {
  onTranscription: (text: string) => void;
  disabled: boolean;
  /** UI language for the button's own labels. Defaults to Arabic. */
  locale?: 'ar' | 'en';
  /** Who is speaking — tunes the transcription hint. Defaults to the patient. */
  context?: 'patient' | 'doctor';
  /** Show a text label next to the mic icon in the idle state. */
  label?: string;
}

const STRINGS = {
  ar: {
    tooShort: 'التسجيل قصير جداً، حاول مرة أخرى',
    failed: 'لم نتمكن من تفريغ الصوت، حاول مرة أخرى أو اكتب رسالتك',
    unsupported: 'المتصفح الحالي لا يدعم التسجيل الصوتي',
    micDenied: 'يرجى السماح بالوصول إلى الميكروفون في إعدادات المتصفح',
    processing: 'جارٍ التفريغ...',
    recording: 'جارٍ التسجيل...',
    stop: 'إيقاف',
    cancel: 'إلغاء',
    title: 'تسجيل صوتي',
  },
  en: {
    tooShort: 'Recording too short, try again',
    failed: "Couldn't transcribe the audio. Try again or type instead",
    unsupported: "This browser doesn't support voice recording",
    micDenied: 'Please allow microphone access in your browser settings',
    processing: 'Transcribing...',
    recording: 'Recording...',
    stop: 'Stop',
    cancel: 'Cancel',
    title: 'Voice recording',
  },
} as const;

type VoiceState = 'idle' | 'recording' | 'processing' | 'error';

const MAX_DURATION_MS = 60 * 1000; // 60 seconds
const MIN_DURATION_MS = 1000; // 1 second

export default function VoiceButton({
  onTranscription,
  disabled,
  locale = 'ar',
  context = 'patient',
  label,
}: VoiceButtonProps) {
  const t = STRINGS[locale];
  const [state, setState] = useState<VoiceState>('idle');
  const [duration, setDuration] = useState(0);
  const [errorMessage, setErrorMessage] = useState('');
  const recorderRef = useRef<VoiceRecorder | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const startTimeRef = useRef<number>(0);
  const maxTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isSupported = VoiceRecorder.isSupported();

  const cleanup = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (maxTimerRef.current) {
      clearTimeout(maxTimerRef.current);
      maxTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return cleanup;
  }, [cleanup]);

  const showError = useCallback((msg: string) => {
    setState('error');
    setErrorMessage(msg);
    setTimeout(() => {
      setState('idle');
      setErrorMessage('');
    }, 3000);
  }, []);

  const stopRecording = useCallback(async () => {
    cleanup();

    const recorder = recorderRef.current;
    if (!recorder) return;
    recorderRef.current = null;

    const elapsed = Date.now() - startTimeRef.current;

    if (elapsed < MIN_DURATION_MS) {
      recorder.cancel();
      showError(t.tooShort);
      return;
    }

    try {
      const audioBlob = await recorder.stop();
      setState('processing');

      const formData = new FormData();
      formData.append('audio', audioBlob, 'recording.webm');
      if (context !== 'patient') formData.append('context', context);

      const res = await fetch('/api/voice/transcribe', {
        method: 'POST',
        body: formData,
      });

      const data = (await res.json()) as { text?: string; error?: string };

      if (!res.ok || !data.text) {
        // The API's own messages are Arabic; English UI shows the generic one.
        showError((locale === 'ar' ? data.error : undefined) ?? t.failed);
        return;
      }

      setState('idle');
      onTranscription(data.text);
    } catch {
      showError(t.failed);
    }
  }, [cleanup, showError, onTranscription, t, context, locale]);

  const startRecording = useCallback(async () => {
    if (!isSupported) {
      showError(t.unsupported);
      return;
    }

    try {
      const recorder = new VoiceRecorder();
      recorderRef.current = recorder;
      await recorder.start();

      startTimeRef.current = Date.now();
      setState('recording');
      setDuration(0);

      timerRef.current = setInterval(() => {
        setDuration(Math.floor((Date.now() - startTimeRef.current) / 1000));
      }, 200);

      // Auto-stop at max duration
      maxTimerRef.current = setTimeout(() => {
        stopRecording();
      }, MAX_DURATION_MS);
    } catch (err) {
      cleanup();
      if (err instanceof DOMException && err.name === 'NotAllowedError') {
        showError(t.micDenied);
      } else {
        showError(t.unsupported);
      }
    }
  }, [isSupported, showError, cleanup, stopRecording, t]);

  const cancelRecording = useCallback(() => {
    cleanup();
    recorderRef.current?.cancel();
    recorderRef.current = null;
    setState('idle');
  }, [cleanup]);

  const formatDuration = (seconds: number): string => {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
  };

  if (!isSupported) return null;

  if (state === 'error') {
    return (
      <div className="text-xs text-rose-500 bg-rose-50 px-3 py-1.5 rounded-lg">
        {errorMessage}
      </div>
    );
  }

  if (state === 'processing') {
    return (
      <div className="flex items-center gap-2 text-sm text-gray-500">
        <div className="w-5 h-5 border-2 border-teal-600 border-t-transparent rounded-full animate-spin" />
        <span>{t.processing}</span>
      </div>
    );
  }

  if (state === 'recording') {
    return (
      <div className="flex items-center gap-2">
        <div className="w-3 h-3 bg-rose-500 rounded-full animate-pulse" />
        <span className="text-sm text-rose-600 font-medium ltr-nums">
          {formatDuration(duration)}
        </span>
        <span className="text-xs text-gray-500">{t.recording}</span>
        <button
          type="button"
          onClick={stopRecording}
          className="bg-teal-600 text-white px-3 py-1 rounded-lg text-sm font-semibold hover:bg-teal-700 transition-colors"
        >
          {t.stop}
        </button>
        <button
          type="button"
          onClick={cancelRecording}
          className="text-gray-400 hover:text-rose-500 transition-colors text-sm"
        >
          {t.cancel}
        </button>
      </div>
    );
  }

  // Idle state
  return (
    <button
      type="button"
      onClick={startRecording}
      disabled={disabled}
      className={
        label
          ? 'inline-flex items-center gap-2 text-sm font-semibold text-teal-700 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-xl px-3 py-1.5 transition-colors disabled:opacity-30 disabled:cursor-not-allowed'
          : 'text-teal-600 hover:text-teal-700 transition-colors disabled:opacity-30 disabled:cursor-not-allowed p-1'
      }
      title={t.title}
      aria-label={label ?? t.title}
    >
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={label ? 'w-4 h-4' : 'w-6 h-6'}
      >
        <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
        <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
        <line x1="12" x2="12" y1="19" y2="22" />
      </svg>
      {label && <span>{label}</span>}
    </button>
  );
}
