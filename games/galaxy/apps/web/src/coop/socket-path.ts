// The group run's socket path (blue/green minors M11, 2026-12-15): a moderator watching a run of the old color during a
// handover asks the porter for that color (?color=); a player's socket never does, its room cookie already picks it.

/** The path (with its query) of a group run's socket: playing, or watching it as staff on `color`. */
export function coopSocketPath(viewer: boolean, runId: string, color: 'blue' | 'green' | null): string {
  const run = `run=${encodeURIComponent(runId)}`;
  if (!viewer) return `/galaxy/api/coop/play/ws?${run}`;
  return `/galaxy/api/admin/coop/watch/ws?${run}${color ? `&color=${color}` : ''}`;
}
