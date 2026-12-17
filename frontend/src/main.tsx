import { createRoot } from 'react-dom/client';
import { Challenge } from './Challenge';
import { Solo } from './Solo';
import { Profile } from './Profile';
import './style.css';

const match = location.pathname.match(/^\/(challenge|friend-match)\/([A-Za-z0-9_-]+)\/?$/);
const profile = location.pathname.match(/^\/profile\/([A-Za-z0-9_]+)\/?$/);
const params = new URLSearchParams(location.search);
const view = params.get('view');
const initialView = view === 'menu' || view === 'progress' || view === 'library' || view === 'friend' ? view : 'home';
createRoot(document.getElementById('root')!).render(
  match ? <Challenge code={match[2]} accountMatch={match[1] === "friend-match"}/>
    : profile || /^\/account\/?$/.test(location.pathname) ? <Profile username={profile?.[1]}/>
    : <Solo initialView={initialView} initialPuzzle={params.get('puzzle')}/>,
);
