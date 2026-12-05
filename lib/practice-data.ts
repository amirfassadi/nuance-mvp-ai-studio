export type Hand = "right" | "left";
export type NoteEvent = { id: string; pitch: number | null; start: number; duration: number; hand: Hand; fingering?: number };
export type PracticePiece = {
  slug: string;
  title: { en: string; fa: string };
  composer: { en: string; fa: string };
};
export type PracticeArrangement = {
  id: string;
  pieceSlug: string;
  title: { en: string; fa: string };
  difficulty?: string;
  source: { en: string; fa: string };
  bpm: number;
  timeSignature: { numerator: number; denominator: number };
  measures: number;
  audio: { source: "web-audio-synthesis"; waveform: OscillatorType; referenceMidi: number; referenceHz: number };
  events: readonly NoteEvent[];
};

/** Authored identity for the original exercise; it is not tied to a published composition. */
export const practicePiece: PracticePiece = {
  slug: "nuance-sample",
  title: { en: "NUANCE Sample Study No. 1", fa: "تمرین نمونهٔ NUANCE شمارهٔ ۱" },
  composer: { en: "Original NUANCE exercise", fa: "تمرین تألیفی NUANCE" },
};

/** One authored two-hand piano setting. Musical/audio resources are setting-specific. */
export const practiceArrangement: PracticeArrangement = {
  id: "piano-two-hands-c-major-v1",
  pieceSlug: practicePiece.slug,
  title: { en: "Two-Hand Piano · C Major", fa: "تنظیم پیانوی دو دست · دو ماژور" },
  difficulty: "آسان",
  source: {
    en: "Original NUANCE authored study · Web Audio triangle synthesis",
    fa: "تمرین تألیفی NUANCE · سنتز صوتی وب (شکل موج مثلثی)",
  },
  bpm: 84,
  timeSignature: { numerator: 4, denominator: 4 },
  measures: 4,
  audio: { source: "web-audio-synthesis", waveform: "triangle", referenceMidi: 69, referenceHz: 440 },
  events: [
    { id: "r1", pitch: 60, start: 0, duration: 1, hand: "right", fingering: 1 },
    { id: "r1b", pitch: 67, start: 0, duration: 1, hand: "right", fingering: 5 },
    { id: "r2", pitch: 64, start: 1, duration: 1, hand: "right", fingering: 2 },
    { id: "r3", pitch: 67, start: 2, duration: 1, hand: "right", fingering: 3 },
    { id: "r4", pitch: null, start: 3, duration: 1, hand: "right" },
    { id: "r5", pitch: 71, start: 4, duration: 1, hand: "right", fingering: 4 },
    { id: "r6", pitch: 67, start: 5, duration: 1, hand: "right", fingering: 3 },
    { id: "r7", pitch: 69, start: 6, duration: 1, hand: "right", fingering: 2 },
    { id: "r8", pitch: 67, start: 7, duration: 1, hand: "right", fingering: 3 },
    { id: "r9", pitch: 65, start: 8, duration: 1, hand: "right", fingering: 3 },
    { id: "r10", pitch: 69, start: 9, duration: 1, hand: "right", fingering: 4 },
    { id: "r11", pitch: 72, start: 10, duration: 1, hand: "right", fingering: 5 },
    { id: "r12", pitch: 74, start: 11, duration: 1, hand: "right", fingering: 4 },
    { id: "r13", pitch: 72, start: 12, duration: 1, hand: "right", fingering: 5 },
    { id: "r14", pitch: 67, start: 13, duration: 1, hand: "right", fingering: 3 },
    { id: "r15", pitch: 64, start: 14, duration: 1, hand: "right", fingering: 2 },
    { id: "r16", pitch: 60, start: 15, duration: 1, hand: "right", fingering: 1 },
    { id: "l1", pitch: 48, start: 0, duration: 2, hand: "left", fingering: 5 },
    { id: "l2", pitch: 55, start: 2, duration: 2, hand: "left", fingering: 1 },
    { id: "l3", pitch: 50, start: 4, duration: 2, hand: "left", fingering: 5 },
    { id: "l4", pitch: 57, start: 6, duration: 2, hand: "left", fingering: 1 },
    { id: "l5", pitch: 45, start: 8, duration: 2, hand: "left", fingering: 5 },
    { id: "l6", pitch: 52, start: 10, duration: 2, hand: "left", fingering: 1 },
    { id: "l7", pitch: 48, start: 12, duration: 2, hand: "left", fingering: 5 },
    { id: "l8", pitch: 55, start: 14, duration: 2, hand: "left", fingering: 1 },
  ],
};

export const practicePieces: Readonly<Record<string, PracticePiece>> = {
  [practicePiece.slug]: practicePiece,
};

export const practiceArrangementsByPiece: Readonly<Record<string, readonly PracticeArrangement[]>> = {
  [practicePiece.slug]: [practiceArrangement],
};

export function arrangementsForPiece(pieceSlug: string): readonly PracticeArrangement[] {
  return (practiceArrangementsByPiece[pieceSlug] ?? []).filter((arr) => validateArrangement(arr).length === 0);
}

/** Joined view used by the single-setting practice page. */
export const practiceStudy = {
  ...practicePiece,
  ...practiceArrangement,
  beatsPerMeasure: practiceArrangement.timeSignature.numerator,
};
export const totalBeats = practiceArrangement.timeSignature.numerator * practiceArrangement.measures;

export function validateEvents(events: readonly NoteEvent[], endBeat: number): string[] {
  const errors: string[] = [];
  const ids = new Set<string>();
  if (!Number.isFinite(endBeat) || endBeat <= 0) errors.push("invalid-end-beat");
  for (const e of events) {
    if (!e.id || ids.has(e.id)) errors.push(`duplicate-or-empty-id:${e.id}`);
    ids.add(e.id);
    if (e.pitch !== null && (!Number.isInteger(e.pitch) || e.pitch < 21 || e.pitch > 108)) errors.push(`invalid-pitch:${e.id}`);
    if (!Number.isFinite(e.start) || e.start < 0 || !Number.isFinite(e.duration) || e.duration <= 0 || !Number.isFinite(endBeat) || e.start + e.duration > endBeat) errors.push(`invalid-time:${e.id}`);
    if (e.hand !== "left" && e.hand !== "right") errors.push(`invalid-hand:${e.id}`);
    if (e.fingering !== undefined && (!Number.isInteger(e.fingering) || e.fingering < 1 || e.fingering > 5)) errors.push(`invalid-fingering:${e.id}`);
  }
  return errors;
}

export function validateArrangement(arrangement: PracticeArrangement): string[] {
  const errors: string[] = [];
  if (!arrangement.id.trim()) errors.push("missing-arrangement-id");
  if (!arrangement.pieceSlug.trim()) errors.push("missing-piece-slug");
  if (!arrangement.title.en.trim() || !arrangement.title.fa.trim()) errors.push("missing-arrangement-title");
  if (!arrangement.source.en.trim() || !arrangement.source.fa.trim()) errors.push("missing-arrangement-source");
  if (!Number.isFinite(arrangement.bpm) || arrangement.bpm <= 0) errors.push("invalid-bpm");
  if (!Number.isInteger(arrangement.measures) || arrangement.measures <= 0) errors.push("invalid-measures");
  if (!Number.isInteger(arrangement.timeSignature.numerator) || arrangement.timeSignature.numerator <= 0 || !Number.isInteger(arrangement.timeSignature.denominator) || arrangement.timeSignature.denominator <= 0) {
    errors.push("invalid-time-signature");
  }
  const endBeat = arrangement.timeSignature.numerator * arrangement.measures;
  return [...errors, ...validateEvents(arrangement.events, endBeat)];
}

export type PracticeResolution =
  | {
      ok: true;
      piece: PracticePiece;
      arrangement: PracticeArrangement;
      arrangements: readonly PracticeArrangement[];
    }
  | {
      ok: false;
      reason: "piece-not-found" | "no-arrangements" | "invalid-arrangement";
      piece: PracticePiece | null;
      arrangements: readonly PracticeArrangement[];
      requestedArrangementId?: string;
    };

export function resolvePracticeSelection(pieceSlug: string, arrangementId?: string | null): PracticeResolution {
  const piece = practicePieces[pieceSlug] ?? null;
  if (!piece) {
    return { ok: false, reason: "piece-not-found", piece: null, arrangements: [] };
  }
  const arrangements = arrangementsForPiece(pieceSlug);
  if (arrangements.length === 0) {
    return { ok: false, reason: "no-arrangements", piece, arrangements: [] };
  }
  const requested = typeof arrangementId === "string" ? arrangementId.trim() : "";
  if (requested) {
    const matched = arrangements.find((item) => item.id === requested);
    if (!matched) {
      return {
        ok: false,
        reason: "invalid-arrangement",
        piece,
        arrangements,
        requestedArrangementId: requested,
      };
    }
    return { ok: true, piece, arrangement: matched, arrangements };
  }
  return { ok: true, piece, arrangement: arrangements[0], arrangements };
}

export const validationErrors = validateArrangement(practiceArrangement);
if (validationErrors.length) throw new Error(`Invalid practice arrangement: ${validationErrors.join(", ")}`);
