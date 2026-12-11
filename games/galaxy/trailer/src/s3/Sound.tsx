import { Audio, getStaticFiles, Sequence, staticFile } from 'remotion';
import { FPS } from './beats';
import sheet from './sfx.json';

// The music and the sound effects. Each cue's hit lands on its frame (sfx.json `at`, on the grid); the sound starts
// earlier by its own lead-in (a whoosh's rise, a riser). tools/s3_sfx.py makes the files (not committed); the game's
// own sounds (`game`, from capture/sfx.capture.tsx) are optional and left out when they are not there.

type Files = Record<string, { len: number; hit: number; game?: boolean }>;
type Cue = { sfx: string; at: number[]; vol: number; from?: number };

export function Sound() {
  const files = sheet.files as Files;
  const master = (sheet as { master?: number }).master ?? 1;
  const present = new Set(getStaticFiles().map((f) => f.name.replace(/\\/g, '/')));
  return (
    <>
      <Audio src={staticFile('s3/music.wav')} />
      {(sheet.cues as Cue[]).flatMap((c, i) => {
        const f = files[c.sfx];
        if (f.game && !present.has(`s3/sfx/${c.sfx}.wav`)) return [];
        const skip = c.from ?? 0;
        return c.at.map((hitAt, j) => (
          <Sequence key={`${i}-${j}`} from={hitAt - Math.round((f.hit - skip) * FPS)} durationInFrames={Math.ceil((f.len - skip) * FPS)} layout="none" name={`sfx ${c.sfx}`}>
            <Audio src={staticFile(`s3/sfx/${c.sfx}.wav`)} trimBefore={Math.round(skip * FPS)} volume={c.vol * master} />
          </Sequence>
        ));
      })}
    </>
  );
}
