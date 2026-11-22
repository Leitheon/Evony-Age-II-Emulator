// An image from any of the client's art sources: a file ("images/..."), a SWF symbol ("fla/...swf@x.png"),
// or a class embedded in EvonyClient1921.swf ({$ref: "view.MainWin__embed_..."}).
import { useEffect, useState } from 'react';
import type { CSSProperties } from 'react';
import { getUrl } from '../../art/art';

export function sourceKey(src: unknown): string | null {
  if (!src) return null;
  if (typeof src === 'string') return src;
  if (typeof src === 'object' && (src as any).$ref){
    const r = String((src as any).$ref);
    // an embedded picture class of the client SWF (view.MainWin__embed_..., or a named one like
    // view.module.quest.QuestWin_FinishedIcon); Flex's own classes (mx.*) aren't pictures
    return r.startsWith('mx.') || r.endsWith('()') ? null : 'embed:' + r;
  }
  return null;
}

export function useArtUrl(src: unknown){
  const key = sourceKey(src);
  const [url, set] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    if (!key){ set(null); return; }
    getUrl(key).then(u => { if (live) set(u); });
    return () => { live = false; };
  }, [key]);
  return url;
}

// `source` may also be a list: the first one that loads (a picture missing from the art cache falls back to the next).
// A picture that can't be loaded at all leaves an empty space, as Flash's Image did, rather than the browser's icon.
export function Img({ source, style, title, onLoad, fit }: { source: unknown; style?: CSSProperties; title?: string; onLoad?: (w: number, h: number) => void; fit?: boolean }){
  const list = Array.isArray(source) ? source : [source];
  const listKey = list.map(x => sourceKey(x) ?? '').join('|');
  const [at, setAt] = useState({ key: listKey, i: 0, broken: false });
  const cur = at.key === listKey ? at : { key: listKey, i: 0, broken: false };
  const url = useArtUrl(list[cur.i]);
  if (!url) return <span style={{ ...style, display: style?.display ?? 'inline-block' }} title={title} />;
  return (
    <img src={url} alt="" draggable={false} title={title}
      onLoad={e => onLoad?.((e.target as HTMLImageElement).naturalWidth, (e.target as HTMLImageElement).naturalHeight)}
      onError={() => setAt(cur.i + 1 < list.length ? { key: listKey, i: cur.i + 1, broken: false } : { key: listKey, i: cur.i, broken: true })}
      style={{ ...style, objectFit: fit ? 'contain' : undefined, userSelect: 'none', visibility: cur.broken ? 'hidden' : style?.visibility }} />
  );
}
