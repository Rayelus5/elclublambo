import { copy } from '../../copy/es';
import { type GuideLive, hrs, pct } from '../live';
import type { ChapterBody } from '../model';
import { GuideText } from '../text';

// Chapter 13, «Social» (beta 1.2, G2): the market (its fee, how long a listing lasts, who may trade, today's caps and
// offers), swaps and the trade board, clans, the chat and friends. Every number from the live config (`market`,
// `clans`, `chat`, `social`).

const t = copy.guide.ch.social;

/** A section of plain paragraphs: its lines, drawn and read by the search. */
function lines(list: readonly string[]) {
  return () => (
    <>
      {list.map((l, i) => (
        <p key={i} className={i === 0 ? 'gd-lead' : 'gd-text'}>
          <GuideText text={l} />
        </p>
      ))}
    </>
  );
}

export function buildSocial(live: GuideLive): ChapterBody {
  const m = live.facts.market;
  const s = live.facts.social;
  const market = [t.market.lead(m.days, pct(m.commission)), t.market.gate(m.minLevel, m.minAccountDays), t.market.daily(m.perDay.listings, m.perDay.purchases), t.market.offers(hrs(m.offerHours))];
  const trades = [t.trades.lead(m.trades.galaxies, m.trades.days), t.trades.board(m.board.days, m.board.answers)];
  const clans = [t.clans.lead(s.clanMaxMembers, s.clanCost, s.clanMinLevel), t.clans.score];
  const chat = [t.chat.lead(s.chatMinLevel, s.chatPerMinute, s.chatMaxLength)];
  const friends = [t.friends.lead(s.maxFriends)];
  return {
    lead: copy.guide.chapters['social']!.hook,
    hero: 'generic',
    essentials: t.essentials,
    sections: [
      { slug: 'mercado', title: t.market.title, icon: 'store', place: 'main', find: market, render: lines(market) },
      { slug: 'trueques', title: t.trades.title, icon: 'cards', place: 'main', find: trades, render: lines(trades) },
      { slug: 'clanes', title: t.clans.title, icon: 'clan', place: 'main', find: clans, render: lines(clans) },
      { slug: 'chat', title: t.chat.title, icon: 'chat', place: 'side', find: chat, render: lines(chat) },
      { slug: 'amigos', title: t.friends.title, icon: 'share', place: 'aside', find: friends, render: lines(friends) },
    ],
    tip: t.tip,
    codex: [],
  };
}
