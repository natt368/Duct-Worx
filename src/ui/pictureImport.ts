/* Turns an image file, or one page of a PDF, into the picture kept in the project. Nothing is uploaded anywhere. */
const MAX = 2400;
export interface Picture { data: string; w: number; h: number }

function toPicture(source: CanvasImageSource, w: number, h: number): Picture {
  const k = Math.min(1, MAX / Math.max(w, h)), canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w * k));
  canvas.height = Math.max(1, Math.round(h * k));
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#fff';
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.drawImage(source, 0, 0, canvas.width, canvas.height);
  return { data: canvas.toDataURL('image/jpeg', 0.85), w: canvas.width, h: canvas.height };
}

export const isPdf = (f: File) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name);

/** Loads a PDF. The reader is large, so it is only fetched (from this site) when first needed. */
export async function openPdf(f: File) {
  const [pdfjs, worker] = await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')]);
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await f.arrayBuffer()) }).promise;
  return {
    pages: doc.numPages,
    async picture(n: number): Promise<Picture> {
      const page = await doc.getPage(n), one = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: MAX / Math.max(one.width, one.height) });
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      await page.render({ canvas, viewport }).promise;
      return toPicture(canvas, canvas.width, canvas.height);
    },
  };
}

export async function readImage(f: File): Promise<Picture> {
  const bitmap = await createImageBitmap(f);
  try { return toPicture(bitmap, bitmap.width, bitmap.height); }
  finally { bitmap.close(); }
}
