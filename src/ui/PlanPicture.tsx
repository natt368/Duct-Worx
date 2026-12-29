/* The floor plan picture traced over, as a part of Settings. */
import { useRef, useState } from 'react';
import type { Background } from '../core/types';
import { useStore } from '../state/store';
import { Field } from './Field';
import { isPdf, openPdf, readImage, type Picture } from './pictureImport';

export function PlanPicture() {
  const project = useStore((s) => s.project)!;
  const { preview, commit } = useStore.getState();
  const bg = project.background;
  const file = useRef<HTMLInputElement>(null);
  const [said, setSaid] = useState('');
  const [doc, setDoc] = useState<Awaited<ReturnType<typeof openPdf>> | null>(null);
  const change = (part: Partial<Background>) => ({ ...project, background: { ...bg!, ...part } });
  const showPlan = (tool: 'select' | 'scale') => {
    useStore.setState({ mode: '2d', tool, sel: null });
    location.hash = `#/p/${project.id}`;
  };

  /* a new picture starts as wide as the building; setting the scale puts it right */
  const use = (pic: Picture) => {
    const now = useStore.getState().project!;
    commit({ ...now, background: { ...pic, x: 0, y: 0, ftPerPx: now.settings.length / pic.w, fade: 0.6 } });
    setSaid('Added. Now press Set scale.');
    showPlan('select');
  };
  const run = async (fn: () => Promise<void>) => {
    setSaid('Reading the file…');
    try { await fn(); } catch { setSaid('That file could not be read. Use a PNG or JPG picture, or a PDF without a password.'); }
  };
  const pick = (f: File) => run(async () => {
    setDoc(null);
    if (!isPdf(f)) return use(await readImage(f));
    const pdf = await openPdf(f);
    if (pdf.pages === 1) return use(await pdf.picture(1));
    setDoc(pdf);
    setSaid(`This PDF has ${pdf.pages} pages. Choose the floor plan page.`);
  });

  return (
    <section>
      <h3>Floor plan picture</h3>
      <input ref={file} type="file" hidden data-testid="picture-file" accept="image/png,image/jpeg,image/webp,application/pdf,.pdf"
        onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void pick(f); }} />
      <div className="row">
        <button onClick={() => file.current!.click()}>{bg ? 'Change picture' : 'Add a picture or PDF'}</button>
        {bg && <button onClick={() => showPlan('scale')}>Set scale</button>}
        {bg && <button className="danger" onClick={() => { commit({ ...project, background: null }); setSaid(''); }}>Remove</button>}
      </div>
      {doc && (
        <label className="field">Page
          <select defaultValue="" onChange={(e) => void run(async () => { const pic = await doc.picture(+e.target.value); setDoc(null); use(pic); })}>
            <option value="" disabled>Choose a page</option>
            {Array.from({ length: doc.pages }, (_, i) => <option key={i} value={i + 1}>Page {i + 1}</option>)}
          </select>
        </label>
      )}
      {said && <p className="mut" role="status">{said}</p>}
      {bg && (
        <div className="two">
          {(['x', 'y'] as const).map((k) => (
            <Field key={k} label={k === 'x' ? 'From left wall, ft' : 'From top wall, ft'} type="number" min={-2000} max={2000} step={0.5} value={+bg[k].toFixed(2)}
              onPreview={(v) => preview(change({ [k]: +v }))} onCommit={(v) => commit(change({ [k]: +v }))} />
          ))}
          <label className="field">How dark
            <select value={bg.fade} onChange={(e) => commit(change({ fade: +e.target.value }))}>
              <option value={0.3}>Light</option><option value={0.6}>Medium</option><option value={1}>Full</option>
            </select>
          </label>
        </div>
      )}
      {!bg && <p className="mut">Trace over a drawing of the building. The picture is kept inside the project file.</p>}
    </section>
  );
}
