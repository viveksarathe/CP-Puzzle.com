import { createRoot } from 'react-dom/client';
import { Challenge } from './Challenge';
import { Solo } from './Solo';
import './style.css';

const match = location.pathname.match(/^\/challenge\/([A-Za-z0-9_-]+)\/?$/);
const params = new URLSearchParams(location.search);
const view = params.get('view');
const initialView = view === 'menu' || view === 'progress' || view === 'library' || view === 'friend' ? view : 'home';
createRoot(document.getElementById('root')!).render(
  match ? <Challenge code={match[1]}/> : <Solo initialView={initialView} autoResume={view === null && !params.has('puzzle')} initialPuzzle={params.get('puzzle')}/>,
);
