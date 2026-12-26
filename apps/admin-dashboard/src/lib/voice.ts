import { useEffect, useRef, useState } from 'react';

/** The longest voice message, in seconds; the recording stops there and waits to be sent. */
export const MAX_VOICE = 5 * 60;

/** What browsers record, best first: Opus is what WhatsApp calls a voice note (the server repacks WebM). */
const TYPES = ['audio/ogg;codecs=opus', 'audio/webm;codecs=opus', 'audio/mp4'];

interface Recording {
  recorder: MediaRecorder;
  done: Promise<Blob>;
  stop: () => void;
}

/** Records one voice message at a time; the microphone closes when it ends or the screen leaves. */
export function useVoiceRecorder() {
  const [seconds, setSeconds] = useState<number | null>(null);
  const [recording, setRecording] = useState(false);
  const starting = useRef(false);
  const current = useRef<Recording | null>(null);
  const left = useRef(false);

  /** Ends the recording, if any, and forgets it. */
  const clear = () => {
    current.current?.stop();
    current.current = null;
    setSeconds(null);
  };
  useEffect(() => {
    left.current = false;
    return () => {
      left.current = true;
      current.current?.stop();
      current.current = null;
    };
  }, []);

  /** Starts recording; answers what went wrong, or nothing. */
  const start = async (): Promise<string | undefined> => {
    if (starting.current || current.current) return; // a second press while the browser asks for the microphone
    starting.current = true;
    try {
      return await open();
    } finally {
      starting.current = false;
    }
  };

  const open = async (): Promise<string | undefined> => {
    const mimeType = typeof MediaRecorder === 'undefined' ? undefined : TYPES.find((t) => MediaRecorder.isTypeSupported(t));
    if (!mimeType || !navigator.mediaDevices) return 'المتصفح لا يدعم تسجيل الصوت.';
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (e) {
      return (e as Error).name === 'NotFoundError' ? 'لا يوجد ميكروفون على هذا الجهاز.' : 'اسمح للمتصفح باستخدام الميكروفون ثم حاول مرة أخرى.';
    }
    const recorder = new MediaRecorder(stream, { mimeType });
    const parts: Blob[] = [];
    recorder.ondataavailable = (e) => parts.push(e.data);
    const started = Date.now();
    const timer = window.setInterval(() => {
      const passed = Math.floor((Date.now() - started) / 1000);
      setSeconds(Math.min(passed, MAX_VOICE));
      if (passed >= MAX_VOICE) stop();
    }, 250);
    const stop = () => {
      window.clearInterval(timer);
      setRecording(false);
      if (recorder.state !== 'inactive') recorder.stop();
      stream.getTracks().forEach((t) => t.stop());
    };
    const done = new Promise<Blob>((resolve) => (recorder.onstop = () => resolve(new Blob(parts, { type: mimeType }))));
    if (left.current) return void stop(); // the window closed while the browser was asking
    current.current = { recorder, done, stop };
    recorder.start();
    setRecording(true);
    setSeconds(0);
  };

  /** Ends the recording and answers it; it is kept until clear(), so a failed send can be tried again. */
  const finish = async (): Promise<Blob | undefined> => {
    current.current?.stop();
    return current.current?.done;
  };

  return { seconds, recording, start, finish, clear };
}

const WAV_RATE = 16_000;

/** A recording as WAV: Messenger and Instagram take neither Opus nor WebM. */
export async function toWav(recording: Blob): Promise<Blob> {
  // Decoding in a context of this rate also brings the sound to it.
  const sound = await new OfflineAudioContext(1, 1, WAV_RATE).decodeAudioData(await recording.arrayBuffer());
  return wavOf(sound.getChannelData(0), WAV_RATE);
}

/** One channel of samples (-1 to 1) as a 16-bit WAV file. */
export function wavOf(samples: Float32Array, rate: number): Blob {
  const v = new DataView(new ArrayBuffer(44 + samples.length * 2));
  const text = (at: number, s: string) => [...s].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
  text(0, 'RIFF');
  v.setUint32(4, 36 + samples.length * 2, true);
  text(8, 'WAVEfmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); // plain samples
  v.setUint16(22, 1, true); // one channel
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  text(36, 'data');
  v.setUint32(40, samples.length * 2, true);
  samples.forEach((s, i) => v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, s)) * 0x7fff, true));
  return new Blob([v.buffer], { type: 'audio/wav' });
}

/** Seconds as «1:05». */
export const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
