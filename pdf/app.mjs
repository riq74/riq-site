import { canvasPage, formatBytes, imagePreview, openPdf, parseGroups, rotateAngle, run, splitGroups } from "./engine.mjs";

const tools = {
  juntar: ["Juntar PDF", "Adicione dois ou mais arquivos. Arraste os blocos ou use as setas para colocar os PDFs na ordem desejada.", "Juntar PDFs"],
  comprimir: ["Comprimir PDF", "Reduza o tamanho do arquivo. Compare o resultado com o original antes de baixar.", "Comprimir PDF"],
  dividir: ["Dividir PDF", "Separe o documento em PDFs menores por página, intervalo ou bloco.", "Dividir PDF"],
  organizar: ["Organizar páginas", "Arraste as miniaturas ou use as setas para mover páginas. Você também pode girar e remover páginas.", "Salvar PDF"],
  remover: ["Remover páginas", "Marque as páginas que quer excluir e baixe um PDF com as demais.", "Salvar sem as páginas marcadas"],
  girar: ["Girar PDF", "Use os botões de cada miniatura ou gire o documento inteiro de uma vez.", "Salvar PDF girado"],
  "imagem-para-pdf": ["Imagem para PDF", "Adicione imagens que seu navegador consegue abrir e monte um PDF com uma imagem por página.", "Converter para PDF"],
  "pdf-para-jpg": ["PDF para JPG", "Selecione as páginas, escolha uma resolução e exporte como JPG ou PNG.", "Converter páginas"],
};

const $ = (id) => document.getElementById(id);
const input = $("arquivos");
const drop = $("soltar");
const grid = $("miniaturas");
const status = $("estado");
const optionsPanel = $("opcoes");
const pageControls = $("controles-paginas");
const runButton = $("executar");
const resultPanel = $("resultado");
const links = [...document.querySelectorAll(".pdf-modes a")];
const passwordDialog = $("senha");
const previewDialog = $("visualizar");
let modalPreview;
let thumbnailZoom = 1;
const instagram = /Instagram/i.test(navigator.userAgent);
const imageMode = () => mode === "imagem-para-pdf";
const multipleMode = () => mode === "juntar" || imageMode();
const canReorder = () => multipleMode() || mode === "organizar";

let mode;
let files = [];
let pages = [];
let options = {};
let activeJob;
let loading = false;
let resultUrl;
let shareFile;
let nextKey = 0;
let drag;
let previewTap;
let previewQueue = Promise.resolve();
const visible = new IntersectionObserver((records) => {
  for (const { target, isIntersecting } of records) {
    if (!isIntersecting) continue;
    visible.unobserve(target);
    const { item, source, index } = target.previewInfo;
    previewQueue = previewQueue.then(() => showPreview(target, item, source, index)).catch(() => {});
  }
}, { rootMargin: "180px" });

function message(text = "", error = false) {
  status.textContent = text;
  status.toggleAttribute("data-error", error);
}

function clearResult() {
  if (resultUrl) URL.revokeObjectURL(resultUrl);
  resultUrl = null;
  shareFile = null;
  resultPanel.hidden = true;
  $("baixar").removeAttribute("href");
  $("abrir-resultado").removeAttribute("href");
}

function release(entry) {
  entry.closed = true;
  entry.close?.().catch(() => {});
  for (const url of entry.previews.values()) URL.revokeObjectURL(url);
  entry.previews.clear();
}

function resetPages() {
  pages = files[0]?.doc ? Array.from({ length: files[0].doc.numPages }, (_, index) => ({
    key: ++nextKey, index, rotation: 0, selected: true,
  })) : [];
}

function setMode() {
  const hash = location.hash === "#jpg-para-pdf" ? "imagem-para-pdf" : location.hash.slice(1);
  const next = Object.prototype.hasOwnProperty.call(tools, hash) ? hash : "juntar";
  if (next === mode) return;
  if (loading || activeJob) {
    history.replaceState(null, "", "#" + mode);
    message("Aguarde o processamento ou cancele para mudar de ferramenta.");
    return;
  }
  const switchingImageType = mode && (mode === "imagem-para-pdf") !== (next === "imagem-para-pdf");
  mode = next;
  if (switchingImageType || (!multipleMode() && files.length > 1)) {
    for (const entry of files) release(entry);
    files = [];
  }
  resetPages();
  const [title, description, cta] = tools[mode];
  $("modo-titulo").textContent = title;
  $("modo-descricao").textContent = description;
  runButton.textContent = cta;
  links.forEach((link) => {
    if (link.hash === "#" + mode) link.setAttribute("aria-current", "true");
    else link.removeAttribute("aria-current");
  });
  input.accept = imageMode() ? "image/*,.avif,.heic,.heif,.webp,.svg,.bmp,.tiff" : "application/pdf,.pdf";
  input.multiple = multipleMode();
  clearResult();
  renderOptions();
  renderItems();
  message();
}

function field(name, label, type, config) {
  const wrapper = document.createElement("label");
  wrapper.append(label);
  const element = document.createElement(type === "select" ? "select" : "input");
  element.name = name;
  if (type === "select") {
    for (const [value, text] of config) element.add(new Option(text, value));
    options[name] = config[0][0];
  } else {
    element.type = type;
    Object.assign(element, config);
    options[name] = type === "checkbox" ? element.checked : element.value;
  }
  wrapper.append(element);
  optionsPanel.append(wrapper);
  return wrapper;
}

function renderOptions() {
  options = {};
  optionsPanel.replaceChildren();
  if (mode === "dividir") {
    field("split", "Forma de divisão", "select", [["picked", "Páginas marcadas (um PDF por página)"], ["single", "Todas as páginas (um PDF por página)"], ["ranges", "Intervalos (um PDF por grupo)"], ["blocks", "Blocos com N páginas"]]);
    field("ranges", "Intervalos de páginas", "text", { value: "", placeholder: "Ex.: 1-3, 5, 8-", inputMode: "text" });
    field("block", "Páginas por arquivo", "number", { value: "2", min: "1", step: "1", inputMode: "numeric" });
  }
  if (mode === "comprimir") {
    field("compress", "Modo de compressão", "select", [["level", "Por nível"], ["target", "Tamanho alvo"]]);
    field("level", "Nível", "select", [["medium", "Recomendado"], ["light", "Leve"], ["strong", "Forte"]]);
    field("target", "Tamanho alvo (MB)", "text", { value: "0,3", inputMode: "decimal" });
    field("flatten", "Permitir transformar páginas em imagens", "checkbox", {});
  }
  if (imageMode()) {
    field("paper", "Tamanho do papel", "select", [["a4", "A4"], ["letter", "Carta"], ["image", "Ajustar à imagem"]]);
    field("orientation", "Orientação", "select", [["auto", "Automática"], ["portrait", "Retrato"], ["landscape", "Paisagem"]]);
    field("margin", "Margens", "select", [["0", "Nenhuma"], ["20", "Pequena"], ["40", "Grande"]]);
    field("quality", "Qualidade", "select", [["original", "Original"], ["small", "Arquivo menor"]]);
  }
  if (mode === "pdf-para-jpg") {
    field("format", "Formato", "select", [["jpg", "JPG"], ["png", "PNG"]]);
    field("dpi", "Resolução", "select", [["150", "Padrão · 150 dpi"], ["72", "Tela · 72 dpi"], ["300", "Alta · 300 dpi"]]);
    field("ranges", "Selecionar por intervalo", "text", { placeholder: "Ex.: 1-3, 5", inputMode: "text" });
  }
  const note = document.createElement("p");
  note.className = "pdf-note";
  optionsPanel.append(note);
  if (mode === "comprimir") {
    note.id = "aviso-compressao";
    optionsPanel.querySelector("[name=flatten]").setAttribute("aria-describedby", note.id);
  }
  syncOptions();
}

function syncOptions() {
  const show = (name, condition) => {
    const control = optionsPanel.querySelector("[name=" + name + "]");
    control.closest("label").hidden = !condition;
  };
  if (mode === "dividir") {
    show("ranges", options.split === "ranges");
    show("block", options.split === "blocks");
  }
  if (mode === "comprimir") {
    show("level", options.compress === "level");
    show("target", options.compress === "target");
  }
  if (imageMode()) show("orientation", options.paper !== "image");
  const note = optionsPanel.querySelector(".pdf-note");
  note.textContent = mode === "comprimir"
    ? "Transformar páginas em imagens pode reduzir bastante o arquivo. Se essa versão for usada, você perde a seleção e a busca de texto, os links clicáveis e os campos interativos."
    : "";
  if (mode === "dividir") {
    note.textContent = {
      picked: "Use a caixa de seleção abaixo de cada miniatura. Vários PDFs são baixados em um ZIP.",
      single: "Todas as páginas saem separadas. Se houver mais de um PDF, o download vem em ZIP.",
      ranges: "Separe os grupos com vírgulas. 1-3, 5 gera dois PDFs: um com as páginas 1 a 3 juntas e outro só com a página 5.",
      blocks: "Por exemplo, 5 páginas em blocos de 2 geram três PDFs com 2, 2 e 1 página.",
    }[options.split];
  }
  note.hidden = !note.textContent;
  optionsPanel.hidden = !files.length || !optionsPanel.querySelector("label");
}

optionsPanel.addEventListener("input", (event) => {
  const element = event.target;
  options[element.name] = element.type === "checkbox" ? element.checked : element.value;
  clearResult();
  message();
  syncOptions();
  if (mode === "pdf-para-jpg" && element.name === "ranges") {
    try {
      const selected = new Set(element.value.trim() ? parseGroups(element.value, pages.length).flat() : pages.map(({ index }) => index));
      for (const page of pages) page.selected = selected.has(page.index);
      element.removeAttribute("aria-invalid");
      message(selectionText());
    } catch (error) {
      element.setAttribute("aria-invalid", "true");
      message(error.message, true);
    }
    refreshPageStates();
  }
  if (mode === "dividir") {
    if (element.name === "split") renderPageControls();
    refreshPageStates();
    reportSplit();
  }
  syncControls();
});

function currentGroups() {
  if (options.split === "picked") return pages.filter((page) => page.selected).map(({ index }) => [index]);
  return splitGroups(options.split, options.ranges, options.block, pages.length);
}

function reportSplit() {
  try {
    const count = currentGroups().length;
    message(!count ? "Marque pelo menos uma página." : count === 1
      ? "O download terá 1 PDF." : "O download terá " + count + " PDFs em um ZIP.");
  } catch (error) {
    message(error.message, true);
  }
}

function choiceLabel() {
  if (mode === "remover") return "Remover";
  if (mode === "pdf-para-jpg" || (mode === "dividir" && options.split === "picked")) return "Exportar";
  return null;
}

function fileLabel(entry) {
  return entry.file.name;
}

function thumbButton(label, action, mark, disabled = false) {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = mark;
  button.title = label;
  button.setAttribute("aria-label", label);
  button.dataset.action = action;
  button.disabled = disabled;
  return button;
}

function renderItems(focus) {
  visible.disconnect();
  grid.replaceChildren();
  const items = multipleMode() ? files : pages;
  const previews = items;
  const fragment = document.createDocumentFragment();
  for (const [position, item] of previews.entries()) {
    const isFile = multipleMode();
    const source = isFile ? item : files[0];
    const index = isFile ? 0 : item.index;
    const title = isFile ? fileLabel(item) : "Página " + (index + 1);
    const card = document.createElement("li");
    card.className = "pdf-item";
    card.classList.toggle("is-movable", canReorder());
    card.dataset.key = item.key;
    const box = thumbButton("Ampliar " + title, "preview", "");
    box.className = "pdf-preview";
    box.previewInfo = { item, source, index };
    const placeholder = document.createElement("span");
    placeholder.textContent = "Prévia";
    box.append(placeholder);
    const heading = document.createElement("strong");
    heading.textContent = title;
    heading.className = "pdf-item-title";
    const detail = document.createElement("small");
    detail.className = "pdf-item-detail";
    if (isFile) detail.textContent = source.doc
      ? source.doc.numPages + (source.doc.numPages === 1 ? " página" : " páginas")
      : source.dimensions;
    card.append(box, heading, detail);

    if (!isFile) {
      const selection = document.createElement("label");
      selection.className = "pdf-item-choice";
      const check = document.createElement("input");
      check.type = "checkbox";
      check.dataset.action = "select";
      selection.append(check, document.createElement("span"));
      card.append(selection);
    }

    const actions = document.createElement("div");
    actions.className = "pdf-item-controls";
    if (canReorder()) {
      actions.append(thumbButton("Mover " + title + " para antes", "before", "←", position === 0),
        thumbButton("Mover " + title + " para depois", "after", "→", position === previews.length - 1));
    }
    if (canReorder()) {
      const remove = thumbButton("Remover " + title, "remove", "", !isFile && previews.length === 1);
      remove.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M9 6V3h6v3M5 6l1 14h12l1-14M10 10v6m4-6v6"/></svg>';
      actions.append(remove);
    }
    if (mode === "organizar" || mode === "girar") {
      actions.append(thumbButton("Girar " + title + " à esquerda", "left", "↶"),
        thumbButton("Girar " + title + " à direita", "right", "↷"));
    }
    if (actions.childElementCount) card.append(actions);
    fragment.append(card);
  }
  grid.append(fragment);
  grid.hidden = !grid.childElementCount;
  $("zoom-controles").hidden = grid.hidden;
  syncStrip();
  grid.querySelectorAll(".pdf-preview").forEach((item) => {
    if (item.previewInfo.source.previews.has(item.previewInfo.index)) {
      const { item: entry, source, index } = item.previewInfo;
      void showPreview(item, entry, source, index);
    } else {
      visible.observe(item);
    }
  });
  const sourceLabel = $("arquivo-atual");
  sourceLabel.hidden = multipleMode() || !files.length;
  sourceLabel.textContent = sourceLabel.hidden ? "" : files[0].file.name + " · " +
    files[0].doc.numPages + (files[0].doc.numPages === 1 ? " página" : " páginas");
  renderPageControls();
  refreshPageStates();
  syncControls();
  if (focus) {
    const card = grid.querySelector('[data-key="' + focus.key + '"]');
    card?.scrollIntoView({ block: "nearest", inline: "nearest" });
    const control = card?.querySelector('[data-action="' + focus.action + '"]:not(:disabled)') ??
      card?.querySelector("button:not(:disabled)") ?? runButton;
    control.focus({ preventScroll: true });
  }
}

async function showPreview(target, item, source, index) {
  if (!target.isConnected || source.closed) return;
  let url = source.previews.get(index);
  if (!url) {
    let canvas;
    try {
      ({ canvas } = await canvasPage(source.doc, index, { maxSide: 210 }));
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", .82));
      if (!blob || source.closed) return;
      url = URL.createObjectURL(blob);
      source.previews.set(index, url);
    } catch {
      target.querySelector("span").textContent = "Prévia indisponível";
      return;
    } finally {
      if (canvas) canvas.width = canvas.height = 0;
    }
  }
  if (!target.isConnected) return;
  const image = new Image();
  image.alt = "";
  image.draggable = false;
  image.src = url;
  image.style.transform = "rotate(" + (item.rotation || 0) + "deg)";
  target.append(image);
}

function refreshPageStates() {
  let assigned = new Map();
  if (mode === "dividir" && pages.length) {
    try {
      currentGroups().forEach((group, groupIndex) => group.forEach((page) => {
        const indexes = assigned.get(page) ?? [];
        indexes.push(groupIndex + 1);
        assigned.set(page, indexes);
      }));
    } catch { assigned = new Map(); }
  }
  for (const card of grid.children) {
    const box = card.querySelector(".pdf-preview");
    const item = box.previewInfo.item;
    const rotation = item.rotation || 0;
    box.classList.toggle("is-vertical", rotation % 180 !== 0);
    const image = box.querySelector("img");
    if (image) image.style.transform = "rotate(" + rotation + "deg)";
    const choice = card.querySelector(".pdf-item-choice");
    const label = choiceLabel();
    const removing = mode === "remover";
    if (choice) {
      choice.hidden = !label;
      if (label) {
        const check = choice.querySelector("input");
        check.checked = removing ? !item.selected : item.selected;
        check.setAttribute("aria-label", label + " página " + (item.index + 1));
        choice.querySelector("span").textContent = label;
      }
    }
    card.classList.toggle("is-picked", Boolean(label) && (removing ? !item.selected : item.selected));
    if (mode === "pdf-para-jpg" || removing) {
      card.classList.toggle("is-muted", !item.selected);
      card.querySelector(".pdf-item-detail").textContent = removing ? (item.selected ? "Será mantida" : "Será removida") : (item.selected ? "Selecionada" : "Fora da seleção");
    } else if (mode === "dividir") {
      const groups = assigned.get(item.index);
      card.classList.toggle("is-muted", !groups);
      card.querySelector(".pdf-item-detail").textContent = groups ? "Saída " + groups.join(", ") : "Fora da divisão";
    } else if (mode === "organizar" || mode === "girar") {
      card.querySelector(".pdf-item-detail").textContent = rotation ? "Giro de " + rotation + "°" : "";
    }
  }
}

function button(label, callback) {
  const control = document.createElement("button");
  control.type = "button";
  control.className = "pill-btn";
  control.textContent = label;
  control.addEventListener("click", callback);
  return control;
}

function rotate(item, delta) {
  item.rotation = rotateAngle(item.rotation + delta);
}

function selectionText() {
  const count = pages.filter((page) => page.selected).length;
  return count + (count === 1 ? " página selecionada." : " páginas selecionadas.");
}

function resetRangeField() {
  const field = optionsPanel.querySelector("[name=ranges]");
  field.value = "";
  field.removeAttribute("aria-invalid");
  options.ranges = "";
}

function renderPageControls() {
  pageControls.replaceChildren();
  if (files.length && (mode === "organizar" || mode === "girar")) {
    for (const [label, delta] of [["Girar tudo à esquerda", -90], ["Girar tudo à direita", 90]]) {
      pageControls.append(button(label, () => {
        pages.forEach((page) => rotate(page, delta));
        clearResult();
        refreshPageStates();
        message("Rotação aplicada a " + pages.length + " páginas.");
      }));
    }
  }
  if (files.length && (mode === "pdf-para-jpg" || (mode === "dividir" && options.split === "picked"))) {
    for (const [label, selected] of [["Marcar todas", true], ["Desmarcar todas", false]]) {
      pageControls.append(button(label, () => {
        pages.forEach((page) => { page.selected = selected; });
        if (mode === "pdf-para-jpg") resetRangeField();
        clearResult();
        refreshPageStates();
        syncControls();
        if (mode === "dividir") reportSplit();
        else message(selectionText());
      }));
    }
  }
  if (files.length && mode === "remover") {
    pageControls.append(button("Desmarcar remoções", () => {
      pages.forEach((page) => { page.selected = true; });
      clearResult();
      refreshPageStates();
      syncControls();
      message("Nenhuma página marcada para remoção.");
    }));
  }
  pageControls.hidden = !pageControls.childElementCount;
}

function syncControls() {
  const busy = loading || Boolean(activeJob);
  input.disabled = busy;
  grid.inert = busy;
  optionsPanel.inert = busy;
  pageControls.inert = busy;
  $("limpar").hidden = !files.length || busy;
  $("cancelar").hidden = !activeJob;
  $("progresso").hidden = !activeJob;
  let ready = files.length >= (mode === "juntar" ? 2 : 1);
  if (mode === "pdf-para-jpg") ready &&= pages.some((page) => page.selected) && !optionsPanel.querySelector("[aria-invalid=true]");
  if (ready && mode === "dividir") {
    try { ready = currentGroups().length > 0; } catch { ready = false; }
  }
  if (mode === "remover") ready &&= pages.some((page) => page.selected) && pages.some((page) => !page.selected);
  runButton.disabled = busy || !ready;
  drop.classList.toggle("is-busy", busy);
  $("selecionar").textContent = !files.length ? imageMode() ? "Escolher imagens" : multipleMode() ? "Escolher PDFs" : "Escolher PDF"
    : imageMode() ? "Adicionar imagens" : multipleMode() ? "Adicionar PDFs" : "Trocar PDF";
  syncOptions();
}

function askPassword(name, retry) {
  if (typeof passwordDialog.showModal !== "function") {
    return Promise.resolve(window.prompt(retry ? "Senha incorreta. Digite a senha do PDF." : "Digite a senha de " + name));
  }
  $("arquivo-protegido").textContent = retry ? "Senha incorreta para " + name + ". Tente novamente." : name;
  const field = $("senha-valor");
  field.value = "";
  passwordDialog.returnValue = "cancelar";
  passwordDialog.showModal();
  field.focus();
  return new Promise((resolve) => passwordDialog.addEventListener("close", () => {
    const value = passwordDialog.returnValue === "abrir" ? field.value : null;
    field.value = "";
    resolve(value);
  }, { once: true }));
}

async function receive(selection) {
  if (loading || activeJob || !selection.length) return;
  loading = true;
  syncControls();
  clearResult();
  const errors = [];
  for (const file of multipleMode() ? selection : selection.slice(0, 1)) {
    message("Lendo " + file.name + "…");
    try {
      const previews = new Map();
      let entry;
      if (imageMode()) {
        const { blob, width, height } = await imagePreview(file);
        previews.set(0, URL.createObjectURL(blob));
        entry = { file, dimensions: width + " × " + height + " px" };
      } else {
        entry = await openPdf(file, askPassword);
        if (entry.doc.numPages < 1) {
          await entry.close();
          throw new Error(file.name + " não tem páginas.");
        }
      }
      if (!multipleMode()) {
        for (const previous of files) release(previous);
        files = [];
      }
      files.push({ ...entry, key: ++nextKey, previews });
    } catch (error) {
      if (error.name !== "AbortError") errors.push(error.message);
    }
  }
  loading = false;
  if (!multipleMode()) {
    resetPages();
    if (mode === "dividir") {
      options.ranges = "";
      optionsPanel.querySelector("[name=ranges]").value = "";
    }
    if (mode === "pdf-para-jpg") resetRangeField();
  }
  renderItems();
  const count = multipleMode() ? files.length : pages.length;
  if (mode === "dividir" && !errors.length && count && options.split !== "ranges") {
    reportSplit();
    return;
  }
  message(errors.length ? errors.join(" ") : count ? (multipleMode()
    ? count + (count === 1 ? " arquivo adicionado." : " arquivos na seleção.")
    : count + (count === 1 ? " página carregada." : " páginas carregadas.")) : "", Boolean(errors.length));
}

input.addEventListener("change", () => {
  const files = [...input.files];
  input.value = "";
  void receive(files);
});

drop.addEventListener("dragover", (event) => {
  event.preventDefault();
  if (!loading && !activeJob) drop.classList.add("is-over");
});
drop.addEventListener("dragleave", () => drop.classList.remove("is-over"));
drop.addEventListener("drop", (event) => {
  event.preventDefault();
  drop.classList.remove("is-over");
  void receive([...event.dataTransfer.files]);
});
document.addEventListener("dragover", (event) => {
  if (event.dataTransfer?.types.includes("Files")) event.preventDefault();
});
document.addEventListener("drop", (event) => {
  if (event.dataTransfer?.files.length) event.preventDefault();
});

$("limpar").addEventListener("click", () => {
  files.forEach(release);
  files = [];
  resetPages();
  clearResult();
  renderOptions();
  renderItems();
  message("Seleção limpa.");
  input.focus();
});

function move(from, to, action) {
  const list = multipleMode() ? files : pages;
  if (from === to || to < 0 || to >= list.length) return;
  const [item] = list.splice(from, 1);
  list.splice(to, 0, item);
  clearResult();
  renderItems(action && { key: item.key, action });
  message((multipleMode() ? fileLabel(item) : "Página " + (item.index + 1)) + " na posição " + (to + 1) + ".");
}

grid.addEventListener("click", (event) => {
  const control = event.target.closest("button[data-action]");
  const card = control?.closest(".pdf-item");
  if (!card || loading || activeJob) return;
  const list = multipleMode() ? files : pages;
  const item = list.find(({ key }) => key === Number(card.dataset.key));
  const index = list.indexOf(item);
  switch (control.dataset.action) {
    case "preview":
      void openPreview(control, card.querySelector(".pdf-item-title").textContent);
      break;
    case "before":
    case "after":
      move(index, index + (control.dataset.action === "before" ? -1 : 1), control.dataset.action);
      break;
    case "left":
    case "right":
      rotate(item, control.dataset.action === "left" ? -90 : 90);
      clearResult();
      refreshPageStates();
      message("Página " + (item.index + 1) + " com giro de " + item.rotation + "°.");
      break;
    case "remove":
      if (multipleMode()) release(item);
      list.splice(index, 1);
      clearResult();
      renderItems({ key: list[Math.min(index, list.length - 1)]?.key, action: "remove" });
      if (!list.length) input.focus();
      message("Item removido.");
      break;
  }
});

grid.addEventListener("change", (event) => {
  const check = event.target.closest(".pdf-item-choice input");
  if (!check || loading || activeJob) return;
  const item = pages.find(({ key }) => key === Number(check.closest(".pdf-item").dataset.key));
  if (mode === "pdf-para-jpg") resetRangeField();
  item.selected = mode === "remover" ? !check.checked : check.checked;
  clearResult();
  refreshPageStates();
  syncControls();
  if (mode === "dividir") reportSplit();
  else if (mode === "remover") {
    const count = pages.filter((page) => !page.selected).length;
    message(count === pages.length ? "Mantenha pelo menos uma página no PDF." :
      count + (count === 1 ? " página marcada para remoção." : " páginas marcadas para remoção."));
  } else message(selectionText());
});

grid.addEventListener("pointerdown", (event) => {
  const preview = event.target.closest(".pdf-preview");
  if (event.pointerType === "touch" && event.isPrimary && preview && !loading && !activeJob) {
    previewTap = { button: preview, id: event.pointerId, x: event.clientX, y: event.clientY };
  }
  const card = event.target.closest(".pdf-item.is-movable");
  if (!card || event.target.closest(".pdf-item-controls, label") ||
      !event.isPrimary || event.button !== 0 || loading || activeJob) return;
  drag = { id: event.pointerId, card, target: card, x: event.clientX, y: event.clientY, started: false };
});
document.addEventListener("pointermove", (event) => {
  if (previewTap?.id === event.pointerId &&
      Math.hypot(event.clientX - previewTap.x, event.clientY - previewTap.y) > 7) previewTap = null;
  if (!drag || event.pointerId !== drag.id) return;
  if (!drag.started && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 7) return;
  if (!drag.started) {
    drag.started = true;
    drag.card.setPointerCapture(event.pointerId);
    drag.card.classList.add("is-dragging");
  }
  const target = document.elementFromPoint(event.clientX, event.clientY)?.closest(".pdf-item");
  if (target && grid.contains(target) && target !== drag.target) {
    drag.target.classList.remove("is-target");
    drag.target = target;
    target.classList.toggle("is-target", target !== drag.card);
  }
  const bounds = grid.getBoundingClientRect();
  if (event.clientX > bounds.right - 44) grid.scrollLeft += 16;
  if (event.clientX < bounds.left + 44) grid.scrollLeft -= 16;
});
function stopDrag(event, submit) {
  if (!drag || event.pointerId !== drag.id) return;
  const { card, target, started } = drag;
  drag = null;
  card.classList.remove("is-dragging");
  target.classList.remove("is-target");
  if (submit && started) {
    const cards = [...grid.children];
    move(cards.indexOf(card), cards.indexOf(target));
  }
}
document.addEventListener("pointerup", (event) => {
  stopDrag(event, true);
  if (previewTap?.id !== event.pointerId) return;
  const { button } = previewTap;
  previewTap = null;
  if (button.isConnected && button.contains(event.target)) {
    const title = button.closest(".pdf-item").querySelector(".pdf-item-title").textContent;
    void openPreview(button, title);
  }
});
document.addEventListener("pointercancel", (event) => {
  if (previewTap?.id === event.pointerId) previewTap = null;
  stopDrag(event, false);
});
grid.addEventListener("lostpointercapture", (event) => {
  // Touch starts with implicit capture on the child. Keep dragging when capture moves to the card.
  if (event.target === drag?.card) stopDrag(event, false);
});

function syncStrip() {
  const remaining = grid.scrollWidth - grid.clientWidth;
  const before = $("miniaturas-voltar");
  const after = $("miniaturas-avancar");
  before.hidden = after.hidden = remaining < 2;
  before.disabled = grid.scrollLeft < 2;
  after.disabled = grid.scrollLeft >= remaining - 2;
}

for (const [id, direction] of [["miniaturas-voltar", -1], ["miniaturas-avancar", 1]]) {
  $(id).addEventListener("click", () => grid.scrollBy({
    left: direction * grid.clientWidth * .8,
    behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
  }));
}
grid.addEventListener("scroll", syncStrip, { passive: true });
new ResizeObserver(syncStrip).observe(grid);

$("zoom-miniaturas").addEventListener("click", () => {
  thumbnailZoom = thumbnailZoom % 3 + 1;
  grid.dataset.zoom = thumbnailZoom;
  $("zoom-nivel").textContent = thumbnailZoom + " de 3";
  syncStrip();
});

function releaseModal() {
  modalPreview?.controller.abort();
  if (modalPreview?.url) URL.revokeObjectURL(modalPreview.url);
  const canvas = $("visualizar-corpo").querySelector("canvas");
  if (canvas) canvas.width = canvas.height = 0;
  modalPreview = null;
  $("visualizar-corpo").replaceChildren();
}

async function openPreview(button, title) {
  if (previewDialog.open) return;
  const { item, source, index } = button.previewInfo;
  releaseModal();
  const state = { controller: new AbortController() };
  modalPreview = state;
  $("visualizar-titulo").textContent = title;
  const body = $("visualizar-corpo");
  body.textContent = "Carregando prévia…";
  previewDialog.showModal();
  try {
    if (source.doc) {
      const { canvas } = await canvasPage(source.doc, index, {
        maxSide: 1450, rotation: item.rotation || 0, signal: state.controller.signal,
      });
      if (modalPreview !== state) {
        canvas.width = canvas.height = 0;
        return;
      }
      canvas.setAttribute("aria-label", title);
      body.replaceChildren(canvas);
    } else {
      state.url = URL.createObjectURL(source.file);
      const image = new Image();
      image.alt = title;
      image.addEventListener("error", () => {
        if (modalPreview !== state) return;
        image.src = source.previews.get(0);
      }, { once: true });
      image.src = state.url;
      body.replaceChildren(image);
    }
  } catch {
    if (!state.controller.signal.aborted) body.textContent = "Prévia indisponível para esta página.";
  }
}

$("visualizar-fechar").addEventListener("click", () => previewDialog.close());
previewDialog.addEventListener("close", releaseModal);
previewDialog.addEventListener("click", (event) => {
  if (event.target === previewDialog) previewDialog.close();
});

function showResult(result) {
  const blob = new Blob([result.bytes], { type: result.type });
  resultUrl = URL.createObjectURL(blob);
  shareFile = new File([blob], result.name, { type: result.type });
  $("resultado-detalhe").textContent = [result.name, formatBytes(blob.size), result.note].filter(Boolean).join(" · ");
  $("baixar").href = resultUrl;
  $("baixar").download = result.name;
  $("baixar").textContent = result.type === "application/zip" ? "Baixar ZIP" : "Baixar arquivo";
  $("abrir-resultado").href = resultUrl;
  $("abrir-resultado").hidden = result.type === "application/zip";
  $("compartilhar").hidden = !(navigator.canShare?.({ files: [shareFile] }));
  $("ajuda-instagram").hidden = !instagram;
  resultPanel.hidden = false;
  $("resultado-titulo").focus();
}

$("compartilhar").addEventListener("click", async () => {
  try { await navigator.share({ files: [shareFile] }); }
  catch (error) {
    if (error.name !== "AbortError") message("O compartilhamento falhou. Use o botão de download.", true);
  }
});

runButton.addEventListener("click", async () => {
  if (runButton.disabled) return;
  activeJob = new AbortController();
  const signal = activeJob.signal;
  clearResult();
  $("progresso").removeAttribute("value");
  syncControls();
  message("Preparando o arquivo…");
  try {
    const groups = mode === "dividir" ? currentGroups() : [];
    const result = await run(mode, { files, pages, groups, options }, (done, total, step) => {
      if (signal.aborted) return;
      $("progresso").max = total;
      $("progresso").value = done;
      message(step + " · " + done + " de " + total);
    }, signal);
    signal.throwIfAborted();
    message("Arquivo pronto para baixar.");
    showResult(result);
  } catch (error) {
    const description = /encrypted|password/i.test(error.message) ? "O editor não conseguiu desbloquear este PDF." : error.message;
    message(signal.aborted ? "Processamento cancelado." : (description || "Não foi possível gerar o arquivo."), !signal.aborted);
  } finally {
    activeJob = null;
    syncControls();
  }
});

$("cancelar").addEventListener("click", () => {
  activeJob?.abort();
  message("Cancelando…");
});

window.addEventListener("hashchange", setMode);
setMode();
