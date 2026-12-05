"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Pause, Play, RotateCcw, SkipBack, SkipForward, Volume2, VolumeX } from "lucide-react";
import {
  resolvePracticeSelection,
  type NoteEvent,
  type PracticeArrangement,
  type PracticePiece,
} from "@/lib/practice-data";
import {
  audioTimeAtBeat,
  beatAtAudioTime,
  clampBeat,
  effectiveBpm,
  eventHandEnabled,
  eventSliceAtBeat,
  formatBeat,
  normalizeLoop,
  startPosition,
  type LoopRange,
} from "@/lib/practice-transport";
import {
  BASS_TOP_Y,
  TREBLE_TOP_Y,
  diatonicStep,
  keyboardNoteHands,
  ledgerLineSteps,
  loopOverlayGeometry,
  pitchXPercent,
  scoreXAtBeat,
  staffYForDiatonic,
  staffYForPitch,
  waterfallNoteGeometry,
  waterfallNoteLabel,
} from "@/lib/practice-layout";
import { levelLabel } from "@/lib/i18n";
import { useLocale } from "@/components/site-shell";

const LEFT = "#527b87";
const RIGHT = "#9a4055";
const pitchName = (midi: number) =>
  ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"][midi % 12] + (Math.floor(midi / 12) - 1);
const pc = (midi: number) => midi % 12;
const black = (midi: number) => [1, 3, 6, 8, 10].includes(pc(midi));

type PositionedNote = {
  event: NoteEvent;
  pitch: number;
  step: number;
  x: number;
  noteX: number;
  y: number;
  accidental: boolean;
};

function Staff({
  arrangement,
  position,
  loop,
  locale,
}: {
  arrangement: PracticeArrangement;
  position: number;
  loop: LoopRange;
  locale: "en" | "fa";
}) {
  const totalBeats = arrangement.timeSignature.numerator * arrangement.measures;
  const beatsPerMeasure = arrangement.timeSignature.numerator;
  const notes = arrangement.events.filter((event) => event.pitch !== null);
  const systems = ["right", "left"] as const;
  const displayBeat = clampBeat(position, totalBeats);
  const loopGeo = loopOverlayGeometry(loop, position);

  return (
    <div
      className="practice-score-scroll"
      dir="ltr"
      tabIndex={0}
      role="region"
      aria-label={locale === "en" ? "Scrollable musical score" : "پارتیتور موسیقی با قابلیت اسکرول افقی"}
    >
      <svg
        className="practice-staff"
        viewBox="0 0 960 360"
        role="img"
        aria-label={
          locale === "en"
            ? "Four-measure grand staff; red notes marked R are right hand and blue notes marked L are left hand"
            : "پنج‌خط حامل چهار میزان؛ نت‌های زرشکی با نشان R دست راست و نت‌های آبی با نشان L دست چپ هستند"
        }
      >
        <rect x="0" y="0" width="960" height="360" fill="#fffefa" />
        <text x="22" y="24" className="staff-heading">
          {`NUANCE · ${arrangement.title.en.toUpperCase()}`}
        </text>
        {loopGeo && (
          <g className="staff-loop-range" aria-label={`A ${loop!.a.toFixed(1)} – B ${loop!.b.toFixed(1)}`}>
            <rect
              x={loopGeo.staffLeft}
              y={TREBLE_TOP_Y - 36}
              width={loopGeo.staffWidth}
              height={BASS_TOP_Y + 40 - (TREBLE_TOP_Y - 36) + 28}
              fill="rgba(165, 138, 88, 0.14)"
            />
            <line
              x1={loopGeo.staffLeft}
              x2={loopGeo.staffLeft}
              y1={TREBLE_TOP_Y - 36}
              y2={BASS_TOP_Y + 68}
              className="staff-loop-edge"
            />
            <line
              x1={loopGeo.staffRight}
              x2={loopGeo.staffRight}
              y1={TREBLE_TOP_Y - 36}
              y2={BASS_TOP_Y + 68}
              className="staff-loop-edge"
            />
            <rect x={loopGeo.staffLeft - 9} y={TREBLE_TOP_Y - 40} width="18" height="15" rx="2" className="staff-loop-badge" />
            <text x={loopGeo.staffLeft} y={TREBLE_TOP_Y - 29} textAnchor="middle" className="staff-loop-text">
              A
            </text>
            <rect x={loopGeo.staffRight - 9} y={TREBLE_TOP_Y - 40} width="18" height="15" rx="2" className="staff-loop-badge" />
            <text x={loopGeo.staffRight} y={TREBLE_TOP_Y - 29} textAnchor="middle" className="staff-loop-text">
              B
            </text>
          </g>
        )}

        {/* Grand staff left bracket */}
        <path
          d={`M 18 ${TREBLE_TOP_Y} L 12 ${TREBLE_TOP_Y} L 12 ${BASS_TOP_Y + 40} L 18 ${BASS_TOP_Y + 40}`}
          fill="none"
          stroke="#4a4640"
          strokeWidth="2"
        />

        {[0, 1, 2, 3].map((m) => (
          <text key={`m-${m}`} x={72 + m * 215} y={46} className="measure-number">
            {m + 1}
          </text>
        ))}

        {systems.map((hand, row) => {
          const top = row === 0 ? TREBLE_TOP_Y : BASS_TOP_Y;
          const clef = row === 0 ? "treble" : "bass";
          const color = hand === "right" ? RIGHT : LEFT;
          const handEvents = notes.filter((e) => e.hand === hand);

          // Group simultaneous notes at the same onset so chords share stems and stack fingerings without collisions.
          const chordGroups = new Map<string, NoteEvent[]>();
          for (const ev of handEvents) {
            const key = `${ev.start}:${ev.duration}`;
            const list = chordGroups.get(key) ?? [];
            list.push(ev);
            chordGroups.set(key, list);
          }

          const positionedGroups = Array.from(chordGroups.values()).map((group) => {
            const sorted = [...group].sort((a, b) => (a.pitch ?? 0) - (b.pitch ?? 0));
            const positioned: PositionedNote[] = sorted.map((event, idx) => {
              const pitch = event.pitch!;
              const step = diatonicStep(pitch);
              const x = scoreXAtBeat(event.start);
              const prevStep = idx > 0 ? diatonicStep(sorted[idx - 1].pitch!) : null;
              const secondsOffset = prevStep !== null && Math.abs(step - prevStep) === 1 ? 11 : 0;
              return {
                event,
                pitch,
                step,
                x,
                noteX: x + secondsOffset,
                y: staffYForPitch(pitch, clef),
                accidental: pitchName(pitch).includes("♯"),
              };
            });
            const middleStep = clef === "treble" ? 34 : 22; // B4 / D3
            const avgStep = positioned.reduce((sum, item) => sum + item.step, 0) / positioned.length;
            const stemDown = avgStep > middleStep;
            const minY = Math.min(...positioned.map((item) => item.y));
            const maxY = Math.max(...positioned.map((item) => item.y));
            const stemTipY = stemDown ? maxY + 28 : minY - 28;
            return { positioned, stemDown, minY, maxY, stemTipY, duration: sorted[0].duration };
          });

          return (
            <g key={hand}>
              {Array.from({ length: 5 }, (_, i) => (
                <line key={i} x1="16" x2="948" y1={top + i * 10} y2={top + i * 10} className="staff-line" />
              ))}
              <text x="21" y={row === 0 ? top + 36 : top + 34} className="staff-clef">
                {row === 0 ? "𝄞" : "𝄢"}
              </text>
              <text x="50" y={top + 17} textAnchor="middle" className="time-signature">
                {arrangement.timeSignature.numerator}
              </text>
              <text x="50" y={top + 35} textAnchor="middle" className="time-signature">
                {arrangement.timeSignature.denominator}
              </text>
              <text x="7" y={top + 24} textAnchor="middle" fill={color} className="staff-hand-tag">
                {hand === "right" ? "R" : "L"}
              </text>

              {[0, 1, 2, 3, 4].map((m) => (
                <line
                  key={m}
                  x1={65 + m * 215}
                  x2={65 + m * 215}
                  y1={top}
                  y2={top + 40}
                  className="bar-line"
                />
              ))}

              {positionedGroups.map((group) => {
                const { positioned, stemDown, minY, maxY, stemTipY, duration } = group;
                const baseX = positioned[0].x;
                const anyActive = positioned.some(
                  ({ event }) => position >= event.start && position < event.start + event.duration
                );
                const stemX = stemDown ? baseX - 5.2 : baseX + 5.2;
                const stemYStart = stemDown ? minY : maxY;

                // Stack fingerings strictly outside the staff lines to eliminate line/stem/notehead collisions.
                const fingerItems = positioned.filter((item) => item.event.fingering !== undefined);
                const orderedFingers =
                  hand === "right" ? [...fingerItems] : [...fingerItems].reverse();
                const trebleFingerAnchor = Math.min(top - 12, Math.min(minY, stemTipY) - 10);
                const bassFingerAnchor = Math.max(top + 56, Math.max(maxY, stemTipY) + 16);

                return (
                  <g key={`grp-${hand}-${positioned[0].event.id}`}>
                    {duration < 4 && (
                      <line
                        x1={stemX}
                        y1={stemYStart}
                        x2={stemX}
                        y2={stemTipY}
                        stroke={color}
                        strokeWidth="1.5"
                        className={anyActive ? "score-stem active" : "score-stem"}
                      />
                    )}
                    {positioned.map((item) => {
                      const { event, pitch, noteX, y, accidental } = item;
                      const active = position >= event.start && position < event.start + event.duration;
                      const ledgers = ledgerLineSteps(pitch, clef);
                      return (
                        <g
                          key={event.id}
                          data-event-id={event.id}
                          data-start-beat={event.start}
                          className={active ? "score-note active" : "score-note"}
                        >
                          {ledgers.map((step) => {
                            const ly = staffYForDiatonic(step, clef);
                            return (
                              <line
                                key={`${event.id}-ledger-${step}`}
                                x1={noteX - 10}
                                x2={noteX + 10}
                                y1={ly}
                                y2={ly}
                                className="ledger-line"
                              />
                            );
                          })}
                          {accidental && (
                            <text x={noteX - 15} y={y + 4} fill={color} className="accidental">
                              ♯
                            </text>
                          )}
                          <ellipse
                            cx={noteX}
                            cy={y}
                            rx="6.4"
                            ry="4.4"
                            transform={`rotate(-18 ${noteX} ${y})`}
                            fill={event.duration >= 2 ? "#fffefa" : color}
                            stroke={color}
                            strokeWidth="1.5"
                          />
                          <title>
                            {`${pitchName(pitch)} · ${
                              hand === "right"
                                ? locale === "en"
                                  ? "Right hand"
                                  : "دست راست"
                                : locale === "en"
                                  ? "Left hand"
                                  : "دست چپ"
                            }${
                              event.fingering === undefined
                                ? ""
                                : ` · ${locale === "en" ? "finger" : "انگشت"} ${event.fingering}`
                            }`}
                          </title>
                        </g>
                      );
                    })}
                    {orderedFingers.map((item, idx) => {
                      const fy =
                        hand === "right"
                          ? trebleFingerAnchor - idx * 11
                          : bassFingerAnchor + idx * 11;
                      return (
                        <text
                          key={`${item.event.id}-finger`}
                          x={baseX}
                          y={fy}
                          textAnchor="middle"
                          fill={color}
                          className="fingering-label"
                        >
                          {item.event.fingering}
                        </text>
                      );
                    })}
                  </g>
                );
              })}

              {arrangement.events
                .filter((event) => event.hand === hand && event.pitch === null)
                .map((event) => {
                  const x = scoreXAtBeat(event.start);
                  const active = position >= event.start && position < event.start + event.duration;
                  return (
                    <text
                      key={event.id}
                      x={x}
                      y={top + 25}
                      textAnchor="middle"
                      className={active ? "rest-symbol active" : "rest-symbol"}
                    >
                      𝄽
                      <title>{locale === "en" ? "Quarter rest" : "سکوت سیاه"}</title>
                    </text>
                  );
                })}
            </g>
          );
        })}

        <line
          x1={scoreXAtBeat(displayBeat)}
          x2={scoreXAtBeat(displayBeat)}
          y1={TREBLE_TOP_Y - 12}
          y2={BASS_TOP_Y + 50}
          data-beat={displayBeat}
          data-beats-per-measure={beatsPerMeasure}
          className="score-cursor"
        />
      </svg>
    </div>
  );
}

function Waterfall({
  arrangement,
  position,
  loop,
  locale,
}: {
  arrangement: PracticeArrangement;
  position: number;
  loop: LoopRange;
  locale: "en" | "fa";
}) {
  const notes = arrangement.events.filter((event) => event.pitch !== null);
  const loopGeo = loopOverlayGeometry(loop, position);
  const handName = (hand: "left" | "right") =>
    hand === "right" ? (locale === "en" ? "Right hand" : "دست راست") : locale === "en" ? "Left hand" : "دست چپ";

  return (
    <div
      className="waterfall"
      dir="ltr"
      role="img"
      aria-label={
        locale === "en"
          ? "Time-vertical pitch-horizontal note waterfall synchronized to the keyboard"
          : "آبشار نت با محور زمان عمودی و زیر و بمی افقی، هماهنگ با کلاویه"
      }
    >
      {Array.from({ length: arrangement.measures + 1 }, (_, i) => (
        <div
          key={i}
          className="waterfall-measure-line"
          style={{
            top: `calc(78% - ${(i * arrangement.timeSignature.numerator - position) * 58}px)`,
          }}
        >
          <span>{i < arrangement.measures ? i + 1 : ""}</span>
        </div>
      ))}
      {loopGeo && (
        <div
          className="loop-shade"
          style={{ top: loopGeo.waterfallTop, height: loopGeo.waterfallHeight }}
          aria-label={`A ${loop!.a.toFixed(1)} – B ${loop!.b.toFixed(1)}`}
        >
          <span className="loop-boundary-b">B · {loop!.b.toFixed(1)}</span>
          <span className="loop-boundary-a">A · {loop!.a.toFixed(1)}</span>
        </div>
      )}
      {notes.map((event) => {
        const geometry = waterfallNoteGeometry(event, position)!;
        const label = waterfallNoteLabel(event);
        const fingerSuffix =
          event.fingering !== undefined ? ` · ${locale === "en" ? "finger" : "انگشت"} ${event.fingering}` : "";
        return (
          <span
            key={event.id}
            data-event-id={event.id}
            data-start-beat={event.start}
            data-duration-beats={event.duration}
            className={`waterfall-note ${event.hand} ${
              position >= event.start && position < event.start + event.duration ? "current" : ""
            }`}
            style={{
              left: geometry.left,
              width: geometry.width,
              top: geometry.top,
              height: geometry.height,
            }}
            title={`${pitchName(event.pitch!)} · ${handName(event.hand)}${fingerSuffix}`}
          >
            {label.fingerText !== null && <span className="wf-finger">{label.fingerText}</span>}
            <span className="wf-hand">{label.handTag}</span>
          </span>
        );
      })}
      <div className="waterfall-cursor" />
    </div>
  );
}

function UnavailablePractice({
  pieceSlug,
  piece,
  reason,
  requestedArrangementId,
  arrangements,
  locale,
}: {
  pieceSlug: string;
  piece: PracticePiece | null;
  reason: "piece-not-found" | "no-arrangements" | "invalid-arrangement";
  requestedArrangementId?: string;
  arrangements: readonly PracticeArrangement[];
  locale: "en" | "fa";
}) {
  const en = locale === "en";
  return (
    <main className="page-wrap content-page practice-page" id="main-content" dir={en ? "ltr" : "rtl"}>
      <nav className="breadcrumbs" aria-label={en ? "Breadcrumb" : "مسیر صفحه"}>
        <Link href="/">{en ? "Home" : "خانه"}</Link>
        <span>/</span>
        <Link href="/scores">{en ? "Library" : "کتابخانه"}</Link>
        <span>/</span>
        <span>{en ? "Practice" : "تمرین"}</span>
      </nav>
      <section className="account-panel practice-unavailable" aria-labelledby="unavailable-title">
        <span className="eyebrow">NUANCE / PRACTICE</span>
        <h1 id="unavailable-title" className="display-title">
          {reason === "invalid-arrangement"
            ? en
              ? "Requested arrangement is unavailable"
              : "تنظیم درخواستی در دسترس نیست"
            : en
              ? "Interactive practice is not available for this score"
              : "تمرین تعاملی برای این قطعه در دسترس نیست"}
        </h1>
        <p>
          {reason === "invalid-arrangement"
            ? en
              ? `The requested arrangement (${requestedArrangementId}) does not match a verified arrangement for ${piece?.title.en ?? pieceSlug}.`
              : `تنظیم درخواستی (${requestedArrangementId}) با هیچ تنظیم تاییدشده‌ای برای قطعهٔ ${piece?.title.fa ?? pieceSlug} مطابقت ندارد.`
            : en
              ? "Only scores with verified notation and timing data can open the interactive practice room."
              : "فقط قطعاتی که دادهٔ نت و زمان‌بندی تاییدشده دارند می‌توانند وارد اتاق تمرین تعاملی شوند."}
        </p>
        <div className="practice-unavailable-actions">
          {reason === "invalid-arrangement" && arrangements.length > 0 && (
            <Link href={`/practice/${pieceSlug}`} className="primary-button">
              {en ? `Open verified arrangement: ${arrangements[0].title.en}` : `باز کردن تنظیم تاییدشده: ${arrangements[0].title.fa}`}
            </Link>
          )}
          <Link href={piece ? `/sheet/${piece.slug}` : "/scores"} className="outline-button">
            {piece ? (en ? "Score details" : "بازگشت به جزئیات قطعه") : en ? "Return to library" : "بازگشت به کتابخانه"}
          </Link>
        </div>
      </section>
    </main>
  );
}

export function PracticeRoom({
  pieceSlug = "nuance-sample",
  requestedArrangementId = "",
}: {
  pieceSlug?: string;
  requestedArrangementId?: string;
}) {
  const { locale } = useLocale();
  const [overrideSelection, setOverrideSelection] = useState<{ key: string; id: string } | null>(null);
  const propKey = `${pieceSlug}|${requestedArrangementId}`;
  const effectiveArrangementId =
    overrideSelection && overrideSelection.key === propKey ? overrideSelection.id : requestedArrangementId;

  const resolution = useMemo(
    () => resolvePracticeSelection(pieceSlug, effectiveArrangementId || null),
    [pieceSlug, effectiveArrangementId]
  );

  if (!resolution.ok) {
    return (
      <UnavailablePractice
        pieceSlug={pieceSlug}
        piece={resolution.piece}
        reason={resolution.reason}
        requestedArrangementId={resolution.requestedArrangementId}
        arrangements={resolution.arrangements}
        locale={locale}
      />
    );
  }

  return (
    <PracticeSession
      key={`${resolution.piece.slug}|${resolution.arrangement.id}`}
      piece={resolution.piece}
      arrangement={resolution.arrangement}
      arrangements={resolution.arrangements}
      onSelectArrangement={(id) => setOverrideSelection({ key: propKey, id })}
    />
  );
}

function PracticeSession({
  piece,
  arrangement,
  arrangements,
  onSelectArrangement,
}: {
  piece: PracticePiece;
  arrangement: PracticeArrangement;
  arrangements: readonly PracticeArrangement[];
  onSelectArrangement: (id: string) => void;
}) {
  const { locale } = useLocale();
  const en = locale === "en";
  const totalBeats = arrangement.timeSignature.numerator * arrangement.measures;

  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState(0);
  const [tempoPercent, setTempoPercent] = useState(100);
  const [view, setView] = useState<"score" | "waterfall">("score");
  const [loop, setLoop] = useState<LoopRange>(null);
  const [leftOn, setLeftOn] = useState(true);
  const [rightOn, setRightOn] = useState(true);
  const [notice, setNotice] = useState("");
  const ctxRef = useRef<AudioContext | null>(null);
  const runningRef = useRef(false);
  const startupRef = useRef(false);
  const generationRef = useRef(0);
  const anchorRef = useRef({ beat: 0, time: 0 });
  const bpmRef = useRef<number>(arrangement.bpm);
  const arrangementRef = useRef<PracticeArrangement>(arrangement);
  const loopRef = useRef<LoopRange>(null);
  const positionRef = useRef(0);
  const mutedRef = useRef({ left: true, right: true });
  const timerRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const voicesRef = useRef(
    new Map<string, { source: OscillatorNode; gain: GainNode; start: number; end: number; hand: "left" | "right" }>()
  );
  const scheduledRef = useRef(new Set<string>());
  const startBeatRef = useRef(0);
  const loopCycleRef = useRef(0);

  const killVoices = useCallback(() => {
    const ctx = ctxRef.current;
    const now = ctx?.currentTime ?? 0;
    for (const [key, voice] of voicesRef.current) {
      try {
        voice.source.stop(voice.start > now + 0.01 ? now : now + 0.02);
      } catch {
        /* already ended */
      }
      try {
        voice.gain.gain.cancelScheduledValues(now);
        if (voice.start > now + 0.01) {
          voice.gain.gain.setValueAtTime(0.0001, now);
        } else {
          voice.gain.gain.setValueAtTime(Math.max(0.0001, voice.gain.gain.value), now);
          voice.gain.gain.linearRampToValueAtTime(0.0001, now + 0.02);
        }
      } catch {
        /* already ended */
      }
      voicesRef.current.delete(key);
      scheduledRef.current.delete(key);
    }
  }, []);

  const clearClock = useCallback(() => {
    if (timerRef.current !== null) window.clearInterval(timerRef.current);
    if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current);
    timerRef.current = null;
    rafRef.current = null;
  }, []);

  const halt = useCallback(
    (reset = false) => {
      generationRef.current += 1;
      startupRef.current = false;
      runningRef.current = false;
      clearClock();
      killVoices();
      if (reset) {
        positionRef.current = 0;
        anchorRef.current = { beat: 0, time: ctxRef.current?.currentTime ?? 0 };
        setPosition(0);
      }
      setPlaying(false);
    },
    [clearClock, killVoices]
  );

  const begin = useCallback(
    async (from = positionRef.current) => {
      const currentArrangement = arrangementRef.current;
      if (!currentArrangement || startupRef.current || runningRef.current) return;
      const pieceBeats = currentArrangement.timeSignature.numerator * currentArrangement.measures;
      const AC =
        window.AudioContext || (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) {
        setNotice(en ? "Web Audio is unavailable in this browser." : "پخش صدا در این مرورگر پشتیبانی نمی‌شود.");
        return;
      }
      startupRef.current = true;
      const generation = ++generationRef.current;
      try {
        const ctx = ctxRef.current ?? new AC();
        ctxRef.current = ctx;
        await ctx.resume();
        if (generation !== generationRef.current || arrangementRef.current?.id !== currentArrangement.id) return;
        killVoices();
        const requested = from >= pieceBeats && !loopRef.current ? 0 : from;
        const start = startPosition(requested, pieceBeats, loopRef.current);
        positionRef.current = start;
        anchorRef.current = { beat: start, time: ctx.currentTime + 0.025 };
        startBeatRef.current = start;
        loopCycleRef.current = 0;
        scheduledRef.current.clear();
        runningRef.current = true;
        clearClock();
        setPosition(start);
        setPlaying(true);
        setNotice("");

        const schedule = () => {
          if (!runningRef.current || !ctxRef.current || arrangementRef.current?.id !== currentArrangement.id) return;
          const audio = ctxRef.current;
          const now = audio.currentTime;
          let beat = beatAtAudioTime(anchorRef.current.beat, anchorRef.current.time, now, bpmRef.current);
          const activeLoop = loopRef.current;
          if (activeLoop && beat >= activeLoop.b) {
            anchorRef.current = {
              beat: activeLoop.a,
              time: audioTimeAtBeat(anchorRef.current.beat, anchorRef.current.time, activeLoop.b, bpmRef.current),
            };
            beat = activeLoop.a + (beat - activeLoop.b);
            startBeatRef.current = activeLoop.a;
            loopCycleRef.current += 1;
            scheduledRef.current.clear();
          } else if (!activeLoop && beat >= pieceBeats) {
            positionRef.current = pieceBeats;
            setPosition(pieceBeats);
            halt(false);
            return;
          }
          positionRef.current = beat;
          const horizonBeat = beatAtAudioTime(anchorRef.current.beat, anchorRef.current.time, now + 0.16, bpmRef.current);
          const stopAt = activeLoop?.b ?? pieceBeats;
          for (const event of currentArrangement.events) {
            if (event.pitch === null || !eventHandEnabled(event, mutedRef.current)) continue;
            const eventStart = event.start;
            const eventEnd = event.start + event.duration;
            if (
              eventEnd <= startBeatRef.current + 0.0001 ||
              eventStart >= stopAt ||
              eventEnd <= beat + 0.0001 ||
              eventStart > horizonBeat
            ) {
              continue;
            }
            const slice = eventSliceAtBeat(event, beat, stopAt);
            if (!slice) continue;
            const when = slice.resumedMidEvent
              ? now + 0.025
              : audioTimeAtBeat(anchorRef.current.beat, anchorRef.current.time, slice.startBeat, bpmRef.current);
            const key = `${generationRef.current}:${loopCycleRef.current}:${event.id}`;
            if (scheduledRef.current.has(key)) continue;
            const voice = audio.createOscillator();
            const gain = audio.createGain();
            const duration = (slice.durationBeats * 60) / bpmRef.current;
            const end = when + Math.max(0.04, duration);
            voice.type = currentArrangement.audio.waveform;
            voice.frequency.value =
              currentArrangement.audio.referenceHz *
              Math.pow(2, (event.pitch! - currentArrangement.audio.referenceMidi) / 12);
            gain.gain.setValueAtTime(0.0001, when);
            gain.gain.linearRampToValueAtTime(event.hand === "left" ? 0.038 : 0.048, when + 0.012);
            gain.gain.setValueAtTime(event.hand === "left" ? 0.038 : 0.048, Math.max(when + 0.013, end - 0.035));
            gain.gain.exponentialRampToValueAtTime(0.0001, end);
            voice.connect(gain).connect(audio.destination);
            voice.start(when);
            voice.stop(end);
            voice.onended = () => {
              if (voicesRef.current.get(key)?.source === voice) voicesRef.current.delete(key);
            };
            voicesRef.current.set(key, { source: voice, gain, start: when, end, hand: event.hand });
            scheduledRef.current.add(key);
          }
          for (const [key, voice] of voicesRef.current) {
            if (voice.end < now - 0.1) {
              voicesRef.current.delete(key);
              scheduledRef.current.delete(key);
            }
          }
        };

        schedule();
        timerRef.current = window.setInterval(schedule, 20);
        const update = () => {
          if (!runningRef.current || !ctxRef.current) return;
          const b = beatAtAudioTime(anchorRef.current.beat, anchorRef.current.time, ctxRef.current.currentTime, bpmRef.current);
          const loopNow = loopRef.current;
          const shown =
            loopNow && b >= loopNow.b
              ? loopNow.a + ((b - loopNow.b) % (loopNow.b - loopNow.a))
              : Math.min(b, pieceBeats);
          positionRef.current = shown;
          setPosition(shown);
          rafRef.current = window.requestAnimationFrame(update);
        };
        rafRef.current = window.requestAnimationFrame(update);
      } catch {
        if (generation === generationRef.current) {
          runningRef.current = false;
          clearClock();
          killVoices();
          scheduledRef.current.clear();
          setPlaying(false);
          setNotice(
            en
              ? "Audio could not start. Check browser audio permissions, then try again."
              : "صدا شروع نشد. اجازهٔ پخش مرورگر را بررسی کنید و دوباره بزنید."
          );
        }
      } finally {
        if (generation === generationRef.current) startupRef.current = false;
      }
    },
    [clearClock, en, halt, killVoices]
  );

  const pause = useCallback(() => {
    if (startupRef.current) {
      halt(false);
      const paused = clampBeat(positionRef.current, totalBeats);
      positionRef.current = paused;
      setPosition(paused);
      return;
    }
    const ctx = ctxRef.current;
    if (runningRef.current && ctx) {
      positionRef.current = beatAtAudioTime(anchorRef.current.beat, anchorRef.current.time, ctx.currentTime, bpmRef.current);
    }
    const paused = clampBeat(positionRef.current, totalBeats);
    halt(false);
    positionRef.current = paused;
    setPosition(paused);
  }, [halt, totalBeats]);

  const seek = (beat: number) => {
    const next = clampBeat(beat, totalBeats);
    const resume = runningRef.current || startupRef.current;
    if (resume) pause();
    else {
      if (startupRef.current) halt(false);
      killVoices();
    }
    positionRef.current = next;
    setPosition(next);
    if (resume) void begin(next);
  };

  const changeTempo = (percent: number) => {
    const clampedPercent = Math.min(150, Math.max(50, percent));
    const ctx = ctxRef.current;
    const wasActive = runningRef.current || startupRef.current;
    if (runningRef.current && ctx) {
      positionRef.current = beatAtAudioTime(anchorRef.current.beat, anchorRef.current.time, ctx.currentTime, bpmRef.current);
    }
    if (wasActive) {
      halt(false);
    }
    const beat = positionRef.current;
    setTempoPercent(clampedPercent);
    bpmRef.current = effectiveBpm(arrangement.bpm, clampedPercent);
    if (wasActive) void begin(beat);
  };

  const setMark = (mark: "a" | "b") => {
    const ctx = ctxRef.current;
    const beat =
      runningRef.current && ctx
        ? beatAtAudioTime(anchorRef.current.beat, anchorRef.current.time, ctx.currentTime, bpmRef.current)
        : positionRef.current;
    const existing = loopRef.current ?? { a: 0, b: totalBeats };
    const next = mark === "a" ? normalizeLoop(beat, existing.b, totalBeats) : normalizeLoop(existing.a, beat, totalBeats);
    loopRef.current = next;
    setLoop(next);
    if (!next) {
      setNotice(
        en
          ? "Choose A and B at least one quarter-beat apart."
          : "نقطه‌های A و B باید دست‌کم یک‌چهارم ضرب فاصله داشته باشند."
      );
    } else {
      setNotice("");
    }
    if (runningRef.current || startupRef.current) seek(beat);
  };

  const clearLoop = () => {
    const ctx = ctxRef.current;
    const beat =
      runningRef.current && ctx
        ? beatAtAudioTime(anchorRef.current.beat, anchorRef.current.time, ctx.currentTime, bpmRef.current)
        : positionRef.current;
    loopRef.current = null;
    setLoop(null);
    setNotice("");
    if (runningRef.current || startupRef.current) seek(beat);
  };

  const toggleHand = (hand: "left" | "right") => {
    const next = { ...mutedRef.current, [hand]: !mutedRef.current[hand] };
    mutedRef.current = next;
    if (hand === "left") setLeftOn(next.left);
    else setRightOn(next.right);
    if (!next[hand]) {
      for (const [key, voice] of voicesRef.current) {
        if (voice.hand === hand) {
          const now = ctxRef.current?.currentTime ?? 0;
          try {
            voice.source.stop(voice.start > now + 0.01 ? now : now + 0.02);
          } catch {
            /* already ended */
          }
          try {
            voice.gain.gain.cancelScheduledValues(now);
            voice.gain.gain.setValueAtTime(Math.max(0.0001, voice.gain.gain.value), now);
            voice.gain.gain.linearRampToValueAtTime(0.0001, now + 0.015);
          } catch {
            /* already ended */
          }
          voicesRef.current.delete(key);
          scheduledRef.current.delete(key);
        }
      }
    }
  };

  useEffect(() => {
    const pauseWhenHidden = () => {
      if (!document.hidden || (!runningRef.current && !startupRef.current)) return;
      const ctx = ctxRef.current;
      const paused =
        runningRef.current && ctx
          ? clampBeat(beatAtAudioTime(anchorRef.current.beat, anchorRef.current.time, ctx.currentTime, bpmRef.current), totalBeats)
          : clampBeat(positionRef.current, totalBeats);
      halt(false);
      positionRef.current = paused;
      setPosition(paused);
    };
    document.addEventListener("visibilitychange", pauseWhenHidden);
    return () => document.removeEventListener("visibilitychange", pauseWhenHidden);
  }, [halt, totalBeats]);

  useEffect(
    () => () => {
      generationRef.current += 1;
      startupRef.current = false;
      runningRef.current = false;
      if (timerRef.current !== null) window.clearInterval(timerRef.current);
      if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current);
      for (const v of voicesRef.current.values()) {
        try {
          v.source.stop();
        } catch {
          /* already ended */
        }
      }
      voicesRef.current.clear();
      if (ctxRef.current) void ctxRef.current.close();
    },
    []
  );

  const beatsPerMeasure = arrangement.timeSignature.numerator;
  const label = formatBeat(position, beatsPerMeasure);
  const currentBpm = effectiveBpm(arrangement.bpm, tempoPercent);
  const seconds = (position * 60) / currentBpm;
  const blackKeys = Array.from({ length: 40 }, (_, i) => 45 + i);
  const activePitches = keyboardNoteHands(arrangement.events, position);
  const enButtons = (fa: string, english: string) => (en ? english : fa);

  return (
    <main className="page-wrap content-page practice-page" id="main-content" dir={en ? "ltr" : "rtl"}>
      <nav className="breadcrumbs" aria-label={en ? "Breadcrumb" : "مسیر صفحه"}>
        <Link href="/">{en ? "Home" : "خانه"}</Link>
        <span>/</span>
        <Link href="/scores">{en ? "Library" : "کتابخانه"}</Link>
        <span>/</span>
        <Link href={`/sheet/${piece.slug}`}>{piece.title[locale]}</Link>
        <span>/</span>
        <span>{en ? "Practice" : "تمرین"}</span>
      </nav>
      <header className="practice-heading">
        <div>
          <span className="eyebrow">NUANCE / ORIGINAL EXERCISE</span>
          <h1 className="display-title">{piece.title[locale]}</h1>
          <p>
            {piece.composer[locale]} · {arrangement.title[locale]}
            {arrangement.difficulty ? ` · ${levelLabel(arrangement.difficulty, locale)}` : ""} · {arrangement.measures}{" "}
            {en ? `measures · ${arrangement.timeSignature.numerator}/${arrangement.timeSignature.denominator}` : `میزان · ${arrangement.timeSignature.numerator}/${arrangement.timeSignature.denominator}`}
          </p>
          <p className="practice-source-meta">{arrangement.source[locale]}</p>
        </div>
        <Link href={`/sheet/${piece.slug}`} className="underlined-link">
          <ArrowLeft size={15} />
          {en ? "Score details" : "جزئیات قطعه"}
        </Link>
      </header>
      {arrangements.length > 1 && (
        <div className="practice-arrangement-bar" role="group" aria-label={en ? "Arrangement selection" : "انتخاب تنظیم"}>
          <span>{en ? "Arrangement:" : "تنظیم:"}</span>
          {arrangements.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={item.id === arrangement.id}
              className={item.id === arrangement.id ? "selected" : ""}
              onClick={() => {
                halt(true);
                onSelectArrangement(item.id);
              }}
            >
              {item.title[locale]}
            </button>
          ))}
        </div>
      )}
      <p className="practice-disclosure">
        {en
          ? "An original NUANCE exercise, not a transcription of a published work. Suggested fingerings are part of this authored exercise. No microphone or MIDI performance detection is used."
          : "تمرینی تألیفی از NUANCE است، نه رونویسی از اثری منتشرشده. انگشت‌گذاری‌ها بخشی از همین تمرین تألیفی هستند. از میکروفن یا MIDI برای تشخیص اجرای نوازنده استفاده نمی‌شود."}
      </p>
      <section className="practice-player" aria-label={en ? "Interactive piano practice" : "تمرین تعاملی پیانو"}>
        <div className="practice-view-toggle" role="group" aria-label={en ? "Notation view" : "نمای نت"}>
          <button
            type="button"
            aria-pressed={view === "score"}
            className={view === "score" ? "selected" : ""}
            onClick={() => setView("score")}
          >
            {en ? "Standard score" : "نت استاندارد"}
          </button>
          <button
            type="button"
            aria-pressed={view === "waterfall"}
            className={view === "waterfall" ? "selected" : ""}
            onClick={() => setView("waterfall")}
          >
            {en ? "Waterfall" : "آبشار نت"}
          </button>
        </div>

        {view === "score" && <Staff arrangement={arrangement} position={position} loop={loop} locale={locale} />}

        <div
          className="practice-stage-scroll"
          dir="ltr"
          tabIndex={0}
          role="region"
          aria-label={en ? "Interactive keyboard stage" : "صحنهٔ کلاویهٔ پیانو"}
        >
          <div className="practice-stage-track">
            {view === "waterfall" && (
              <Waterfall arrangement={arrangement} position={position} loop={loop} locale={locale} />
            )}
            <div className="piano-keyboard" dir="ltr" role="img" aria-label={en ? "Virtual piano keyboard showing active notes" : "کلاویهٔ مجازی با نمایش نت فعال"}>
              {blackKeys
                .filter((m) => !black(m))
                .map((midi) => {
                  const hands = activePitches.get(midi);
                  const rActive = hands?.has("right") && rightOn;
                  const lActive = hands?.has("left") && leftOn;
                  return (
                    <span
                      key={midi}
                      className={`white-key ${rActive ? "right" : ""} ${lActive ? "left" : ""}`}
                      title={pitchName(midi)}
                    >
                      {(rActive || lActive) && (
                        <strong className="key-hand-badge" aria-hidden="true">
                          {rActive && lActive ? "R+L" : rActive ? "R" : "L"}
                        </strong>
                      )}
                      <small>{pitchName(midi)}</small>
                    </span>
                  );
                })}
              {blackKeys.filter(black).map((midi) => {
                const hands = activePitches.get(midi);
                const rightActive = hands?.has("right") && rightOn;
                const leftActive = hands?.has("left") && leftOn;
                return (
                  <span
                    key={midi}
                    className={`black-key ${rightActive ? "right" : ""} ${leftActive ? "left" : ""} ${
                      rightActive || leftActive ? "active" : ""
                    }`}
                    style={{ left: `${pitchXPercent(midi)}%` }}
                    title={pitchName(midi)}
                  />
                );
              })}
            </div>
          </div>
        </div>

        <div className="hand-legend">
          <span className="right-legend">
            <i />
            <b>R</b> {en ? "Right hand" : "دست راست"} · 1–5
          </span>
          <span className="left-legend">
            <i />
            <b>L</b> {en ? "Left hand" : "دست چپ"} · 1–5
          </span>
        </div>

        <div className="transport-position">
          <label htmlFor="position-slider">{en ? "Position" : "موقعیت"}</label>
          <div className="transport-track" dir="ltr">
            {loop && (
              <div
                className="transport-loop-bar"
                aria-hidden="true"
                style={{
                  left: `${(loop.a / totalBeats) * 100}%`,
                  width: `${((loop.b - loop.a) / totalBeats) * 100}%`,
                }}
              />
            )}
            <input
              id="position-slider"
              type="range"
              min="0"
              max={totalBeats}
              step="0.05"
              value={position}
              onChange={(e) => seek(Number(e.target.value))}
              aria-valuetext={`${en ? "Measure" : "میزان"} ${label.measure}, ${en ? "beat" : "ضرب"} ${Math.floor(label.beat)}`}
            />
          </div>
          <output>
            {en ? `M${label.measure} · ${Math.floor(label.beat)}` : `م${label.measure} · ض${Math.floor(label.beat)}`} ·{" "}
            {Math.floor(seconds / 60)}:{String(Math.floor(seconds % 60)).padStart(2, "0")}
          </output>
        </div>

        <div className="practice-controls">
          <button
            type="button"
            className="primary-button"
            onClick={() => (playing ? pause() : void begin())}
            aria-label={playing ? enButtons("مکث", "Pause") : enButtons("شروع یا ادامه", "Start or resume")}
          >
            {playing ? <Pause size={16} /> : <Play size={16} />}
            {playing ? enButtons("مکث", "Pause") : position > 0 ? enButtons("ادامه", "Resume") : enButtons("شروع", "Start")}
          </button>
          <button type="button" className="outline-button" onClick={() => seek(0)}>
            <RotateCcw size={15} />
            {enButtons("از ابتدا", "Beginning")}
          </button>
          <button
            type="button"
            className="outline-button"
            onClick={() => seek(Math.max(0, Math.floor(position / beatsPerMeasure) * beatsPerMeasure))}
          >
            <SkipBack size={15} />
            {enButtons("ابتدای میزان", "Measure start")}
          </button>
          <button
            type="button"
            className="outline-button"
            onClick={() => seek(Math.min(totalBeats, (Math.floor(position / beatsPerMeasure) + 1) * beatsPerMeasure))}
          >
            <SkipForward size={15} />
            {enButtons("میزان بعد", "Next measure")}
          </button>
        </div>

        <div className="practice-options">
          <label className="tempo-label" htmlFor="tempo-percent">
            <span>{en ? "Tempo" : "سرعت"}</span>
            <strong>
              {tempoPercent}% · {Math.round(currentBpm)} BPM
            </strong>
          </label>
          <input
            id="tempo-percent"
            type="range"
            min="50"
            max="150"
            step="1"
            value={tempoPercent}
            onChange={(e) => changeTempo(Number(e.target.value))}
          />
          <small>
            {en
              ? `Base ${arrangement.bpm} BPM; pitch remains unchanged.`
              : `سرعت پایه ${arrangement.bpm} ضرب در دقیقه است؛ زیر و بمی تغییر نمی‌کند.`}
          </small>
          <div className="hand-switches">
            <button
              type="button"
              className={rightOn ? "hand-on right-hand" : "hand-off"}
              aria-pressed={rightOn}
              onClick={() => toggleHand("right")}
            >
              {rightOn ? <Volume2 size={15} /> : <VolumeX size={15} />}
              {en ? "Right hand" : "دست راست"}
            </button>
            <button
              type="button"
              className={leftOn ? "hand-on left-hand" : "hand-off"}
              aria-pressed={leftOn}
              onClick={() => toggleHand("left")}
            >
              {leftOn ? <Volume2 size={15} /> : <VolumeX size={15} />}
              {en ? "Left hand" : "دست چپ"}
            </button>
          </div>
          <div className="ab-loop">
            <strong>{en ? "Repeat section" : "تکرار بازه"}</strong>
            <button type="button" aria-pressed={!!loop} onClick={() => setMark("a")}>
              A {loop ? `${loop.a.toFixed(1)}` : "·"}
            </button>
            <button type="button" aria-pressed={!!loop} onClick={() => setMark("b")}>
              B {loop ? `${loop.b.toFixed(1)}` : "·"}
            </button>
            <button type="button" disabled={!loop} onClick={clearLoop}>
              {en ? "Clear" : "پاک‌کردن"}
            </button>
            {loop && (
              <span className="loop-summary">
                {en
                  ? `Looping beats ${loop.a.toFixed(1)}–${loop.b.toFixed(1)}`
                  : `تکرار ضرب ${loop.a.toFixed(1)} تا ${loop.b.toFixed(1)}`}
              </span>
            )}
          </div>
        </div>
        {notice && (
          <p className="notice" role="status">
            {notice}
          </p>
        )}
      </section>
    </main>
  );
}
