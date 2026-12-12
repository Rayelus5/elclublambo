// The trailer from YouTube (portada v2, PR 3), loaded only on a click. The page holds our poster and a plain link to
// YouTube, which still works without JavaScript or with a modifier key (in a new tab). The click opens a dialog with
// YouTube's privacy-enhanced player, the Short on a phone held upright; closing it removes the player, so the video
// stops and nothing of YouTube stays. The server's CSP lets in only that frame (apps/server/src/security/headers.ts),
// and the frame sends the site as referrer, which YouTube's player needs (the site's own policy is same-origin).

const EMBED = 'https://www.youtube-nocookie.com/embed/';
const YOUTUBE_ID = /^[\w-]{11}$/;

/** The player's address for a video; only a real YouTube id goes into it. */
export function embedUrl(id: string): string {
  if (!YOUTUBE_ID.test(id)) throw new Error(`not a YouTube id: ${id}`);
  return `${EMBED}${id}?autoplay=1&rel=0&playsinline=1`;
}

/** The video to play: the Short on a phone held upright (when there is one), the horizontal one otherwise. */
export function pickVideo(v: { youtube: string; short: string }, upright: boolean): { id: string; tall: boolean } {
  return upright && v.short ? { id: v.short, tall: true } : { id: v.youtube, tall: false };
}

const CLOSE_ICON =
  '<svg viewBox="0 0 7 7" aria-hidden="true"><path d="M0 0h1v1H0zM1 1h1v1H1zM2 2h1v1H2zM3 3h1v1H3zM4 4h1v1H4zM5 5h1v1H5zM6 6h1v1H6zM6 0h1v1H6zM5 1h1v1H5zM4 2h1v1H4zM2 4h1v1H2zM1 5h1v1H1zM0 6h1v1H0z"/></svg>';

function buildDialog(): HTMLDialogElement {
  const d = document.createElement('dialog');
  d.className = 'lip panel tr-dlg';
  d.setAttribute('aria-labelledby', 'tr-title');
  d.innerHTML = `<div class="tr-head"><h2 id="tr-title"></h2><form method="dialog"><button class="tr-x" value="close" aria-label="Cerrar">${CLOSE_ICON}</button></form></div><div class="tr-frame"></div><p class="tr-alt"><a target="_blank" rel="noopener">Abrir en YouTube</a></p>`;
  // Closed by the button, Escape, a click on the backdrop or «Abrir en YouTube» (the video goes on in its tab, not
  // behind it): the player goes with it. Only the backdrop's clicks land on the dialog itself and outside its box
  // (a click from the keyboard has no coordinates).
  d.addEventListener('close', () => d.querySelector('.tr-frame')?.replaceChildren());
  d.addEventListener('click', (ev) => {
    if (ev.target !== d) return;
    const r = d.getBoundingClientRect();
    if (ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom) d.close();
  });
  d.querySelector('.tr-alt a')!.addEventListener('click', () => d.close());
  document.body.append(d);
  return d;
}

/** Opens the trailer links (`a[data-trailer]`) in a dialog with YouTube's player, which loads only on that click. */
export function startTrailer(): void {
  const upright = matchMedia('(orientation: portrait) and (max-width: 700px)');
  let dialog: HTMLDialogElement | null = null;

  const open = (link: HTMLAnchorElement) => {
    const v = pickVideo({ youtube: link.dataset.trailer ?? '', short: link.dataset.short ?? '' }, upright.matches);
    const src = embedUrl(v.id);
    const name = document.querySelector('.ss-title')?.textContent?.trim();
    const title = name ? `Tráiler de ${name}` : 'Tráiler';
    const d = (dialog ??= buildDialog());
    d.querySelector('#tr-title')!.textContent = title;
    // «Abrir en YouTube»: the video being shown (a Short opens as one).
    d.querySelector<HTMLAnchorElement>('.tr-alt a')!.href = v.tall ? `https://www.youtube.com/shorts/${v.id}` : link.href;
    // The dialog first: where it cannot open, the link opens YouTube and no hidden player stays behind.
    d.showModal();
    const frame = d.querySelector('.tr-frame')!;
    frame.classList.toggle('tall', v.tall);
    const player = document.createElement('iframe');
    player.title = title;
    player.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
    player.allowFullscreen = true;
    player.referrerPolicy = 'strict-origin-when-cross-origin';
    player.src = src;
    frame.replaceChildren(player);
  };

  document.addEventListener('click', (ev) => {
    if (ev.defaultPrevented || ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
    const link = (ev.target as Element | null)?.closest?.<HTMLAnchorElement>('a[data-trailer]');
    if (!link) return;
    try {
      open(link);
      ev.preventDefault();
    } catch {
      // Not a video the player can take: the link opens YouTube as it is.
    }
  });
}
