const vendor = new URL("./vendor/", import.meta.url);
const pdfMime = "application/pdf";
let editor;
let renderer;

export async function openPdf(file, askPassword) {
  const pdf = await (renderer ??= import("./vendor/pdf.min.mjs"));
  pdf.GlobalWorkerOptions.workerSrc = new URL("pdf.worker.min.mjs", vendor).href;
  const bytes = new Uint8Array(await file.arrayBuffer());
  const task = pdf.getDocument({
    data: bytes.slice(),
    cMapUrl: new URL("cmaps/", vendor).href,
    cMapPacked: true,
    standardFontDataUrl: new URL("standard_fonts/", vendor).href,
    wasmUrl: new URL("wasm/", vendor).href,
    iccUrl: new URL("iccs/", vendor).href,
    isEvalSupported: false,
  });
  let password;
  task.onPassword = async (setPassword, reason) => {
    password = await askPassword(file.name, reason === pdf.PasswordResponses.INCORRECT_PASSWORD);
    if (password === null) {
      await task.destroy();
      return;
    }
    setPassword(password);
  };
  try {
    const doc = await task.promise;
    return { file, doc, bytes, password, close: () => task.destroy() };
  } catch (error) {
    await task.destroy().catch(() => {});
    if (password === null) throw new DOMException("Seleção cancelada.", "AbortError");
    throw new Error("Não foi possível abrir " + file.name + ". Confira se o PDF está íntegro.");
  }
}

async function pdfLib() {
  await (editor ??= import("./vendor/pdf-lib.js"));
  return globalThis.PDFLib;
}

async function editPdf(source) {
  const { PDFDocument } = await pdfLib();
  return PDFDocument.load(source.bytes, { updateMetadata: false, password: source.password ?? "" });
}

export function stem(name) {
  return name.replace(/\.[^.]+$/, "").trim() || "arquivo";
}

export function parseGroups(text, count) {
  return text.split(",").map((part) => {
    const match = /^(\d+)$|^(\d*)\s*-\s*(\d*)$/.exec(part.trim());
    if (!match || (!match[1] && !match[2] && !match[3])) {
      throw new Error("Digite páginas ou intervalos como 1-3, 5, 8-.");
    }
    const first = Number(match[1] || match[2] || 1);
    const last = Number(match[1] || match[3] || count);
    if (first < 1 || last > count || first > last) {
      throw new Error("Confira os intervalos. O arquivo tem " + count + " páginas.");
    }
    return Array.from({ length: last - first + 1 }, (_, index) => first + index - 1);
  });
}

export function splitGroups(mode, text, size, count) {
  if (mode === "ranges") return parseGroups(text, count);
  const length = mode === "single" ? 1 : Number(size);
  if (!Number.isSafeInteger(length) || length < 1) throw new Error("Informe quantas páginas vão em cada arquivo.");
  return Array.from({ length: Math.ceil(count / length) }, (_, group) => {
    const first = group * length;
    return Array.from({ length: Math.min(length, count - first) }, (_, index) => first + index);
  });
}

export function formatBytes(bytes) {
  return new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 }).format(bytes >= 1e6 ? bytes / 1e6 : bytes / 1000) + (bytes >= 1e6 ? " MB" : " KB");
}

export function rotateAngle(angle) {
  return (angle % 360 + 360) % 360;
}

export async function canvasPage(document, index, { dpi = 72, maxSide, rotation = 0, signal } = {}) {
  signal?.throwIfAborted();
  const page = await document.getPage(index + 1);
  signal?.throwIfAborted();
  const orientation = rotateAngle(page.rotate + rotation);
  const unit = page.getViewport({ scale: 1, rotation: orientation });
  const scale = maxSide ? maxSide / Math.max(unit.width, unit.height) : dpi / 72;
  const viewport = page.getViewport({ scale, rotation: orientation });
  if (Math.ceil(viewport.width) * Math.ceil(viewport.height) > 16_000_000 ||
      Math.max(viewport.width, viewport.height) > 8192) {
    throw new Error("Esta página é grande demais para a resolução escolhida. Tente uma resolução menor.");
  }
  const canvas = window.document.createElement("canvas");
  canvas.width = Math.max(1, Math.ceil(viewport.width));
  canvas.height = Math.max(1, Math.ceil(viewport.height));
  const task = page.render({ canvas, viewport, background: "#fff" });
  const stop = () => task.cancel();
  signal?.addEventListener("abort", stop, { once: true });
  try {
    await task.promise;
    signal?.throwIfAborted();
    return { canvas, width: unit.width, height: unit.height };
  } catch (error) {
    canvas.width = canvas.height = 0;
    signal?.throwIfAborted();
    throw error;
  } finally {
    signal?.removeEventListener("abort", stop);
    page.cleanup();
  }
}

function encode(canvas, type, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("O navegador não conseguiu gerar a imagem.")), type, quality);
  });
}

async function withBitmap(blob, operation) {
  let bitmap;
  if (typeof createImageBitmap === "function") {
    try { bitmap = await createImageBitmap(blob); } catch { /* WebViews podem decodificar via imagem. */ }
    if (bitmap) {
      try { return await operation(bitmap); } finally { bitmap.close(); }
    }
  }
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    await new Promise((resolve, reject) => {
      image.onload = resolve;
      image.onerror = () => reject(new Error("Não foi possível ler esta imagem."));
      image.src = url;
    });
    return await operation(image);
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function encodeImage(image, maxSide, quality, type = "image/jpeg") {
  const ratio = Math.min(1, maxSide / Math.max(image.width, image.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.width * ratio));
  canvas.height = Math.max(1, Math.round(image.height * ratio));
  try {
    const context = canvas.getContext("2d", { alpha: type !== "image/jpeg" });
    if (type === "image/jpeg") {
      context.fillStyle = "#fff";
      context.fillRect(0, 0, canvas.width, canvas.height);
    }
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await encode(canvas, type, quality);
    return { bytes: new Uint8Array(await blob.arrayBuffer()), width: canvas.width, height: canvas.height };
  } finally {
    canvas.width = canvas.height = 0;
  }
}

function jpegNeedsOrientation(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let i = 2; i + 9 < bytes.length && bytes[i] === 255;) {
    const marker = bytes[i + 1];
    if (marker === 218 || marker === 217) break;
    const length = view.getUint16(i + 2);
    const end = i + length + 2;
    if (length < 2 || end > bytes.length) break;
    const tiff = i + 10;
    if (marker === 225 && tiff + 8 <= end && view.getUint32(i + 4) === 0x45786966 &&
        view.getUint16(i + 8) === 0) {
      const order = view.getUint16(tiff);
      if (order !== 0x4949 && order !== 0x4d4d) return false;
      const little = order === 0x4949;
      const directory = tiff + view.getUint32(tiff + 4, little);
      if (directory + 2 > end) return false;
      const entries = view.getUint16(directory, little);
      for (let entry = directory + 2; entry + 12 <= end && entry < directory + 2 + entries * 12; entry += 12) {
        if (view.getUint16(entry, little) !== 0x0112) continue;
        const orientation = view.getUint16(entry + 8, little);
        return orientation >= 2 && orientation <= 8;
      }
      return false;
    }
    i = end;
  }
  return false;
}

export async function imagePreview(file) {
  try {
    return await withBitmap(file, async (image) => {
      const preview = await encodeImage(image, 220, .8);
      return { blob: new Blob([preview.bytes], { type: "image/jpeg" }), width: image.width, height: image.height };
    });
  } catch {
    throw new Error("O navegador não conseguiu abrir " + file.name + " como imagem.");
  }
}

async function appendImage(output, file, options) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const isJpeg = bytes[0] === 255 && bytes[1] === 216;
  const isPng = bytes[0] === 137 && bytes[1] === 80 && bytes[2] === 78 && bytes[3] === 71;
  let image;
  if (options.quality === "small") {
    const converted = await withBitmap(file, (bitmap) => encodeImage(bitmap, 2000, .72));
    image = await output.embedJpg(converted.bytes);
  } else if (isJpeg && !jpegNeedsOrientation(bytes)) {
    image = await output.embedJpg(bytes);
  } else if (isPng) {
    image = await output.embedPng(bytes);
  } else {
    const converted = await withBitmap(file, (bitmap) => encodeImage(bitmap, 3800, 1, "image/png"));
    image = await output.embedPng(converted.bytes);
  }
  const margin = Number(options.margin);
  const paper = options.paper === "letter" ? [612, 792] : [595.28, 841.89];
  const landscape = options.orientation === "landscape" ||
    (options.orientation === "auto" && image.width > image.height);
  const [width, height] = options.paper === "image"
    ? [image.width + margin * 2, image.height + margin * 2]
    : landscape ? [paper[1], paper[0]] : paper;
  const scale = Math.min((width - 2 * margin) / image.width, (height - 2 * margin) / image.height);
  const w = image.width * scale;
  const h = image.height * scale;
  output.addPage([width, height]).drawImage(image, { x: (width - w) / 2, y: (height - h) / 2, width: w, height: h });
}

async function copyPages(output, source, items) {
  const { degrees } = await pdfLib();
  const pages = await output.copyPages(source, items.map(({ index }) => index));
  pages.forEach((page, index) => {
    if (items[index].rotation) page.setRotation(degrees(rotateAngle(page.getRotation().angle + items[index].rotation)));
    output.addPage(page);
  });
}

const pdfResult = (name, bytes, note) => ({ name: name + ".pdf", type: pdfMime, bytes, note });
async function packageFiles(files, name, signal) {
  if (files.length === 1) return files[0];
  const { zip } = await import("./vendor/fflate.mjs");
  signal?.throwIfAborted();
  const entries = Object.fromEntries(files.map(({ name: key, bytes }) => [key, bytes]));
  const bytes = await new Promise((resolve, reject) => {
    const stop = () => { close(); reject(signal.reason); };
    const close = zip(entries, { level: 0 }, (error, data) => {
      signal?.removeEventListener("abort", stop);
      if (error) reject(error);
      else resolve(data);
    });
    signal?.addEventListener("abort", stop, { once: true });
  });
  return { name: name + ".zip", type: "application/zip", bytes, note: files.length + " arquivos no ZIP." };
}

async function encodeFlateImage(image, name, maxSide, quality) {
  const dict = image.dict;
  const number = (key) => dict.lookup(name(key))?.asNumber?.();
  const width = number("Width");
  const height = number("Height");
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) ||
      width < 1 || height < 1 || width * height > 8_000_000 || number("BitsPerComponent") !== 8) return null;
  const channels = dict.lookup(name("ColorSpace")).toString() === "/DeviceGray" ? 1 : 3;
  const expected = width * height * channels;
  const { unzlibSync } = await import("./vendor/fflate.mjs");
  const pixels = unzlibSync(image.contents, { out: new Uint8Array(expected + 1) });
  if (pixels.length !== expected) return null;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  try {
    const ctx = canvas.getContext("2d");
    const rgba = ctx.createImageData(width, height);
    for (let i = 0, j = 0; i < pixels.length; i += channels, j += 4) {
      rgba.data[j] = pixels[i];
      rgba.data[j + 1] = channels === 1 ? pixels[i] : pixels[i + 1];
      rgba.data[j + 2] = channels === 1 ? pixels[i] : pixels[i + 2];
      rgba.data[j + 3] = 255;
    }
    ctx.putImageData(rgba, 0, 0);
    return await encodeImage(canvas, maxSide, quality);
  } finally {
    canvas.width = canvas.height = 0;
  }
}

async function deduplicateFonts(doc) {
  const { PDFArray, PDFDict, PDFName, PDFRawStream, PDFRef } = await pdfLib();
  const known = new Map();
  const duplicates = new Map();
  const objects = doc.context.enumerateIndirectObjects();
  const fontKeys = ["FontFile", "FontFile2", "FontFile3"].map(PDFName.of);
  for (const [, dictionary] of objects) {
    if (!(dictionary instanceof PDFDict) || dictionary.get(PDFName.of("Type"))?.toString() !== "/FontDescriptor") continue;
    for (const key of fontKeys) {
      const ref = dictionary.get(key);
      if (!(ref instanceof PDFRef) || duplicates.has(ref)) continue;
      const stream = doc.context.lookup(ref);
      if (!(stream instanceof PDFRawStream)) continue;
      const identity = stream.contents.length + ":" + stream.dict.toString();
      const candidates = known.get(identity) ?? [];
      if (candidates.some(({ ref: candidate }) => candidate === ref)) continue;
      const match = candidates.find(({ bytes }) => bytes.every((byte, index) => byte === stream.contents[index]));
      if (match) duplicates.set(ref, match.ref);
      else {
        candidates.push({ ref, bytes: stream.contents });
        known.set(identity, candidates);
      }
    }
  }
  if (!duplicates.size) return;
  const visited = new Set();
  function update(object) {
    if (!object || object instanceof PDFRef || visited.has(object)) return;
    visited.add(object);
    if (object instanceof PDFRawStream) update(object.dict);
    else if (object instanceof PDFDict) {
      for (const [key, value] of object.entries()) {
        if (duplicates.has(value)) object.set(key, duplicates.get(value));
        else update(value);
      }
    } else if (object instanceof PDFArray) {
      for (let index = 0; index < object.size(); index++) {
        const value = object.get(index);
        if (duplicates.has(value)) object.set(index, duplicates.get(value));
        else update(value);
      }
    }
  }
  for (const [, object] of objects) update(object);
  for (const ref of duplicates.keys()) doc.context.delete(ref);
}

const profiles = {
  light: { images: [2400, .82], pages: [150, .72] },
  medium: { images: [1800, .70], pages: [110, .58] },
  strong: { images: [1200, .50], pages: [72, .42] },
};
async function recompress(source, [maxSide, quality], tick, signal) {
  const { PDFName, PDFNumber, PDFRawStream } = await pdfLib();
  const doc = await editPdf(source);
  await deduplicateFonts(doc);
  const name = PDFName.of;
  const candidates = doc.context.enumerateIndirectObjects().filter(([, object]) => {
    if (!(object instanceof PDFRawStream) || object.contents.length < 12_288) return false;
    const dict = object.dict;
    const color = dict.lookup(name("ColorSpace"))?.toString();
    const filter = dict.lookup(name("Filter"))?.toString();
    return dict.lookup(name("Subtype"))?.toString() === "/Image" &&
      (filter === "/DCTDecode" || filter === "/FlateDecode") &&
      (color === "/DeviceRGB" || color === "/DeviceGray") &&
      !["Mask", "SMask", "Decode", "DecodeParms", "ImageMask"].some((key) => dict.has(name(key)));
  });
  for (let index = 0; index < candidates.length; index++) {
    signal.throwIfAborted();
    const [ref, image] = candidates[index];
    let result;
    try {
      result = image.dict.lookup(name("Filter")).toString() === "/DCTDecode"
        ? await withBitmap(new Blob([image.contents], { type: "image/jpeg" }),
          (bitmap) => encodeImage(bitmap, maxSide, quality))
        : await encodeFlateImage(image, name, maxSide, quality);
    } catch { continue; }
    if (result && result.bytes.byteLength < image.contents.byteLength) {
      const dict = image.dict.clone();
      dict.set(name("Width"), PDFNumber.of(result.width));
      dict.set(name("Height"), PDFNumber.of(result.height));
      dict.set(name("Length"), PDFNumber.of(result.bytes.length));
      dict.set(name("ColorSpace"), name("DeviceRGB"));
      dict.set(name("Filter"), name("DCTDecode"));
      dict.set(name("BitsPerComponent"), PDFNumber.of(8));
      doc.context.assign(ref, PDFRawStream.of(dict, result.bytes));
    }
    tick(index + 1, candidates.length, "Comprimindo imagens");
  }
  return doc.save();
}

async function rasterPdf(source, dpi, quality, tick, signal) {
  const { PDFDocument } = await pdfLib();
  const output = await PDFDocument.create();
  for (let index = 0; index < source.doc.numPages; index++) {
    const { canvas, width, height } = await canvasPage(source.doc, index, { dpi, signal });
    try {
      const blob = await encode(canvas, "image/jpeg", quality);
      const image = await output.embedJpg(await blob.arrayBuffer());
      output.addPage([width, height]).drawImage(image, { x: 0, y: 0, width, height });
    } finally {
      canvas.width = canvas.height = 0;
    }
    tick(index + 1, source.doc.numPages, "Renderizando páginas a " + dpi + " dpi");
  }
  return output.save();
}

async function compress(source, options, tick, signal) {
  const original = source.bytes.length;
  let target = 0;
  if (options.compress === "target") {
    const value = options.target.trim();
    const megabytes = Number(value.replace(",", "."));
    target = Math.round(megabytes * 1_000_000);
    if (!/^(?:\d+(?:[,.]\d+)?|[,.]\d+)$/.test(value) ||
        !Number.isSafeInteger(target) || megabytes < .001) {
      throw new Error("Informe um tamanho alvo válido, de pelo menos 0,001 MB.");
    }
  }
  let best = source.bytes;
  let flattened = false;
  const profile = profiles[options.level];
  const preserve = target ? [[2400, .82], [1800, .70], [1200, .50], [900, .36], [620, .25]] : [profile.images];
  for (const profile of preserve) {
    if (target && best.length <= target) break;
    const bytes = await recompress(source, profile, tick, signal);
    if (bytes.length < best.length) best = bytes;
  }
  if (options.flatten && (!target || best.length > target)) {
    const raster = target ? [[150, .72], [110, .58], [84, .46], [62, .38], [50, .34]] : [profile.pages];
    for (const [dpi, quality] of raster) {
      const bytes = await rasterPdf(source, dpi, quality, tick, signal);
      if (bytes.length < best.length) {
        best = bytes;
        flattened = true;
      }
      if (best.length <= target) break;
    }
  }
  const reduction = Math.round((1 - best.length / original) * 100);
  const note = [
    formatBytes(original) + " → " + formatBytes(best.length) + " (" + reduction + "% de redução).",
    best === source.bytes ? "O original já era a menor versão obtida." : "",
    flattened ? "As páginas viraram imagens e perderam a seleção e a busca de texto, os links clicáveis e os campos interativos." : "",
    target && best.length > target ? "O tamanho alvo não foi atingido." : "",
  ].filter(Boolean).join(" ");
  return pdfResult(stem(source.file.name) + (best === source.bytes ? "" : "-comprimido"), best, note);
}

export async function run(mode, { files, pages, groups, options }, tick, signal) {
  const first = files[0];
  const base = stem(first.file.name);
  if (mode === "comprimir") return compress(first, options, tick, signal);
  if (mode === "pdf-para-jpg") {
    const results = [];
    const selected = pages.filter((page) => page.selected);
    for (const { index } of selected) {
      const { canvas } = await canvasPage(first.doc, index, { dpi: Number(options.dpi), signal });
      const type = options.format === "png" ? "image/png" : "image/jpeg";
      try {
        const blob = await encode(canvas, type, .90);
        results.push({ name: base + "-pagina-" + (index + 1) + "." + options.format,
          type, bytes: new Uint8Array(await blob.arrayBuffer()) });
      } finally {
        canvas.width = canvas.height = 0;
      }
      tick(results.length, selected.length, "Convertendo páginas");
    }
    return packageFiles(results, base + "-imagens", signal);
  }

  const { PDFDocument } = await pdfLib();
  if (mode === "dividir") {
    const source = await editPdf(first);
    const results = [];
    for (const [index, group] of groups.entries()) {
      signal.throwIfAborted();
      const output = await PDFDocument.create();
      await copyPages(output, source, group.map((page) => ({ index: page })));
      const range = group[0] + 1 + (group.length === 1 ? "" : "-" + (group[group.length - 1] + 1));
      const prefix = groups.length > 1 ? String(index + 1).padStart(String(groups.length).length, "0") + "-" : "";
      results.push(pdfResult(base + "-" + prefix + "pag-" + range, await output.save()));
      tick(index + 1, groups.length, "Separando páginas");
    }
    return packageFiles(results, base + "-dividido", signal);
  }
  const output = await PDFDocument.create();
  if (mode === "juntar" || mode === "imagem-para-pdf") {
    for (const [index, entry] of files.entries()) {
      signal.throwIfAborted();
      if (mode === "juntar") {
        const source = await editPdf(entry);
        await copyPages(output, source, source.getPageIndices().map((page) => ({ index: page })));
      } else {
        await appendImage(output, entry.file, options);
      }
      tick(index + 1, files.length, mode === "juntar" ? "Juntando arquivos" : "Montando páginas");
    }
  } else {
    const source = await editPdf(first);
    await copyPages(output, source, mode === "remover" ? pages.filter((page) => page.selected) : pages);
  }
  const suffix = { juntar: "-juntado", organizar: "-organizado", remover: "-paginas-removidas", girar: "-girado", "imagem-para-pdf": "" };
  signal.throwIfAborted();
  return pdfResult(base + suffix[mode], await output.save());
}
