"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  buildSpeechSessionTranscript,
  collapseRepeatedSpeech,
  isSamsungAndroidBrowser,
  mergeSpeechBoundary,
  type SpeechResultListLike,
} from "@/lib/speech-transcript";

type SpeechRecognitionErrorEventLike = { error: string };
type SpeechRecognitionEventLike = { results: SpeechResultListLike };
type SpeechRecognitionLike = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
};
type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

export function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

function appendToBase(base: string, transcript: string): string {
  const text = transcript.trim();
  if (!text) return base;
  const trimmedBase = base.replace(/\s+$/, "");
  return trimmedBase ? `${trimmedBase}\n${text}` : text;
}

const SPEECH_ERROR_MESSAGES: Record<string, string> = {
  "not-allowed": "دسترسی میکروفون رد شد یا تشخیص گفتار مرورگر مسدود است.",
  "service-not-allowed": "تشخیص گفتار مرورگر توسط مرورگر یا دستگاه مسدود شده است.",
  "audio-capture": "میکروفونی پیدا نشد یا در دسترس نیست.",
  "language-not-supported": "دیکته مرورگر از زبان انتخاب‌شده پشتیبانی نمی‌کند.",
  network: "دیکته مرورگر به اتصال شبکه نیاز دارد (سرویس گفتار مرورگر در دسترس نیست).",
  "bad-grammar": "دیکته مرورگر نتوانست گفتار را پردازش کند.",
};

export function useBrowserDictation(options: {
  lang: string;
  getBaseText: () => string;
  onUpdate: (text: string, info: { transcript: string; interim: boolean }) => void;
  onError: (message: string) => void;
  onStop?: (transcript: string) => void;
}) {
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const optionsRef = useRef(options);
  useEffect(() => {
    optionsRef.current = options;
  });

  const mountedRef = useRef(true);
  const activeRef = useRef(false);
  const fatalRef = useRef(false);
  const cancelRef = useRef(false);
  const stopRequestedRef = useRef(false);
  const baseRef = useRef("");
  const committedRef = useRef("");
  const sessionTextRef = useRef("");
  const currentTranscriptRef = useRef("");
  const recRef = useRef<SpeechRecognitionLike | null>(null);
  const restartTimerRef = useRef<number | null>(null);
  const sessionSeqRef = useRef(0);
  const beginRecognitionRef = useRef<() => void>(() => {});

  const emitTranscript = useCallback((transcript: string, interim: boolean) => {
    if (!mountedRef.current) return;
    const text = transcript.trim();
    optionsRef.current.onUpdate(appendToBase(baseRef.current, text), { transcript: text, interim });
  }, []);

  const finalizeStopped = useCallback(() => {
    if (!stopRequestedRef.current) return;
    stopRequestedRef.current = false;
    const transcript = currentTranscriptRef.current.trim();
    optionsRef.current.onStop?.(transcript);
  }, []);

  const clearRestartTimer = useCallback(() => {
    if (restartTimerRef.current !== null) {
      window.clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
  }, []);

  const beginRecognition = useCallback(() => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      activeRef.current = false;
      setListening(false);
      optionsRef.current.onError("دیکته مرورگر در این مرورگر پشتیبانی نمی‌شود.");
      return;
    }
    let rec: SpeechRecognitionLike;
    try {
      rec = new Ctor();
    } catch {
      activeRef.current = false;
      setListening(false);
      optionsRef.current.onError("دیکته مرورگر در این مرورگر شروع نشد.");
      return;
    }
    const sessionId = ++sessionSeqRef.current;
    let ended = false;
    sessionTextRef.current = "";
    // Samsung Internet's Web Speech implementation repeats words when
    // continuous mode is enabled; use one-shot sessions there and collapse
    // any leftover repeated segments.
    const samsungBrowser = isSamsungAndroidBrowser(typeof navigator !== "undefined" ? navigator.userAgent : "");
    rec.lang = optionsRef.current.lang;
    rec.continuous = !samsungBrowser;
    rec.interimResults = true;
    rec.maxAlternatives = 1;

    const isCurrentSession = () => mountedRef.current && !cancelRef.current && !ended && sessionSeqRef.current === sessionId;

    rec.onresult = (event) => {
      if (!isCurrentSession()) return;
      const built = buildSpeechSessionTranscript(event.results);
      const sessionText = samsungBrowser ? collapseRepeatedSpeech(built.text) : built.text;
      sessionTextRef.current = sessionText;
      const combined = mergeSpeechBoundary(committedRef.current, sessionText);
      const cleanCombined = samsungBrowser ? collapseRepeatedSpeech(combined) : combined;
      currentTranscriptRef.current = cleanCombined;
      emitTranscript(cleanCombined, built.interim);
    };

    rec.onerror = (event) => {
      if (!isCurrentSession()) return;
      const code = event?.error ?? "unknown";
      if (code === "no-speech" || code === "aborted") return;
      fatalRef.current = true;
      activeRef.current = false;
      stopRequestedRef.current = false;
      optionsRef.current.onError(SPEECH_ERROR_MESSAGES[code] ?? `خطای دیکته مرورگر: ${code}`);
    };

    rec.onend = () => {
      if (ended) return;
      ended = true;
      if (!mountedRef.current || sessionSeqRef.current !== sessionId) return;
      if (recRef.current === rec) recRef.current = null;
      if (cancelRef.current) return;
      committedRef.current = mergeSpeechBoundary(committedRef.current, sessionTextRef.current);
      sessionTextRef.current = "";
      currentTranscriptRef.current = committedRef.current;
      if (activeRef.current && !fatalRef.current) {
        emitTranscript(committedRef.current, false);
        clearRestartTimer();
        restartTimerRef.current = window.setTimeout(() => {
          restartTimerRef.current = null;
          if (activeRef.current && !fatalRef.current && mountedRef.current && !cancelRef.current && recRef.current === null) {
            beginRecognitionRef.current();
          }
        }, 250);
        return;
      }
      emitTranscript(committedRef.current, false);
      setListening(false);
      finalizeStopped();
    };

    recRef.current = rec;
    try {
      rec.start();
    } catch {
      recRef.current = null;
      activeRef.current = false;
      fatalRef.current = true;
      setListening(false);
      optionsRef.current.onError("دیکته مرورگر شروع نشد. دسترسی میکروفون را بررسی کنید.");
    }
  }, [clearRestartTimer, emitTranscript, finalizeStopped]);
  useEffect(() => {
    beginRecognitionRef.current = beginRecognition;
  }, [beginRecognition]);

  const start = useCallback(() => {
    if (activeRef.current) return;
    if (!getSpeechRecognitionCtor()) {
      optionsRef.current.onError("دیکته مرورگر در این مرورگر پشتیبانی نمی‌شود.");
      return;
    }
    cancelRef.current = false;
    fatalRef.current = false;
    stopRequestedRef.current = false;
    activeRef.current = true;
    baseRef.current = optionsRef.current.getBaseText();
    committedRef.current = "";
    sessionTextRef.current = "";
    currentTranscriptRef.current = "";
    setListening(true);
    beginRecognitionRef.current();
  }, []);

  const stop = useCallback(() => {
    if (!activeRef.current) return;
    activeRef.current = false;
    stopRequestedRef.current = true;
    clearRestartTimer();
    const rec = recRef.current;
    if (rec) {
      try {
        rec.stop();
      } catch {
        try {
          rec.abort();
        } catch {
          /* ignore */
        }
        recRef.current = null;
        sessionSeqRef.current += 1;
        committedRef.current = mergeSpeechBoundary(committedRef.current, sessionTextRef.current);
        sessionTextRef.current = "";
        currentTranscriptRef.current = committedRef.current;
        emitTranscript(committedRef.current, false);
        setListening(false);
        finalizeStopped();
      }
    } else {
      sessionSeqRef.current += 1;
      committedRef.current = mergeSpeechBoundary(committedRef.current, sessionTextRef.current);
      sessionTextRef.current = "";
      currentTranscriptRef.current = committedRef.current;
      emitTranscript(committedRef.current, false);
      setListening(false);
      finalizeStopped();
    }
  }, [clearRestartTimer, emitTranscript, finalizeStopped]);

  const cancel = useCallback(() => {
    activeRef.current = false;
    fatalRef.current = true;
    cancelRef.current = true;
    stopRequestedRef.current = false;
    clearRestartTimer();
    sessionSeqRef.current += 1;
    const rec = recRef.current;
    recRef.current = null;
    if (rec) {
      try {
        rec.abort();
      } catch {
        /* ignore */
      }
    }
    committedRef.current = "";
    sessionTextRef.current = "";
    currentTranscriptRef.current = "";
    setListening(false);
  }, [clearRestartTimer]);

  const toggle = useCallback(() => {
    if (activeRef.current) stop();
    else start();
  }, [start, stop]);

  useEffect(() => {
    mountedRef.current = true;
    setSupported(Boolean(getSpeechRecognitionCtor()));
    return () => {
      mountedRef.current = false;
      activeRef.current = false;
      clearRestartTimer();
      sessionSeqRef.current += 1;
      const rec = recRef.current;
      recRef.current = null;
      if (rec) {
        try {
          rec.abort();
        } catch {
          /* ignore */
        }
      }
    };
  }, [clearRestartTimer]);

  return { supported, listening, start, stop, toggle, cancel };
}
