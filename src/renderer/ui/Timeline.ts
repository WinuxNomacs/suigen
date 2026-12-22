import { SimulationEngine } from '../physics/SimulationEngine';
import { formatDuration } from '../physics/time';
import { DEFAULT_PLAYBACK_SPEED } from '../../shared/constants';
import { SPEED_POSITION_MAX, SPEED_STOPS, formatSpeed, formatStop, positionToSpeed, speedToPosition } from './speed';

const PLAY = '▶';
const PAUSE = '⏸';

export class Timeline {
  private engine: SimulationEngine;
  private btnPlay: HTMLButtonElement;
  private timeDisplay: HTMLSpanElement;
  private speedInput: HTMLInputElement;
  private speedValue: HTMLButtonElement;
  private scrubber: HTMLInputElement;
  private markerLayer: HTMLElement | null;
  private lastMarkerKey = '';
  private scrubbing = false;
  private resumeAfterScrub = false;

  constructor(engine: SimulationEngine) {
    this.engine = engine;
    this.btnPlay = document.getElementById('btn-play') as HTMLButtonElement;
    this.timeDisplay = document.getElementById('time-display') as HTMLSpanElement;
    this.speedInput = document.getElementById('speed') as HTMLInputElement;
    this.scrubber = document.getElementById('scrubber') as HTMLInputElement;
    this.markerLayer = document.getElementById('scrubber-markers');

    this.btnPlay.addEventListener('click', () => engine.togglePlay());
    document.getElementById('btn-reset')!.addEventListener('click', () => engine.reset());
    document.getElementById('btn-step-back')!.addEventListener('click', () => engine.stepBack());
    document.getElementById('btn-step-fwd')!.addEventListener('click', () => engine.stepForward());

    this.speedValue = document.getElementById('speed-value') as HTMLButtonElement;
    const stops = SPEED_STOPS.map(speed => {
      const b = document.createElement('button');
      b.textContent = formatStop(speed);
      b.title = `Set speed to ${formatSpeed(speed)}`;
      b.style.left = `${(speedToPosition(speed) / SPEED_POSITION_MAX) * 100}%`;
      b.addEventListener('click', () => applySpeed(speed));
      return b;
    });
    document.getElementById('speed-stops')!.replaceChildren(...stops);
    const applySpeed = (speed: number) => {
      engine.setSpeed(speed);
      this.speedInput.value = String(speedToPosition(speed));
      this.speedValue.textContent = formatSpeed(speed);
      stops.forEach((b, i) => b.classList.toggle('active', SPEED_STOPS[i] === speed));
    };
    this.speedInput.addEventListener('input', () => applySpeed(positionToSpeed(Number(this.speedInput.value))));
    this.speedValue.addEventListener('click', () => applySpeed(DEFAULT_PLAYBACK_SPEED));

    const btnLoop = document.getElementById('btn-loop') as HTMLButtonElement;
    const applyLoop = (loop: boolean) => {
      engine.setLoop(loop);
      btnLoop.classList.toggle('on', loop);
      btnLoop.setAttribute('aria-pressed', String(loop));
      btnLoop.title = loop ? 'Loop playback: on' : 'Loop playback: off';
    };
    btnLoop.addEventListener('click', () => applyLoop(!engine.state.loop));
    applyLoop(engine.state.loop);
    applySpeed(engine.state.speed);

    // Dragging the scrubber pauses playback and resumes it on release.
    this.scrubber.addEventListener('pointerdown', () => {
      this.scrubbing = true;
      this.resumeAfterScrub = engine.state.playing;
      engine.pause();
    });
    this.scrubber.addEventListener('input', () => engine.seek(parseFloat(this.scrubber.value)));
    const endScrub = () => {
      if (!this.scrubbing) return;
      this.scrubbing = false;
      if (this.resumeAfterScrub) engine.play();
    };
    this.scrubber.addEventListener('pointerup', endScrub);
    this.scrubber.addEventListener('pointercancel', endScrub);
  }

  update(): void {
    const { playing, time } = this.engine.state;
    const icon = playing ? PAUSE : PLAY;
    if (this.btnPlay.textContent !== icon) {
      this.btnPlay.textContent = icon;
      this.btnPlay.setAttribute('aria-label', playing ? 'Pause' : 'Play');
    }

    // The end grows while playing past it, or when sandbox edits add later events.
    const max = Math.max(this.engine.getDuration(), time);
    this.scrubber.max = String(max);
    if (!this.scrubbing) this.scrubber.value = String(time);
    this.updateMarkers(max);

    const rt = this.engine.getRealTime();
    let text = `t ${rt.approximate ? '≈' : '='} ${formatDuration(rt.fs)}`;
    if (rt.activeLabel) text += ` (fast-forward: ${rt.activeLabel})`;
    this.timeDisplay.textContent = text;
    this.timeDisplay.title = `${text}\n${rt.approximate
      ? 'Real elapsed time. Approximate: includes a span that is fast-forwarded.'
      : 'Real elapsed time.'}`;
  }

  private updateMarkers(max: number): void {
    if (!this.markerLayer || max <= 0) return;
    const { events, compressions } = this.engine.getTimelineMarkers();
    const key = `${max.toFixed(3)}|${events.map(e => `${e.action}:${e.time.toFixed(2)}`).join(',')}|${compressions.map(c => `${c.start.toFixed(2)}-${c.end.toFixed(2)}`).join(',')}`;
    if (key === this.lastMarkerKey) return;
    this.lastMarkerKey = key;

    const nodes: HTMLElement[] = [];
    for (const c of compressions) {
      const startPct = Math.max(0, Math.min(100, (c.start / max) * 100));
      const endPct = Math.max(startPct, Math.min(100, (c.end / max) * 100));
      const span = document.createElement('div');
      span.className = 'scrubber-compression';
      span.style.left = `${startPct}%`;
      span.style.width = `${Math.max(endPct - startPct, 0.5)}%`;
      span.title = `Fast-forward: ${c.label}`;
      nodes.push(span);
    }
    for (const e of events) {
      const pct = Math.max(0, Math.min(100, (e.time / max) * 100));
      const tick = document.createElement('button');
      tick.type = 'button';
      tick.className = `scrubber-marker marker-${e.action}`;
      tick.style.left = `${pct}%`;
      tick.title = `${e.label} (click to jump)`;
      tick.setAttribute('aria-label', e.label);
      tick.addEventListener('click', () => this.engine.seek(e.time));
      nodes.push(tick);
    }
    this.markerLayer.replaceChildren(...nodes);
  }
}
