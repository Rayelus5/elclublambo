import { useLocation, useNavigate, useParams } from 'react-router';
import { CoopArena } from '../coop/CoopArena';

// Watching a group run live (multiplayer plan, phase 7): the run's own arena from the staff watch socket, with a camera
// to choose; leaving goes back to the live rooms.

/** The color asked in the address (?color=, a run of the old color during a handover; blue/green minors M11). */
export function watchColorOf(search: string): 'blue' | 'green' | null {
  const c = new URLSearchParams(search).get('color');
  return c === 'blue' || c === 'green' ? c : null;
}

export function WatchScreen() {
  const { runId = '' } = useParams();
  const color = watchColorOf(useLocation().search);
  const navigate = useNavigate();
  const back = () => navigate('/admin/moderacion/salas');
  return <CoopArena key={`${runId}:${color ?? ''}`} runId={runId} color={color} viewer onExit={back} onAbandon={back} />;
}
