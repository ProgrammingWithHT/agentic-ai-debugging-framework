import { onClaudePage, use } from './claudePage';

/** Offers a text file for download. Returns false when the host does not allow it. */
export async function saveFile(filename: string, text: string, type = 'text/csv'): Promise<boolean> {
  if (onClaudePage()) {
    const downloads = await use('downloads');
    if (!downloads) return false;
    try {
      await downloads.save({ filename, data: new Blob([text], { type: `${type};charset=utf-8` }) });
      return true;
    } catch {
      return false;
    }
  }
  const url = URL.createObjectURL(new Blob([text], { type: `${type};charset=utf-8` }));
  const link = Object.assign(document.createElement('a'), { href: url, download: filename });
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return true;
}
