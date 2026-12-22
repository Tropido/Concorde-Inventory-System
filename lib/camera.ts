/**
 * Pure logic behind the phone scanner (components/scanner.tsx): the camera state machine, error
 * mapping, the aiming-square crop, scan de-duplication and the gun keystroke buffer.
 * No DOM access here, so all of it runs under `node --test`.
 */

import type { Stroke } from "./scan.ts";

export type CameraState =
  | "idle" // not started yet
  | "insecure" // page opened over plain http: browsers hide the camera API
  | "unsupported" // no getUserMedia at all
  | "asking" // getUserMedia pending: the permission prompt may be showing
  | "needsTap" // stream ready but play() was refused (iOS sometimes wants a tap)
  | "on"
  | "paused" // page hidden, screen locked or track ended: stream stopped, restarts on return
  | "denied"
  | "notFound"
  | "busy" // another app or tab holds the camera
  | "failed";

export type CameraEvent =
  | { type: "start"; secure: boolean; api: boolean }
  | { type: "playing" }
  | { type: "playBlocked" }
  | { type: "error"; name?: string }
  | { type: "hidden" }
  | { type: "ended" };

/** States in which a stream is open (or about to be). */
export const isLive = (s: CameraState) => s === "asking" || s === "needsTap" || s === "on";

/** getUserMedia / play() rejections, by DOMException name (old Chrome and Firefox names included). */
export function cameraError(name?: string): CameraState {
  switch (name) {
    case "NotAllowedError":
    case "PermissionDeniedError":
    case "SecurityError":
      return "denied";
    case "NotFoundError":
    case "DevicesNotFoundError":
    case "OverconstrainedError":
    case "ConstraintNotSatisfiedError":
      return "notFound";
    case "NotReadableError":
    case "TrackStartError":
    case "AbortError":
      return "busy";
    default:
      return "failed";
  }
}

export function cameraReducer(state: CameraState, event: CameraEvent): CameraState {
  switch (event.type) {
    case "start":
      if (!event.secure) return "insecure";
      if (!event.api) return "unsupported";
      return "asking";
    case "playing":
      return state === "asking" || state === "needsTap" || state === "on" ? "on" : state;
    case "playBlocked":
      return state === "asking" ? "needsTap" : state;
    case "error":
      // A late error from a stream that was already stopped (page hidden) must not hide the pause.
      return isLive(state) ? cameraError(event.name) : state;
    case "hidden":
    case "ended":
      return isLive(state) ? "paused" : state;
  }
}

/** Camera constraints: rear lens preferred, never `exact` (some iPhones reject exact constraints). */
export function videoConstraints(deviceId?: string): MediaTrackConstraints {
  return deviceId
    ? { deviceId: { ideal: deviceId }, width: { ideal: 1280 }, height: { ideal: 720 } }
    : { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } };
}

/**
 * The square of the video frame to decode. The viewfinder shows the video `object-cover` in a
 * square, so the visible part is the centred square of side min(w, h); the aiming corners sit
 * 18% in from its edges. `inset` crops a little wider than the corners so a label that sticks out
 * still reads. `out` is the decode canvas side: at most `max` px, never upscaled.
 */
export function aimCrop(videoWidth: number, videoHeight: number, inset = 0.12, max = 640) {
  const side = Math.min(videoWidth, videoHeight);
  const size = Math.round(side * (1 - 2 * inset));
  return {
    sx: Math.round((videoWidth - size) / 2),
    sy: Math.round((videoHeight - size) / 2),
    size,
    out: Math.min(size, max),
  };
}

/** The camera reads the same label several times a second: one scan per code every `ms`. */
export function isRepeat(last: { code: string; at: number }, code: string, now: number, ms = 3000) {
  return last.code === code && now - last.at < ms;
}

/**
 * Bluetooth or USB gun in keyboard mode: keystrokes less than `gap` ms apart, ending with Enter.
 * People type slower than that. Returns a feeder: give it each key and its time; it returns the
 * scanned text when Enter closes a burst of at least `min` characters, otherwise null.
 */
export function gunBuffer(gap = 80, min = 6) {
  let buffer = "";
  let last = -Infinity;
  return (key: string, time: number): string | null => {
    if (time - last > gap) buffer = "";
    last = time;
    if (key === "Enter") {
      const done = buffer.length >= min ? buffer : null;
      buffer = "";
      return done;
    }
    if (key.length === 1) buffer += key;
    return null;
  };
}

export type GunEnd = "Enter" | "Tab" | "pause";

/**
 * keydown handler for a gun. A burst ends with Enter or Tab, or with a pause of 3 × `gap` when the
 * gun is set to send no suffix. The ending key is swallowed so it cannot click the focused button.
 */
export function gunKeys(gap: number, min: number, onScan: (text: string, end: GunEnd, keys: Stroke[]) => void) {
  const feed = gunBuffer(gap, min);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let keys: Stroke[] = []; // the burst's key positions, kept in step with feed's buffer
  let last = -Infinity;
  const done = (text: string | null, end: GunEnd) => {
    const k = keys;
    keys = [];
    if (text) onScan(text, end, k);
    return !!text;
  };
  return (ev: Pick<KeyboardEvent, "key" | "timeStamp" | "preventDefault"> & Partial<Pick<KeyboardEvent, "code" | "shiftKey">>) => {
    clearTimeout(timer);
    if (ev.timeStamp - last > gap) keys = [];
    last = ev.timeStamp;
    if (ev.key === "Enter" || ev.key === "Tab") {
      if (done(feed("Enter", ev.timeStamp), ev.key)) ev.preventDefault();
      return;
    }
    feed(ev.key, ev.timeStamp);
    if (ev.key.length !== 1) return;
    keys.push({ code: ev.code ?? "", shift: ev.shiftKey ?? false });
    const at = ev.timeStamp;
    timer = setTimeout(() => done(feed("Enter", at), "pause"), gap * 3); // as if Enter came right after the last key
  };
}

/** iPhone or iPad (iPadOS reports itself as a Mac, but with touch points). */
export function isIOS(userAgent: string, platform = "", maxTouchPoints = 0) {
  return /iPhone|iPad|iPod/.test(userAgent) || (platform === "MacIntel" && maxTouchPoints > 1);
}
