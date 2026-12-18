import { useEffect, useId, useRef, useState } from 'react';

interface InstallPrompt extends Event {
  prompt(): Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const appleMobile = /iPhone|iPod|iPad/.test(navigator.userAgent) ||
  (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const android = /Android/.test(navigator.userAgent);
const standalone = window.matchMedia('(display-mode: standalone)');
const iosNavigator = navigator as Navigator & { standalone?: boolean };

export function InstallApp({ onHome }: { onHome: boolean }) {
  const [installed, setInstalled] = useState(standalone.matches || iosNavigator.standalone === true);
  const [instructions, setInstructions] = useState(false);
  const prompt = useRef<InstallPrompt | null>(null);
  const instructionsId = useId();

  useEffect(() => {
    if (!android && !appleMobile) return;

    function capture(event: Event) {
      event.preventDefault();
      prompt.current = event as InstallPrompt;
    }
    function markInstalled() {
      prompt.current = null;
      setInstalled(true);
    }
    function updateDisplayMode(event: MediaQueryListEvent) {
      if (event.matches) markInstalled();
    }

    window.addEventListener('beforeinstallprompt', capture);
    window.addEventListener('appinstalled', markInstalled);
    standalone.addEventListener('change', updateDisplayMode);
    return () => {
      window.removeEventListener('beforeinstallprompt', capture);
      window.removeEventListener('appinstalled', markInstalled);
      standalone.removeEventListener('change', updateDisplayMode);
    };
  }, []);

  if (!onHome || installed || (!android && !appleMobile)) return null;

  async function install() {
    const available = prompt.current;
    if (available) {
      prompt.current = null;
      try {
        const { outcome } = await available.prompt();
        if (outcome === 'accepted') setInstalled(true);
        return;
      } catch {
        setInstructions(true);
        return;
      }
    }
    setInstructions(open => !open);
  }

  return <div className="install-app">
    <button type="button" className="secondary" aria-expanded={instructions}
      aria-controls={instructionsId} onClick={() => void install()}>Install app</button>
    <p id={instructionsId} hidden={!instructions}>
      {appleMobile
        ? <>In Safari, tap <strong>Share</strong>, then <strong>Add to Home Screen</strong>. Turn on <strong>Open as Web App</strong> if shown, then tap <strong>Add</strong>.</>
        : <>In Chrome, open the <strong>⋮</strong> menu, tap <strong>Add to home screen</strong>, then <strong>Install</strong>.</>}
    </p>
  </div>;
}
