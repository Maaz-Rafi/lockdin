export interface TTSOptions {
  voiceURI?: string;
  rate?: number;
  onEnd?: () => void;
  onError?: () => void;
}

export interface TTSProvider {
  isSupported(): boolean;
  listVoices(): SpeechSynthesisVoice[];
  speak(text: string, options?: TTSOptions): void;
  stop(): void;
}

function stripMarkdownForSpeech(markdown: string): string {
  return String(markdown || '')
    .replace(/\$\$[\s\S]*?\$\$/g, ' formula ')
    .replace(/\$[^$]+\$/g, ' expression ')
    .replace(/[#>*_`~|-]/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

export class BrowserSpeechTTSProvider implements TTSProvider {
  isSupported(): boolean {
    return typeof window !== 'undefined' && 'speechSynthesis' in window;
  }

  listVoices(): SpeechSynthesisVoice[] {
    if (!this.isSupported()) return [];
    return window.speechSynthesis.getVoices().filter((v) => v.lang.startsWith('en'));
  }

  speak(text: string, options: TTSOptions = {}): void {
    if (!this.isSupported()) {
      options.onError?.();
      return;
    }
    this.stop();
    const spoken = stripMarkdownForSpeech(text);
    if (!spoken) {
      options.onEnd?.();
      return;
    }
    const utterance = new SpeechSynthesisUtterance(spoken);
    utterance.rate = Math.max(0.75, Math.min(1.5, options.rate ?? 1));
    if (options.voiceURI) {
      const voice = this.listVoices().find((v) => v.voiceURI === options.voiceURI);
      if (voice) utterance.voice = voice;
    }
    utterance.onend = () => options.onEnd?.();
    utterance.onerror = () => options.onError?.();
    window.speechSynthesis.speak(utterance);
  }

  stop(): void {
    if (this.isSupported()) {
      window.speechSynthesis.cancel();
    }
  }
}

export const defaultTTSProvider: TTSProvider = new BrowserSpeechTTSProvider();
