import { useEffect, useState } from 'react';
import { api, read, save } from './api';
import type { Feedback, Plan, Solution, Summary } from './api';

export interface DailyEdition {
  date: string;
  currentDate: string;
  serverTime: string;
  nextRollover: string;
  puzzle: Summary;
}

export interface DailyDraft {
  plan: Plan;
  attempts: number;
  feedback?: Feedback;
  result?: 'solved' | 'revealed';
  solution?: Solution;
}

export function loadEdition(date?: string) {
  return api<DailyEdition>('/puzzles/daily' + (date === undefined ? '' : '?' + new URLSearchParams({ date })));
}

export function dailyUrl(date: string) {
  return '/?' + new URLSearchParams({ daily: date });
}

export function dailyDraft(date: string) {
  return read<DailyDraft | null>(`daily:${date}`, null);
}

export function saveDailyDraft(date: string, draft: DailyDraft) {
  save(`daily:${date}`, draft);
}

export function solvesThisWeek(today: string) {
  // Treat edition dates as calendar days. UTC arithmetic avoids the device's time zone.
  const day = new Date(`${today}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() - (day.getUTCDay() + 6) % 7);
  let solved = 0;
  for (let date = day.toISOString().slice(0, 10); date <= today; date = day.toISOString().slice(0, 10)) {
    if (dailyDraft(date)?.result === 'solved') solved++;
    day.setUTCDate(day.getUTCDate() + 1);
  }
  return solved;
}

export function useToday(enabled: boolean) {
  const [today, setToday] = useState<DailyEdition>();
  const [unavailable, setUnavailable] = useState(false);
  const [retries, setRetries] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    let loading = false;
    let timer: number | undefined;

    async function refresh() {
      if (loading) return;
      loading = true;
      window.clearTimeout(timer);
      setUnavailable(false);
      try {
        const edition = await loadEdition();
        if (!active) return;
        setToday(edition);
        // Use the server's clock so a device with a wrong clock still gets the right edition.
        const delay = Date.parse(edition.nextRollover) - Date.parse(edition.serverTime);
        timer = window.setTimeout(refresh, Math.max(1000, delay));
      } catch {
        if (active) {
          setToday(undefined);
          setUnavailable(true);
        }
      } finally {
        loading = false;
      }
    }

    function onVisible() {
      if (document.visibilityState === 'visible') void refresh();
    }

    void refresh();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      active = false;
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [enabled, retries]);

  return { today, unavailable, retry: () => setRetries(count => count + 1) };
}
