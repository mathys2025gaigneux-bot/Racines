// Préparation des fichiers importés (PDF, images, texte) dans le navigateur, avant envoi à l'IA.
// Rien n'est envoyé ici : cette étape ne fait que lire / redimensionner / convertir en pages-images.

const TEXT_EXT = /\.(txt|md|tex|text)$/i;
export const MAX_PDF_PAGES = 40;
const MAX_SIDE = 1800;

export function fileKind(file) {
  if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) return 'pdf';
  if (file.type.startsWith('image/') || /\.(jpe?g|png|webp|heic)$/i.test(file.name)) return 'image';
  if (file.type.startsWith('text/') || TEXT_EXT.test(file.name)) return 'text';
  return null;
}

const toBase64 = (dataUrl) => dataUrl.slice(dataUrl.indexOf(',') + 1);

async function imageToItem(blob, page) {
  const bmp = await createImageBitmap(blob);
  const k = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bmp.width * k);
  canvas.height = Math.round(bmp.height * k);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close?.();
  const url = canvas.toDataURL('image/jpeg', 0.86);
  return { kind: 'image', mime: 'image/jpeg', data: toBase64(url), page, preview: url };
}

async function pdfToItems(file, onProgress) {
  let pdfjs;
  try { pdfjs = await import('../vendor/pdfjs/pdf.min.mjs'); }
  catch (e) { throw new Error('Le lecteur de PDF ne démarre pas sur ce navigateur (mettez Chrome à jour). En attendant : copiez le texte du PDF dans la case « texte » ou importez des photos des pages.'); }
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdfjs/pdf.worker.min.mjs', import.meta.url).href;
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const n = Math.min(doc.numPages, MAX_PDF_PAGES);
  const items = [];
  let rawText = '';
  const warnings = [];
  if (doc.numPages > n) warnings.push(`Le PDF compte ${doc.numPages} pages : seules les ${n} premières sont analysées.`);
  for (let p = 1; p <= n; p++) {
    onProgress?.({ step: p - 1, total: n, message: `Lecture de la page ${p}/${n}…` });
    const page = await doc.getPage(p);
    const vp1 = page.getViewport({ scale: 1 });
    const scale = Math.min(2.5, MAX_SIDE / Math.max(vp1.width, vp1.height));
    const vp = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(vp.width);
    canvas.height = Math.round(vp.height);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport: vp }).promise;
    const url = canvas.toDataURL('image/jpeg', 0.85);
    let pageText = '';
    try {
      const tc = await page.getTextContent();
      pageText = tc.items.map((i) => i.str + (i.hasEOL ? '\n' : '')).join('');
      rawText += pageText + '\n';
    } catch { /* texte non disponible */ }
    items.push({ kind: 'image', mime: 'image/jpeg', data: toBase64(url), page: p, preview: url, text: pageText });
    page.cleanup();
  }
  doc.destroy?.();
  return { items, rawText, pageCount: doc.numPages, warnings };
}

/** Prépare un fichier : { name, kind, items, rawText?, pageCount, warnings } */
export async function sniffKind(file) {
  try {
    const b = new Uint8Array(await file.slice(0, 12).arrayBuffer());
    const str = String.fromCharCode(...b);
    if (str.startsWith('%PDF')) return 'pdf';
    if ((b[0] === 0xff && b[1] === 0xd8) || str.startsWith('\x89PNG') || str.startsWith('RIFF')) return 'image';
    if (b.length && !b.includes(0)) return 'text';
  } catch { /* ignoré */ }
  return null;
}

export async function prepareFile(file, { onProgress } = {}) {
  // Sur Android, un fichier venu d'un Drive ou d'une messagerie peut n'avoir ni extension ni type : on lit son contenu pour le reconnaître.
  const kind = fileKind(file) || await sniffKind(file);
  if (!kind) throw new Error(`Format non pris en charge : ${file.name} (PDF, JPG, PNG ou texte attendus).`);
  if (kind === 'text') {
    const text = await file.text();
    return { name: file.name, kind, items: [{ kind: 'text', text }], rawText: text, pageCount: 1, warnings: [] };
  }
  if (kind === 'image') {
    const item = await imageToItem(file, 1);
    return { name: file.name, kind, items: [item], pageCount: 1, warnings: [] };
  }
  const r = await pdfToItems(file, onProgress);
  return { name: file.name, kind, ...r };
}
