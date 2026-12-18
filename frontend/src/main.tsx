import { createRoot } from 'react-dom/client';
import { inject, type BeforeSendEvent } from '@vercel/analytics';
import { Challenge } from './Challenge';
import { Solo } from './Solo';
import { Profile } from './Profile';
import './style.css';

const match = location.pathname.match(/^\/(challenge|friend-match)\/([A-Za-z0-9_-]+)\/?$/);
const profile = location.pathname.match(/^\/profile\/([A-Za-z0-9_]+)\/?$/);
const params = new URLSearchParams(location.search);
const view = params.get('view');
const initialView = view === 'menu' || view === 'progress' || view === 'library' || view === 'topics' || view === 'friend' ? view : 'home';
function analyticsPage(event: BeforeSendEvent): BeforeSendEvent {
  const url = new URL(event.url, location.origin);
  url.search = '';
  url.hash = '';
  url.pathname = url.pathname.replace(/^\/(challenge|friend-match|profile)\/[^/]+\/?$/, '/$1');
  return { ...event, url: url.href };
}

if (import.meta.env.PROD) inject({ beforeSend: analyticsPage });

createRoot(document.getElementById('root')!).render(
  match ? <Challenge code={match[2]} accountMatch={match[1] === "friend-match"}/>
    : profile || /^\/account\/?$/.test(location.pathname) ? <Profile username={profile?.[1]}/>
    : <Solo initialView={initialView} initialPuzzle={params.get('puzzle')}/>,
);
