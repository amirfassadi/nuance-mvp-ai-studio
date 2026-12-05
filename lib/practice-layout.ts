import type { NoteEvent } from "./practice-data";

export const SCORE_LEFT = 84;
export const SCORE_BEAT_WIDTH = 53.75;
export const SCORE_MEASURE_WIDTH = 215;
export const WATERFALL_MIN_MIDI = 45;
export const WATERFALL_MAX_MIDI = 84;
export const WATERFALL_PLAYHEAD_Y = 78;
export const WATERFALL_PIXELS_PER_BEAT = 58;

/** Horizontal coordinate of a beat in the four-measure grand staff. */
export function scoreXAtBeat(beat: number): number {
  const safe = Math.max(0, beat);
  const measure = Math.floor(safe / 4);
  return SCORE_LEFT + measure * SCORE_MEASURE_WIDTH + (safe - measure * 4) * SCORE_BEAT_WIDTH;
}

function whiteKeyIndex(midi: number): number {
  const whites = [0, 2, 4, 5, 7, 9, 11];
  const octave = Math.floor(midi / 12);
  const semitone = ((midi % 12) + 12) % 12;
  const within = whites.filter((n) => n < semitone).length;
  return (octave * 7 + within);
}

/** Percent across the keyboard's white-key bed; accidentals sit between white keys. */
export function pitchXPercent(midi: number, minMidi = WATERFALL_MIN_MIDI, maxMidi = WATERFALL_MAX_MIDI): number {
  const min = whiteKeyIndex(minMidi);
  const whiteKeyCount = whiteKeyIndex(maxMidi) - min + 1;
  const semitone = ((midi % 12) + 12) % 12;
  const whiteSlot = whiteKeyIndex(midi) - min;
  const slot = [1, 3, 6, 8, 10].includes(semitone) ? whiteSlot : whiteSlot + 0.5;
  return Math.min(100, Math.max(0, (slot / Math.max(1, whiteKeyCount)) * 100));
}

/** A time-vertical waterfall coordinate: active notes cross one shared playhead. */
export function waterfallNoteGeometry(event: Pick<NoteEvent, "pitch" | "start" | "duration">, position: number) {
  if (event.pitch === null) return null;
  const left = pitchXPercent(event.pitch);
  const center = left;
  const isBlack = [1, 3, 6, 8, 10].includes(event.pitch % 12);
  return {
    left: `${center}%`,
    width: `${isBlack ? 2.2 : 3.7}%`,
    top: `calc(${WATERFALL_PLAYHEAD_Y}% - ${(event.start + event.duration - position) * WATERFALL_PIXELS_PER_BEAT}px)`,
    height: `${event.duration * WATERFALL_PIXELS_PER_BEAT}px`,
  };
}

export function keyboardNoteHands(events: readonly NoteEvent[], position: number): Map<number, Set<NoteEvent["hand"]>> {
  const active = new Map<number, Set<NoteEvent["hand"]>>();
  for (const event of events) {
    if (event.pitch === null || position < event.start || position >= event.start + event.duration) continue;
    const hands = active.get(event.pitch) ?? new Set<NoteEvent["hand"]>();
    hands.add(event.hand);
    active.set(event.pitch, hands);
  }
  return active;
}

const SEMITONE_TO_LETTER = [0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5, 6] as const;

/** Diatonic step index where C4 (MIDI 60) = 28, E4 = 30, F5 = 38, G2 = 18, A3 = 26. */
export function diatonicStep(midi: number): number {
  const octave = Math.floor(midi / 12) - 1;
  const semitone = ((midi % 12) + 12) % 12;
  return octave * 7 + SEMITONE_TO_LETTER[semitone];
}

export const TREBLE_TOP_Y = 94;
export const BASS_TOP_Y = 246;
export const STAFF_HALF_SPACE = 5;

/** Vertical SVG coordinate for a diatonic step; E4 (30) is bottom treble line, G2 (18) is bottom bass line. */
export function staffYForDiatonic(step: number, clef: "treble" | "bass"): number {
  const bottomStep = clef === "treble" ? 30 : 18;
  const bottomY = (clef === "treble" ? TREBLE_TOP_Y : BASS_TOP_Y) + 40;
  return bottomY - (step - bottomStep) * STAFF_HALF_SPACE;
}

export function staffYForPitch(midi: number, clef: "treble" | "bass"): number {
  return staffYForDiatonic(diatonicStep(midi), clef);
}

/** Diatonic steps requiring ledger lines above or below the staff (lines only, never spaces). */
export function ledgerLineSteps(midi: number, clef: "treble" | "bass"): number[] {
  const step = diatonicStep(midi);
  const bottomLine = clef === "treble" ? 30 : 18;
  const topLine = clef === "treble" ? 38 : 26;
  const steps: number[] = [];
  if (step <= bottomLine - 2) {
    for (let s = bottomLine - 2; s >= step; s -= 2) steps.push(s);
  } else if (step >= topLine + 2) {
    for (let s = topLine + 2; s <= step; s += 2) steps.push(s);
  }
  return steps;
}

export function waterfallNoteLabel(event: Pick<NoteEvent, "hand" | "fingering">): {
  handTag: "R" | "L";
  fingerText: string | null;
  compact: string;
} {
  const handTag = event.hand === "right" ? "R" : "L";
  const fingerText = event.fingering !== undefined ? String(event.fingering) : null;
  return {
    handTag,
    fingerText,
    compact: fingerText ? `${handTag}${fingerText}` : handTag,
  };
}

export function loopOverlayGeometry(
  loop: { a: number; b: number } | null,
  position: number
): {
  staffLeft: number;
  staffRight: number;
  staffWidth: number;
  waterfallTop: string;
  waterfallHeight: string;
} | null {
  if (!loop) return null;
  const staffLeft = scoreXAtBeat(loop.a);
  const staffRight = scoreXAtBeat(loop.b);
  return {
    staffLeft,
    staffRight,
    staffWidth: Math.max(2, staffRight - staffLeft),
    waterfallTop: `calc(${WATERFALL_PLAYHEAD_Y}% - ${(loop.b - position) * WATERFALL_PIXELS_PER_BEAT}px)`,
    waterfallHeight: `${(loop.b - loop.a) * WATERFALL_PIXELS_PER_BEAT}px`,
  };
}
