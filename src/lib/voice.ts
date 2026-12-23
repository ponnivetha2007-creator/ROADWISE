let lastSpokenAt = 0;

export function speakWarning(text: string, enabled: boolean, volume = 0.85, force = false) {
  if (!enabled) return;
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;

  const now = Date.now();
  if (!force && now - lastSpokenAt < 1800) return;
  lastSpokenAt = now;

  try {
    if (force) {
      window.speechSynthesis.cancel();
    }
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'en-IN';
    utterance.rate = 1.0;
    utterance.pitch = 1.0;
    utterance.volume = Math.max(0, Math.min(1, volume));
    window.speechSynthesis.speak(utterance);
  } catch {
    // Ignore browser speech synthesis blocks silently
  }
}

export function stopVoice() {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // Ignore
  }
}
