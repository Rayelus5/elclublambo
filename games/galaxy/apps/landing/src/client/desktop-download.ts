// The Windows app's link on the landing (plan «Galaxy Survivor para Windows», 2026-12-13). The page writes
// «Descargar para Windows» hidden (@galaxy/shared, LANDING_DESKTOP_LINK); this shows it only on a Windows computer,
// with the same phone rule as «Jugar gratis», so a Mac, Linux or a phone never offers an .exe. A click lets the link
// download the installer (our address redirects to the latest release) and opens the notice about Windows' warning,
// since the app is not signed yet.

import { type DeviceEnv, isMobileDevice } from '@galaxy/shared/device';

/** Whether this browser runs on a Windows computer: Windows, and not a phone or a tablet. */
export function isWindowsComputer(env: DeviceEnv): boolean {
  return /Windows NT/.test(env.navigator.userAgent) && !isMobileDevice(env);
}

/** Shows the links on a Windows computer and opens the notice when one is clicked. */
export function startDesktopDownload(): void {
  if (!isWindowsComputer(window)) return;
  const notice = document.getElementById('desktop-download') as HTMLDialogElement | null;
  document.querySelectorAll<HTMLElement>('[data-desktop]').forEach((el) => (el.hidden = false));
  document.addEventListener('click', (ev) => {
    const link = (ev.target as Element | null)?.closest?.('[data-desktop-download]');
    // The link's own navigation goes on: the browser turns it into the download and stays on the page.
    if (link && notice && !notice.open) notice.showModal();
  });
}
