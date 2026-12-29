import type { Folder } from '../storage/folder';

export function download(name: string, data: Uint8Array | string, type = 'application/octet-stream') {
  const url = URL.createObjectURL(new Blob([data as BlobPart], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

type Picker = (o: { mode: 'readwrite'; id: string }) => Promise<Folder>;
export const folderSupported = (): boolean => 'showDirectoryPicker' in window;
/** Returns null if the user closed the picker. */
export async function pickFolder(): Promise<Folder | null> {
  try {
    return await (window as unknown as { showDirectoryPicker: Picker }).showDirectoryPicker({ mode: 'readwrite', id: 'ductworx' });
  } catch (e) {
    if ((e as DOMException).name === 'AbortError') return null;
    throw e;
  }
}
export const today = (): string => new Date().toLocaleDateString('en-CA');
