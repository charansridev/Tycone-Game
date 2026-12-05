class SoundEngine {
  private ctx: AudioContext | null = null;
  private enabled = true;

  setEnabled(value: boolean): void {
    this.enabled = value;
  }

  private getContext(): AudioContext | null {
    if (!this.enabled || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const win = window as unknown as {
        AudioContext?: typeof AudioContext;
        webkitAudioContext?: typeof AudioContext;
      };
      const AudioCtor = win.AudioContext ?? win.webkitAudioContext;
      if (!AudioCtor) return null;
      this.ctx = new AudioCtor();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private tone(
    freq: number,
    duration: number,
    type: OscillatorType = 'sine',
    gainVal = 0.08,
    delay = 0,
  ): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const start = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    gain.gain.setValueAtTime(gainVal, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + duration + 0.01);
  }

  playDiceRoll(): void {
    this.tone(260, 0.06, 'triangle', 0.07, 0);
    this.tone(340, 0.06, 'triangle', 0.07, 0.07);
    this.tone(420, 0.08, 'triangle', 0.07, 0.14);
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator && this.enabled) {
      navigator.vibrate(25);
    }
  }

  playHop(): void {
    this.tone(480, 0.06, 'sine', 0.05);
  }

  playCashGain(): void {
    this.tone(523.25, 0.09, 'sine', 0.08, 0);
    this.tone(659.25, 0.12, 'sine', 0.09, 0.08);
  }

  playCashLoss(): void {
    this.tone(330, 0.1, 'triangle', 0.08, 0);
    this.tone(246.94, 0.16, 'triangle', 0.08, 0.09);
  }

  playBuy(): void {
    this.tone(440, 0.08, 'sine', 0.08, 0);
    this.tone(554.37, 0.08, 'sine', 0.08, 0.07);
    this.tone(659.25, 0.14, 'sine', 0.09, 0.14);
  }

  playBid(): void {
    this.tone(587.33, 0.07, 'sine', 0.07);
  }

  playTimeout(): void {
    this.tone(220, 0.16, 'sawtooth', 0.06, 0);
    this.tone(185, 0.22, 'sawtooth', 0.06, 0.15);
  }

  playWin(): void {
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
      this.tone(freq, 0.18, 'triangle', 0.1, i * 0.1);
    });
  }
}

export const soundEngine = new SoundEngine();
