import { createRoot } from 'react-dom/client';
import { Solo } from './Solo';
import './style.css';

const params = new URLSearchParams(location.search);
const view = params.get('view');
const initialView = view === 'menu' || view === 'progress' || view === 'library' ? view : 'home';
createRoot(document.getElementById('root')!).render(
  <Solo initialView={initialView} autoResume={view === null && !params.has('puzzle')} initialPuzzle={params.get('puzzle')}/>,
);
