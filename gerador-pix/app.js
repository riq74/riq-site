(function () {
  "use strict";

  const STORAGE_KEY = "geradorPixState";
  const MAX_LOGO_BYTES = 1_500_000;
  const DEFAULT_CITY = "BRASIL";
  const CURRENCY = "986";
  const PIX_KEY_TYPES = ["random", "phone", "email", "cpf", "cnpj"];
  const HISTORY_LIMIT = 30;

  let activeMatrix = null;
  let modalHistory = [];
  let modalFuture = [];
  let interactionBaseline = null;
  let activeLogoCategory = "all";
  let showSafeGuide = false;
  let sideRenderTimer = null;
  let modalRenderTimer = null;
  let modalPreviewVersion = 0;
  const collapsedSections = new Set(["sec-advanced"]);

  function Engine() {
    return window.PixQrEngine;
  }

  function $(selector, root = document) {
    return root.querySelector(selector);
  }

  function $all(selector, root = document) {
    return Array.from(root.querySelectorAll(selector));
  }

  function readState() {
    try {
      const raw = sessionStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function writeState(state) {
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignora erro de cota se uma imagem muito grande estiver em sessão
    }
  }

  function clearState() {
    sessionStorage.removeItem(STORAGE_KEY);
  }

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function getInputValue(id) {
    const el = document.getElementById(id);
    return el ? el.value : "";
  }

  function setText(id, value) {
    const el = document.getElementById(id);
    if (el) el.textContent = value;
  }

  function setNotice(message, tone = "") {
    const el = document.getElementById("notice");
    if (!el) return;
    el.textContent = message;
    el.dataset.visible = message ? "true" : "false";
    el.dataset.tone = tone;
  }

  function setFieldError(id, message) {
    const errorEl = document.querySelector(`[data-error-for="${id}"]`);
    const input = document.getElementById(id);
    if (errorEl) errorEl.textContent = message || "";
    if (input) input.setAttribute("aria-invalid", message ? "true" : "false");
  }

  function clearErrors() {
    $all("[data-error-for]").forEach((node) => {
      node.textContent = "";
    });
    $all("[aria-invalid='true']").forEach((node) => {
      node.setAttribute("aria-invalid", "false");
    });
    setNotice("");
  }

  /* ------------------------------------------------------------------ *
   * Sanitização e BR Code EMV (Pix Estático)
   * ------------------------------------------------------------------ */

  function stripAccents(value) {
    return String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  }

  function normalizeText(value, { allowSpaces, maxLength }) {
    const withoutAccents = stripAccents(value).toUpperCase();
    const pattern = allowSpaces ? /[^A-Z0-9 ]+/g : /[^A-Z0-9]+/g;
    const cleaned = withoutAccents.replace(pattern, allowSpaces ? " " : "");
    const compact = allowSpaces ? cleaned.replace(/\s+/g, " ").trim() : cleaned;
    return compact.slice(0, maxLength);
  }

  function sanitizeMerchantName(value) {
    return normalizeText(value, { allowSpaces: true, maxLength: 25 });
  }

  function sanitizeMerchantCity(value) {
    return normalizeText(value, { allowSpaces: true, maxLength: 15 }) || DEFAULT_CITY;
  }

  function sanitizeTxid(value) {
    return normalizeText(value, { allowSpaces: false, maxLength: 25 });
  }

  function onlyDigits(value) {
    return String(value || "").replace(/\D/g, "");
  }

  function isAllSameDigits(value) {
    return /^\d+$/.test(value) && /^([0-9])\1+$/.test(value);
  }

  function validateCpfDigits(cpf) {
    if (!/^\d{11}$/.test(cpf) || isAllSameDigits(cpf)) return false;
    let sum = 0;
    for (let i = 0; i < 9; i += 1) sum += Number(cpf[i]) * (10 - i);
    let d1 = (sum * 10) % 11;
    if (d1 === 10) d1 = 0;
    if (d1 !== Number(cpf[9])) return false;

    sum = 0;
    for (let i = 0; i < 10; i += 1) sum += Number(cpf[i]) * (11 - i);
    let d2 = (sum * 10) % 11;
    if (d2 === 10) d2 = 0;
    return d2 === Number(cpf[10]);
  }

  function validateCnpjDigits(cnpj) {
    if (!/^\d{14}$/.test(cnpj) || isAllSameDigits(cnpj)) return false;
    const w1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const w2 = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    let sum = 0;
    for (let i = 0; i < 12; i += 1) sum += Number(cnpj[i]) * w1[i];
    const d1 = sum % 11 < 2 ? 0 : 11 - (sum % 11);
    if (d1 !== Number(cnpj[12])) return false;

    sum = 0;
    for (let i = 0; i < 13; i += 1) sum += Number(cnpj[i]) * w2[i];
    const d2 = sum % 11 < 2 ? 0 : 11 - (sum % 11);
    return d2 === Number(cnpj[13]);
  }

  function normalizePixKey(type, value) {
    const raw = String(value || "");
    switch (type) {
      case "phone": {
        let digits = onlyDigits(raw);
        if (!digits) return "";
        if (digits.startsWith("55") && digits.length > 11) digits = digits.slice(2);
        return `+55${digits}`;
      }
      case "cpf":
        return onlyDigits(raw).slice(0, 11);
      case "cnpj":
        return onlyDigits(raw).slice(0, 14);
      case "email":
        return raw.trim().toLowerCase();
      case "random":
      default:
        return raw.trim();
    }
  }

  function getPixKeyDisplayValue(type, value) {
    const raw = String(value || "");
    switch (type) {
      case "phone": {
        let digits = onlyDigits(raw);
        if (digits.startsWith("55") && digits.length > 11) digits = digits.slice(2);
        return digits.slice(0, 11);
      }
      case "cpf":
        return onlyDigits(raw).slice(0, 11);
      case "cnpj":
        return onlyDigits(raw).slice(0, 14);
      case "email":
        return raw.trim().toLowerCase();
      default:
        return raw.trim();
    }
  }

  function validatePixKey(type, normalizedValue) {
    const value = String(normalizedValue || "");
    if (!type) return "Selecione o tipo da chave Pix.";

    switch (type) {
      case "phone":
        if (!/^\+55\d{11}$/.test(value)) {
          return "Telefone inválido. Informe DDD + número de celular. Ex: (11) 98888-7777.";
        }
        return null;
      case "cpf":
        if (!validateCpfDigits(value)) return "CPF inválido. Confira os 11 dígitos.";
        return null;
      case "cnpj":
        if (!validateCnpjDigits(value)) return "CNPJ inválido. Confira os 14 dígitos.";
        return null;
      case "email":
        if (value.length > 77 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
          return "E-mail inválido. Informe um endereço como nome@email.com.";
        }
        return null;
      case "random":
        if (!/^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(value)) {
          return "Chave aleatória inválida. Informe no formato UUID completo.";
        }
        return null;
      default:
        return "Selecione o tipo da chave Pix.";
    }
  }

  function getPixKeyPlaceholder(type) {
    switch (type) {
      case "phone":
        return "(11) 98822-9911";
      case "email":
        return "nome@email.com";
      case "cpf":
        return "123.456.789-09";
      case "cnpj":
        return "12.345.678/0001-95";
      case "random":
        return "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx";
      default:
        return "Selecione o tipo da chave Pix";
    }
  }

  function getPixKeyInputMode(type) {
    if (type === "phone" || type === "cpf" || type === "cnpj") return "numeric";
    if (type === "email") return "email";
    return "text";
  }

  function getPixKeyTypeLabel(type) {
    switch (type) {
      case "phone":
        return "Telefone";
      case "email":
        return "E-mail";
      case "cpf":
        return "CPF";
      case "cnpj":
        return "CNPJ";
      case "random":
        return "Chave aleatória";
      default:
        return "Chave Pix";
    }
  }

  function parseCurrency(value) {
    const raw = String(value || "").trim();
    if (!raw) return null;
    const normalized = raw.replace(/\s/g, "").replace(/R\$/gi, "").replace(/\./g, "").replace(",", ".");
    if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return Number.NaN;
    return Number(normalized);
  }

  function formatCurrency(value) {
    return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value);
  }

  function tlv(id, value) {
    const payloadValue = String(value);
    const length = payloadValue.length;
    if (length > 99) throw new Error(`Campo ${id} excede o limite permitido do BR Code.`);
    return `${id}${String(length).padStart(2, "0")}${payloadValue}`;
  }

  function crc16Emv(input) {
    let crc = 0xffff;
    for (let i = 0; i < input.length; i += 1) {
      crc ^= input.charCodeAt(i) << 8;
      for (let bit = 0; bit < 8; bit += 1) {
        crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
      }
    }
    return crc.toString(16).toUpperCase().padStart(4, "0");
  }

  function buildPixPayload(state) {
    const keyType = state.pixKeyType || "";
    const key = normalizePixKey(keyType, state.pixKeyNormalized || state.chavePix || "");
    const name = sanitizeMerchantName(state.nomeRecebedor);
    const city = sanitizeMerchantCity(state.cidadeRecebedor);
    const txid = sanitizeTxid(state.txid) || "***";

    if (!keyType) throw new Error("Selecione o tipo da chave Pix.");
    const keyError = validatePixKey(keyType, key);
    if (keyError) throw new Error(keyError);
    if (!name) throw new Error("Informe o nome do recebedor.");

    const merchantAccountInfo = tlv("00", "BR.GOV.BCB.PIX") + tlv("01", key);
    let payload = tlv("00", "01") + tlv("26", merchantAccountInfo) + tlv("52", "0000") + tlv("53", CURRENCY);

    if (state.valorFixo) {
      if (!Number.isFinite(state.valorNumerico) || state.valorNumerico <= 0) {
        throw new Error("Informe um valor válido maior que zero.");
      }
      payload += tlv("54", state.valorFormatado);
    }

    payload += tlv("58", "BR");
    payload += tlv("59", name);
    payload += tlv("60", city);
    if (txid) payload += tlv("62", tlv("05", txid));

    const withCrc = `${payload}6304`;
    const crc = crc16Emv(withCrc);
    return {
      payload: `${withCrc}${crc}`,
      payloadWithoutCrc: withCrc,
      merchantName: name,
      merchantCity: city,
      txid: txid || "***",
      chavePix: key,
      pixKeyType: keyType,
      pixKeyNormalized: key,
    };
  }

  /* ------------------------------------------------------------------ *
   * Estado do formulário + Prévia lateral
   * ------------------------------------------------------------------ */

  function getPixKeyTypeButtons() {
    return $all("[data-pix-type]");
  }

  function getSelectedPixKeyType() {
    const active = getPixKeyTypeButtons().find((b) => b.classList.contains("is-active"));
    if (active) return active.dataset.pixType || "";
    return (readState() || {}).pixKeyType || "";
  }

  function setSelectedPixKeyType(type, { keepValue = false } = {}) {
    const normalizedType = PIX_KEY_TYPES.includes(type) ? type : "";
    const input = $("#chave_pix");

    getPixKeyTypeButtons().forEach((button) => {
      const isActive = button.dataset.pixType === normalizedType;
      button.classList.toggle("is-active", isActive);
      button.setAttribute("aria-selected", String(isActive));
      button.setAttribute("aria-pressed", String(isActive));
      button.tabIndex = isActive ? 0 : -1;
    });

    if (input) {
      input.placeholder = getPixKeyPlaceholder(normalizedType);
      input.inputMode = getPixKeyInputMode(normalizedType);
      if (!keepValue) input.value = "";
      input.setAttribute("aria-invalid", "false");
    }

    const hint = $("#pix_key_hint");
    if (hint) {
      hint.textContent = normalizedType
        ? `Tipo selecionado: ${getPixKeyTypeLabel(normalizedType)}. Digite a chave e saia do campo para validar.`
        : "Escolha o tipo de chave Pix para liberar a validação.";
    }

    setFieldError("pix_key_type", normalizedType ? "" : "Selecione o tipo da chave Pix.");

    const current = readState() || {};
    current.pixKeyType = normalizedType;
    current.pixKeyNormalized = keepValue ? current.pixKeyNormalized || "" : "";
    current.pixKeyInput = keepValue ? current.pixKeyInput || "" : "";
    if (!keepValue) current.chavePix = "";
    writeState(current);
  }

  function normalizeCurrentPixKey() {
    const type = getSelectedPixKeyType();
    const input = $("#chave_pix");

    if (!type) {
      setFieldError("pix_key_type", "Selecione o tipo da chave Pix.");
      updateGenerateButtonState();
      return { valid: false, normalizedValue: "", type: "", error: "Selecione o tipo da chave Pix." };
    }

    const rawValue = input ? input.value : "";
    const normalizedValue = normalizePixKey(type, rawValue);
    const displayValue = getPixKeyDisplayValue(type, rawValue || normalizedValue);
    const error = validatePixKey(type, normalizedValue);

    if (error) {
      setFieldError("chave_pix", error);
      if (input) input.setAttribute("aria-invalid", "true");
      updateGenerateButtonState();
      return { valid: false, normalizedValue, type, error };
    }

    if (input) {
      input.value = displayValue;
      input.setAttribute("aria-invalid", "false");
    }
    setFieldError("chave_pix", "");

    const current = readState() || {};
    current.pixKeyType = type;
    current.pixKeyInput = displayValue;
    current.pixKeyNormalized = normalizedValue;
    writeState(current);
    updateGenerateButtonState();
    return { valid: true, normalizedValue, type, error: null };
  }

  function updateGenerateButtonState() {
    const button = $("#generate_qr");
    if (!button) return;

    const type = getSelectedPixKeyType();
    const name = sanitizeMerchantName(getInputValue("nome_recebedor"));
    const input = $("#chave_pix");
    const normalizedKey = type && input ? normalizePixKey(type, input.value) : "";
    const keyError = type ? validatePixKey(type, normalizedKey) : "Selecione o tipo da chave Pix.";

    let valueError = null;
    const mode = (readState() || {}).valorMode || ($("#mode_free")?.classList.contains("is-active") ? "free" : "fixed");
    if (mode !== "free") {
      const rawValue = getInputValue("valor_pix");
      if (rawValue.trim()) {
        const numeric = parseCurrency(rawValue);
        if (!Number.isFinite(numeric) || numeric <= 0) {
          valueError = "Digite um valor válido maior que zero.";
        }
      }
    }

    button.disabled = !type || Boolean(keyError) || !name || Boolean(valueError);
  }

  function getActiveQrStyle(state) {
    const eng = Engine();
    const base = eng ? eng.normalizeState(state?.qrStyle) : {};
    return base;
  }

  function invalidateGeneratedPreview() {
    const current = readState();
    if (!current?.payload) return;
    delete current.payload;
    delete current.payloadWithoutCrc;
    delete current.merchantName;
    writeState(current);
    showEmptySidePreview();
    setNotice("Os dados da cobrança mudaram. Clique em Gerar QR Code para atualizar a prévia.", "warning");
  }

  function syncDraft(extra = {}, { preserveGenerated = false } = {}) {
    if (!preserveGenerated) invalidateGeneratedPreview();
    const current = readState() || {};
    const draft = {
      ...current,
      ...extra,
      pixKeyType: getSelectedPixKeyType(),
      chavePix: getInputValue("chave_pix"),
      pixKeyInput: getInputValue("chave_pix"),
      pixKeyNormalized: Object.prototype.hasOwnProperty.call(extra, "pixKeyNormalized")
        ? extra.pixKeyNormalized
        : current.pixKeyNormalized || "",
      nomeRecebedor: getInputValue("nome_recebedor"),
      cidadeRecebedor: getInputValue("cidade_recebedor"),
      valor: getInputValue("valor_pix"),
      txid: getInputValue("txid_pix"),
      qrStyle: extra.qrStyle || current.qrStyle || Engine().createDefaultState(),
    };
    writeState(draft);
  }

  function showEmptySidePreview() {
    const empty = $("#preview_empty");
    const ready = $("#preview_ready");
    if (empty) empty.hidden = false;
    if (ready) ready.hidden = true;
    setText("preview_eyebrow", "2. Prévia ao lado");
    setText("preview_title", "Seu QR Code");
    if ($("#qr_container")) $("#qr_container").replaceChildren();
    activeMatrix = null;
  }

  async function renderSideQRCode(state) {
    const container = $("#qr_container");
    if (!container || !state?.payload || !Engine()) return;

    const qrStyle = getActiveQrStyle(state);
    let canvas = container.querySelector("canvas");
    if (!canvas) {
      container.replaceChildren();
      canvas = document.createElement("canvas");
      canvas.setAttribute("aria-label", "QR Code Pix gerado");
      container.appendChild(canvas);
    }

    const stage = $("#side_qr_stage");
    if (stage) stage.classList.toggle("is-transparent", Boolean(qrStyle.backgroundTransparent));

    const result = await Engine().renderToCanvas(canvas, state.payload, qrStyle, { width: 520 });
    if (result) activeMatrix = result.matrix;
  }

  function showGeneratedWorkspace(state) {
    const empty = $("#preview_empty");
    const ready = $("#preview_ready");
    if (empty) empty.hidden = true;
    if (ready) ready.hidden = false;
    setText("preview_eyebrow", "Pix pronto");
    setText("preview_title", "Prévia do QR Code");
    setText("result_name", state.merchantName || sanitizeMerchantName(state.nomeRecebedor || ""));
    setText("result_value", state.valorFixo ? formatCurrency(state.valorNumerico) : "Valor livre");
    setText("payload_text", state.payload);
    setText("payload_length", `${state.payload.length} caracteres`);
    if ($("#download_format")) {
      $("#download_format").value = getActiveQrStyle(state).exportFormat || "png";
    }
    renderSideQRCode(state);
  }

  function setMode(mode) {
    const previousMode = (readState() || {}).valorMode;
    if (previousMode && previousMode !== mode) invalidateGeneratedPreview();
    const modeFixed = mode === "fixed";
    const fixedButton = $("#mode_fixed");
    const freeButton = $("#mode_free");
    const valueField = $("#valor_pix");
    const valueRow = $("#valor_row");

    if (fixedButton) fixedButton.classList.toggle("is-active", modeFixed);
    if (freeButton) freeButton.classList.toggle("is-active", !modeFixed);
    if (valueField) valueField.disabled = !modeFixed;
    if (valueRow) valueRow.classList.toggle("is-hidden", !modeFixed);
    if (!modeFixed && valueField) valueField.value = "";

    const current = readState() || {};
    current.valorMode = modeFixed ? "fixed" : "free";
    if (!modeFixed) current.valor = "";
    writeState(current);
    updateGenerateButtonState();
  }

  async function handleGenerate(event) {
    event.preventDefault();
    clearErrors();

    const currentType = getSelectedPixKeyType();
    if (!currentType) {
      setFieldError("pix_key_type", "Selecione o tipo da chave Pix.");
      setNotice("Selecione o tipo da chave Pix antes de gerar o QR Code.", "error");
      return;
    }

    const normalizedKeyResult = normalizeCurrentPixKey();
    if (!normalizedKeyResult.valid) {
      setNotice(normalizedKeyResult.error || "Revise a chave Pix antes de continuar.", "error");
      return;
    }

    const rawState = readState() || {};
    const mode = rawState.valorMode || ($("#mode_free")?.classList.contains("is-active") ? "free" : "fixed");
    const valorTexto = getInputValue("valor_pix");
    const valorNumerico = parseCurrency(valorTexto);
    const nomeRecebedor = getInputValue("nome_recebedor");
    const cidadeRecebedor = getInputValue("cidade_recebedor");
    const txidSanitized = sanitizeTxid(getInputValue("txid_pix"));
    const qrStyle = getActiveQrStyle(rawState);

    if (!sanitizeMerchantName(nomeRecebedor)) {
      setFieldError("nome_recebedor", "Informe o nome do recebedor.");
      setNotice("Informe o nome do recebedor.", "error");
      return;
    }

    if (mode === "fixed" && valorTexto.trim()) {
      if (!Number.isFinite(valorNumerico) || valorNumerico <= 0) {
        setFieldError("valor_pix", "Digite um valor válido maior que zero.");
        setNotice("Digite um valor válido maior que zero.", "error");
        return;
      }
    }

    try {
      const payloadData = buildPixPayload({
        pixKeyType: currentType,
        chavePix: normalizedKeyResult.normalizedValue,
        pixKeyNormalized: normalizedKeyResult.normalizedValue,
        nomeRecebedor,
        cidadeRecebedor,
        txid: txidSanitized || "***",
        valorFixo: mode === "fixed" && valorTexto.trim() !== "",
        valorNumerico,
        valorFormatado: Number.isFinite(valorNumerico) ? valorNumerico.toFixed(2) : "",
      });

      const nextState = {
        ...rawState,
        pixKeyType: currentType,
        chavePix: payloadData.chavePix,
        pixKeyInput: getInputValue("chave_pix"),
        pixKeyNormalized: payloadData.pixKeyNormalized,
        nomeRecebedor,
        cidadeRecebedor,
        merchantCity: payloadData.merchantCity,
        valor: valorTexto,
        txid: payloadData.txid,
        valorMode: mode,
        valorFixo: mode === "fixed" && valorTexto.trim() !== "",
        valorNumerico,
        valorFormatado: Number.isFinite(valorNumerico) ? valorNumerico.toFixed(2) : "",
        payload: payloadData.payload,
        payloadWithoutCrc: payloadData.payloadWithoutCrc,
        merchantName: payloadData.merchantName,
        qrStyle,
        generatedAt: new Date().toISOString(),
        appVersion: "2.0",
      };

      writeState(nextState);
      showGeneratedWorkspace(nextState);
      setNotice("");
    } catch (error) {
      setNotice(error.message || "Não foi possível gerar o QR Code.", "error");
    }
  }

  /* ------------------------------------------------------------------ *
   * Utilitários de imagem, cópia e plaquinha Pix
   * ------------------------------------------------------------------ */

  function fileToDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ""));
      reader.onerror = () => reject(new Error("Não foi possível ler a imagem enviada."));
      reader.readAsDataURL(file);
    });
  }

  async function prepareImageFile(file) {
    const url = URL.createObjectURL(file);
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      if (file.size <= MAX_LOGO_BYTES) return await fileToDataUrl(file);
      const scale = Math.min(1, 1400 / Math.max(image.naturalWidth, image.naturalHeight));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      const ctx = canvas.getContext("2d");
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      for (const quality of [0.86, 0.72, 0.56]) {
        const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/webp", quality));
        if (blob && blob.size <= MAX_LOGO_BYTES) return await fileToDataUrl(blob);
      }
      return canvas.toDataURL("image/jpeg", 0.75);
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  function handleCopyText(text, statusSelector) {
    const success = () => {
      if (!statusSelector) return;
      const status = document.querySelector(statusSelector);
      if (status) {
        status.textContent = "Copiado para a área de transferência.";
        status.dataset.tone = "success";
      }
    };

    const fallback = () => {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "true");
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
      success();
    };

    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      return navigator.clipboard.writeText(text).then(success, fallback);
    }
    fallback();
    return Promise.resolve();
  }

  async function printPixPlaque() {
    const state = readState();
    if (!state?.payload || !Engine()) return;
    const canvas = document.createElement("canvas");
    await Engine().renderToCanvas(canvas, state.payload, getActiveQrStyle(state), { width: 900 });
    const imgUrl = canvas.toDataURL("image/png");
    const popup = window.open("", "_blank", "width=820,height=920");
    if (!popup) {
      setText("download_status", "Permita pop-ups no navegador para abrir a impressão da plaquinha.");
      return;
    }
    const valorLabel = state.valorFixo ? formatCurrency(state.valorNumerico) : "Valor livre no aplicativo";
    popup.document.write(`<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <title>Plaquinha Pix — ${escapeHtml(state.merchantName)}</title>
  <style>
    body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #f3f6fa; font-family: Inter, system-ui, sans-serif; color: #0f172a; }
    .card { width: min(460px, 92vw); padding: 34px 28px; border-radius: 28px; background: #fff; border: 2px solid #cbd5e1; text-align: center; box-shadow: 0 20px 50px rgba(15,23,42,.12); }
    .tag { display: inline-block; padding: 6px 14px; border-radius: 999px; background: #0f766e; color: #fff; font-size: 12px; font-weight: 700; letter-spacing: .12em; text-transform: uppercase; }
    h1 { margin: 14px 0 6px; font-size: 26px; }
    .meta { margin: 0 0 20px; color: #475569; font-size: 14px; }
    img { width: 100%; max-width: 340px; height: auto; display: block; margin: 0 auto; border-radius: 16px; }
    .details { margin-top: 20px; padding-top: 16px; border-top: 1px dashed #cbd5e1; font-size: 14px; line-height: 1.6; }
    @media print { body { background: #fff; } .card { box-shadow: none; border-color: #94a3b8; } }
  </style>
</head>
<body>
  <div class="card">
    <span class="tag">Pague com Pix</span>
    <h1>${escapeHtml(state.merchantName)}</h1>
    <p class="meta">${escapeHtml(valorLabel)}</p>
    <img src="${imgUrl}" alt="QR Code Pix" />
    <div class="details">
      <div><strong>Chave:</strong> ${escapeHtml(state.chavePix)}</div>
      <div><strong>Cidade:</strong> ${escapeHtml(state.merchantCity || DEFAULT_CITY)}</div>
    </div>
  </div>
</body>
</html>`);
    popup.document.close();
    setTimeout(() => {
      popup.focus();
      popup.print();
    }, 350);
  }

  /* ------------------------------------------------------------------ *
   * Miniaturas vetoriais para os botões de opção do Modal
   * ------------------------------------------------------------------ */

  function thumbDotSvg(id) {
    const shapes = {
      square: '<rect x="5" y="5" width="10" height="10"/><rect x="19" y="5" width="10" height="10"/><rect x="5" y="19" width="10" height="10"/><rect x="19" y="19" width="10" height="10"/>',
      rounded: '<rect x="5" y="5" width="10" height="10" rx="3"/><rect x="19" y="5" width="10" height="10" rx="3"/><rect x="5" y="19" width="10" height="10" rx="3"/><rect x="19" y="19" width="10" height="10" rx="3"/>',
      "extra-rounded": '<path d="M5 9.5A4.5 4.5 0 0 1 9.5 5H29v10H9.5A4.5 4.5 0 0 1 5 10.5z"/><circle cx="10" cy="24" r="5"/><circle cx="24" cy="24" r="5"/>',
      dots: '<circle cx="10" cy="10" r="4.6"/><circle cx="24" cy="10" r="4.6"/><circle cx="10" cy="24" r="4.6"/><circle cx="24" cy="24" r="4.6"/>',
      "dots-small": '<circle cx="10" cy="10" r="3.4"/><circle cx="24" cy="10" r="3.4"/><circle cx="10" cy="24" r="3.4"/><circle cx="24" cy="24" r="3.4"/>',
      classy: '<path d="M9.5 5H15v5.5A4.5 4.5 0 0 1 10.5 15H5V9.5A4.5 4.5 0 0 1 9.5 5z"/><path d="M23.5 19H29v5.5a4.5 4.5 0 0 1-4.5 4.5H19v-5.5a4.5 4.5 0 0 1 4.5-4.5z"/>',
      "classy-rounded": '<path d="M10 5h5v6a4 4 0 0 1-4 4H5V10a5 5 0 0 1 5-5z"/><path d="M24 19h5v6a4 4 0 0 1-4 4h-6v-5a5 5 0 0 1 5-5z"/>',
      diamond: '<polygon points="10,4.5 15.5,10 10,15.5 4.5,10"/><polygon points="24,4.5 29.5,10 24,15.5 18.5,10"/><polygon points="10,18.5 15.5,24 10,29.5 4.5,24"/><polygon points="24,18.5 29.5,24 24,29.5 18.5,24"/>',
      star: '<polygon points="10,4 11.8,8 16,8.4 12.8,11.2 13.8,15.4 10,13.2 6.2,15.4 7.2,11.2 4,8.4 8.2,8"/><polygon points="24,18 25.8,22 30,22.4 26.8,25.2 27.8,29.4 24,27.2 20.2,29.4 21.2,25.2 18,22.4 22.2,22"/>',
      heart: '<path d="M17 29s-10-6.2-10-13a5.5 5.5 0 0 1 10-3.2A5.5 5.5 0 0 1 27 16c0 6.8-10 13-10 13z"/>',
      cross: '<path d="M8.2 5h3.6v3.2H15v3.6h-3.2V15H8.2v-3.2H5V8.2h3.2z"/><path d="M22.2 19h3.6v3.2H29v3.6h-3.2V29h-3.6v-3.2H19v-3.6h3.2z"/>',
      "x-mark": '<path d="M6 5l4 4 4-4 1.5 1.5-4 4 4 4L14 16l-4-4-4 4-1.5-1.5 4-4-4-4z"/><path d="M20 19l4 4 4-4 1.5 1.5-4 4 4 4-1.5 1.5-4-4-4 4-1.5-1.5 4-4-4-4z"/>',
      drop: '<path d="M5 5h6a4 4 0 0 1 4 4v6H9a4 4 0 0 1-4-4z"/><path d="M19 19h6a4 4 0 0 1 4 4v6h-6a4 4 0 0 1-4-4z"/>',
      hexagon: '<polygon points="10,4.5 15,7.4 15,13.2 10,16 5,13.2 5,7.4"/><polygon points="24,18.5 29,21.4 29,27.2 24,30 19,27.2 19,21.4"/>',
      "bars-vertical": '<rect x="6" y="4" width="7" height="26" rx="3.5"/><rect x="21" y="4" width="7" height="26" rx="3.5"/>',
      "bars-horizontal": '<rect x="4" y="6" width="26" height="7" rx="3.5"/><rect x="4" y="21" width="26" height="7" rx="3.5"/>',
    };
    return `<svg viewBox="0 0 34 34" fill="currentColor">${shapes[id] || shapes.square}</svg>`;
  }

  function thumbFrameSvg(id) {
    if (!id) {
      return '<svg viewBox="0 0 34 34" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 5h24v24H5z" stroke-dasharray="3 3"/><line x1="6" y1="28" x2="28" y2="6"/></svg>';
    }
    const hasBottom = id.includes("bottom") || id === "frame-bubble" || id === "frame-card" || id === "frame-ticket";
    const hasTop = id.includes("top");
    const isDashed = id === "frame-noise";
    const isDouble = id === "frame-double";
    const isCorners = id === "frame-corners";
    if (isCorners) {
      return '<svg viewBox="0 0 34 34" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M5 11V5h6M23 5h6v6M29 23v6h-6M11 29H5v-6"/><rect x="11" y="11" width="12" height="12" fill="currentColor" opacity="0.25" stroke="none"/></svg>';
    }
    return `<svg viewBox="0 0 34 34" fill="none" stroke="currentColor" stroke-width="2.2">
      <rect x="4" y="4" width="26" height="26" rx="${id === "frame-simple" ? 1 : 5}" ${isDashed ? 'stroke-dasharray="2.5 2.5"' : ""}/>
      ${isDouble ? '<rect x="7.5" y="7.5" width="19" height="19" rx="3" stroke-width="1.4"/>' : ""}
      ${hasBottom ? '<rect x="5" y="23" width="24" height="6" rx="2" fill="currentColor" stroke="none"/>' : ""}
      ${hasTop ? '<rect x="5" y="5" width="24" height="6" rx="2" fill="currentColor" stroke="none"/>' : ""}
    </svg>`;
  }

  function thumbEyeSvg(id, isBorder) {
    const m = String(id).match(/^(.*)-(90|180|270)$/);
    const base = m ? m[1] : id;
    const rot = m ? `transform="rotate(${m[2]} 17 17)"` : "";
    if (isBorder) {
      if (base === "circle") return `<svg viewBox="0 0 34 34" fill="none" stroke="currentColor" stroke-width="4"><circle cx="17" cy="17" r="11"/></svg>`;
      if (base === "rounded" || base === "extra-rounded") return `<svg viewBox="0 0 34 34" fill="none" stroke="currentColor" stroke-width="4"><rect x="6" y="6" width="22" height="22" rx="${base === "extra-rounded" ? 8 : 5}"/></svg>`;
      if (base === "octagon" || base === "hexagon") return `<svg viewBox="0 0 34 34" fill="none" stroke="currentColor" stroke-width="3.6"><polygon points="12,5 22,5 29,12 29,22 22,29 12,29 5,22 5,12"/></svg>`;
      if (base === "double-square") return `<svg viewBox="0 0 34 34" fill="none" stroke="currentColor" stroke-width="2"><rect x="5" y="5" width="24" height="24"/><rect x="9" y="9" width="16" height="16"/></svg>`;
      if (base === "corners") return `<svg viewBox="0 0 34 34" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round"><path d="M6 12V6h6M22 6h6v6M28 22v6h-6M12 28H6v-6"/></svg>`;
      if (base === "dashed") return `<svg viewBox="0 0 34 34" fill="none" stroke="currentColor" stroke-width="3.5" stroke-dasharray="5 3"><rect x="6" y="6" width="22" height="22" rx="4"/></svg>`;
      if (base === "drop" || base === "leaf") return `<svg viewBox="0 0 34 34" fill="none" stroke="currentColor" stroke-width="3.8"><g ${rot}><path d="M6 6h12a10 10 0 0 1 10 10v12H16A10 10 0 0 1 6 18z"/></g></svg>`;
      return `<svg viewBox="0 0 34 34" fill="none" stroke="currentColor" stroke-width="4"><rect x="6" y="6" width="22" height="22"/></svg>`;
    }
    if (base === "circle") return `<svg viewBox="0 0 34 34" fill="currentColor"><circle cx="17" cy="17" r="9.5"/></svg>`;
    if (base === "rounded") return `<svg viewBox="0 0 34 34" fill="currentColor"><rect x="8" y="8" width="18" height="18" rx="5"/></svg>`;
    if (base === "diamond") return `<svg viewBox="0 0 34 34" fill="currentColor"><polygon points="17,6 28,17 17,28 6,17"/></svg>`;
    if (base === "octagon" || base === "hexagon") return `<svg viewBox="0 0 34 34" fill="currentColor"><polygon points="12,7 22,7 27,12 27,22 22,27 12,27 7,22 7,12"/></svg>`;
    if (base === "star") return `<svg viewBox="0 0 34 34" fill="currentColor"><polygon points="17,5 20.5,12.5 28.5,13.5 22.5,19 24,27 17,23 10,27 11.5,19 5.5,13.5 13.5,12.5"/></svg>`;
    if (base === "heart") return `<svg viewBox="0 0 34 34" fill="currentColor"><path d="M17 27S8 21.4 8 14.5a5 5 0 0 1 9-3 5 5 0 0 1 9 3C26 21.4 17 27 17 27z"/></svg>`;
    if (base === "cross") return `<svg viewBox="0 0 34 34" fill="currentColor"><path d="M14 7h6v7h7v6h-7v7h-6v-7H7v-6h7z"/></svg>`;
    if (base === "x-mark") return `<svg viewBox="0 0 34 34" fill="currentColor"><path d="M9 11l2-2 6 6 6-6 2 2-6 6 6 6-2 2-6-6-6 6-2-2 6-6z"/></svg>`;
    if (base === "drop" || base === "leaf") return `<svg viewBox="0 0 34 34" fill="currentColor"><g ${rot}><path d="M8 8h10a8 8 0 0 1 8 8v10H16a8 8 0 0 1-8-8z"/></g></svg>`;
    return `<svg viewBox="0 0 34 34" fill="currentColor"><rect x="8" y="8" width="18" height="18"/></svg>`;
  }

  /* ------------------------------------------------------------------ *
   * Modal de Customização Completa (Popup sem bloqueios)
   * ------------------------------------------------------------------ */

  function getModalStyleState() {
    const state = readState() || {};
    return Engine().normalizeState(state.qrStyle);
  }

  function commitModalStyle(nextStyle, { recordHistory = true, rerenderControls = true } = {}) {
    const eng = Engine();
    const state = readState() || {};
    const prev = eng.normalizeState(state.qrStyle);
    const next = eng.normalizeState(nextStyle);

    // Enforça correção de erro H (30%) sempre
    next.errorCorrectionLevel = "H";

    if (recordHistory && JSON.stringify(prev) !== JSON.stringify(next)) {
      modalHistory.push(prev);
      modalHistory = modalHistory.slice(-HISTORY_LIMIT);
      modalFuture = [];
    }

    state.qrStyle = next;
    writeState(state);
    updateHistoryButtons();

    if (rerenderControls) renderModalControls();
    else syncModalControlValues();

    scheduleModalAndSidePreview(state);
  }

  function finishSliderInteraction() {
    if (!interactionBaseline) return;
    const current = getModalStyleState();
    if (JSON.stringify(interactionBaseline) !== JSON.stringify(current)) {
      modalHistory.push(interactionBaseline);
      modalHistory = modalHistory.slice(-HISTORY_LIMIT);
      modalFuture = [];
    }
    interactionBaseline = null;
    updateHistoryButtons();
  }

  function updateHistoryButtons() {
    const undo = $("#cust_undo");
    const redo = $("#cust_redo");
    if (undo) undo.disabled = modalHistory.length === 0;
    if (redo) redo.disabled = modalFuture.length === 0;
  }

  function undoModal() {
    finishSliderInteraction();
    const prev = modalHistory.pop();
    if (!prev) return;
    const state = readState() || {};
    modalFuture.push(getModalStyleState());
    state.qrStyle = Engine().normalizeState(prev);
    writeState(state);
    updateHistoryButtons();
    renderModalControls();
    scheduleModalAndSidePreview(state);
  }

  function redoModal() {
    const next = modalFuture.pop();
    if (!next) return;
    const state = readState() || {};
    modalHistory.push(getModalStyleState());
    state.qrStyle = Engine().normalizeState(next);
    writeState(state);
    updateHistoryButtons();
    renderModalControls();
    scheduleModalAndSidePreview(state);
  }

  function clearModalCustomization() {
    finishSliderInteraction();
    commitModalStyle(Engine().createDefaultState(), { recordHistory: true, rerenderControls: true });
  }

  function scheduleModalAndSidePreview(state) {
    clearTimeout(modalRenderTimer);
    modalPreviewVersion += 1;
    modalRenderTimer = setTimeout(() => renderModalPreview(state), 24);
    clearTimeout(sideRenderTimer);
    sideRenderTimer = setTimeout(() => renderSideQRCode(state), 80);
  }

  async function renderModalPreview(state) {
    const canvas = $("#modal_qr_canvas");
    const eng = Engine();
    if (!canvas || !state?.payload || !eng) return;
    const version = ++modalPreviewVersion;

    const qrStyle = getActiveQrStyle(state);
    const stage = $("#modal_qr_stage");
    if (stage) stage.classList.toggle("is-transparent", Boolean(qrStyle.backgroundTransparent));

    const image = document.createElement("canvas");
    const result = await eng.renderToCanvas(image, state.payload, qrStyle, { width: 520 });
    if (version !== modalPreviewVersion || !result) return;
    canvas.width = image.width;
    canvas.height = image.height;
    canvas.getContext("2d").drawImage(image, 0, 0);
    if (showSafeGuide) eng.drawSafeGuide(canvas, result);
    activeMatrix = result.matrix;
    updateSafePadOverlay(result.matrix, qrStyle, result.logoPlacement);
  }

  function updateSafePadOverlay(matrix, qrStyle, logoPlacement) {
    const safeBox = $("#cust_pos_safe_box");
    const cursor = $("#cust_pos_cursor");
    const note = $("#cust_pos_note");
    const slider = $("#cust_logo_size");
    const sliderOut = $("#cust_logo_size_out");
    if (!matrix) return;

    const isForeground = qrStyle.image?.placement !== "Background";
    if (safeBox) {
      if (isForeground) {
        const minP = matrix.safeBounds.minNorm * 100;
        const spanP = matrix.safeBounds.spanNorm * 100;
        safeBox.hidden = false;
        safeBox.style.left = `${minP}%`;
        safeBox.style.top = `${minP}%`;
        safeBox.style.width = `${spanP}%`;
        safeBox.style.height = `${spanP}%`;
      } else {
        safeBox.hidden = true;
      }
    }

    if (cursor && logoPlacement) {
      const px = logoPlacement.clampedPosPercent?.x ?? qrStyle.image.positionXPercent ?? 50;
      const py = logoPlacement.clampedPosPercent?.y ?? qrStyle.image.positionYPercent ?? 50;
      cursor.style.left = `${px}%`;
      cursor.style.top = `${py}%`;
    }

    if (slider && logoPlacement) {
      slider.max = String(isForeground ? logoPlacement.maxSizePercent : 85);
      if (isForeground && Number(slider.value) > logoPlacement.maxSizePercent) {
        slider.value = String(logoPlacement.maxSizePercent);
      } else if (!isForeground && Number(slider.value) > 85) {
        slider.value = "85";
      }
      if (sliderOut) {
        sliderOut.textContent = isForeground
          ? `${logoPlacement.effectiveSizePercent}% (máx ${logoPlacement.maxSizePercent}%)`
          : `${Math.min(85, Math.round(qrStyle.image.sizePercent))}% (suavizada)`;
      }
    }

    if (note) {
      note.textContent = isForeground
        ? `Na frente dos pontos, a logo fica travada entre as referências laterais (até ${logoPlacement?.maxSizePercent ?? 32}%) para preservar a correção de 30%.`
        : "Atrás dos pontos, a imagem entra como marca d'água suave (até 85%) para manter os módulos legíveis.";
    }
  }

  function renderColorEditorHtml(prefix, title, colorObj) {
    const c = Engine().normalizeColor(colorObj);
    return `
      <div class="cust-color-card" data-color-card="${prefix}">
        <div class="cust-color-head">
          <h4>${escapeHtml(title)}</h4>
          <select data-color-mode="${prefix}" aria-label="Modo de cor: ${escapeHtml(title)}">
            <option value="Solid" ${c.type === "Solid" ? "selected" : ""}>Sólido</option>
            <option value="Linear" ${c.type === "Linear" ? "selected" : ""}>Gradiente linear</option>
            <option value="Radial" ${c.type === "Radial" ? "selected" : ""}>Gradiente radial</option>
          </select>
        </div>
        <div class="cust-color-row">
          <div class="cust-field">
            <label for="color_${prefix}_primary">Cor 1</label>
            <input type="color" id="color_${prefix}_primary" data-color-primary="${prefix}" value="${escapeHtml(c.color1)}" />
          </div>
          <div class="cust-field" data-color-secondary-wrap="${prefix}" ${c.type === "Solid" ? "hidden" : ""}>
            <label for="color_${prefix}_secondary">Cor 2</label>
            <input type="color" id="color_${prefix}_secondary" data-color-secondary="${prefix}" value="${escapeHtml(c.color2)}" />
          </div>
          <div class="cust-field" data-color-angle-wrap="${prefix}" ${c.type !== "Linear" ? "hidden" : ""}>
            <label for="color_${prefix}_angle">Direção</label>
            <select id="color_${prefix}_angle" data-color-angle="${prefix}">
              <option value="Horizontal" ${c.angle === "Horizontal" ? "selected" : ""}>Horizontal</option>
              <option value="Vertical" ${c.angle === "Vertical" ? "selected" : ""}>Vertical</option>
              <option value="Diagonal" ${c.angle === "Diagonal" ? "selected" : ""}>Diagonal</option>
            </select>
          </div>
        </div>
      </div>
    `;
  }

  function renderSectionHtml(id, title, bodyHtml) {
    const open = !collapsedSections.has(id);
    return `
      <section class="cust-section">
        <button type="button" class="cust-section-toggle" data-acc-toggle="${id}" aria-expanded="${open}" aria-controls="${id}">
          <span>${escapeHtml(title)}</span>
        </button>
        <div class="cust-section-body" id="${id}" ${open ? "" : "hidden"}>
          ${bodyHtml}
        </div>
      </section>
    `;
  }

  function renderEyeCardHtml(eyeNum, title, eyeState, showColors) {
    const eng = Engine();
    const centers = eng.EYE_CENTER_SHAPES.map((item) => `
      <button type="button" class="cust-option-btn ${eyeState.shape === item.id ? "is-active" : ""}" data-opt="eye${eyeNum}.shape" data-val="${item.id}" title="${escapeHtml(item.label)}">
        <span class="cust-option-thumb">${thumbEyeSvg(item.id, false)}</span>
        <span>${escapeHtml(item.label)}</span>
      </button>
    `).join("");

    const borders = eng.EYE_BORDER_SHAPES.map((item) => `
      <button type="button" class="cust-option-btn ${eyeState.shapeBorder === item.id ? "is-active" : ""}" data-opt="eye${eyeNum}.shapeBorder" data-val="${item.id}" title="${escapeHtml(item.label)}">
        <span class="cust-option-thumb">${thumbEyeSvg(item.id, true)}</span>
        <span>${escapeHtml(item.label)}</span>
      </button>
    `).join("");

    return `
      <div class="cust-eye-card">
        <div class="cust-eye-title">${escapeHtml(title)}</div>
        <div>
          <div class="cust-block-title">Centro do olho</div>
          <div class="cust-option-grid">${centers}</div>
        </div>
        <div>
          <div class="cust-block-title">Borda do olho</div>
          <div class="cust-option-grid">${borders}</div>
        </div>
        ${showColors ? `
          ${renderColorEditorHtml(`eye${eyeNum}.color`, "Cor do centro", eyeState.color)}
          ${renderColorEditorHtml(`eye${eyeNum}.colorBorder`, "Cor da borda", eyeState.colorBorder)}
        ` : ""}
      </div>
    `;
  }

  function renderModalControls() {
    const root = $("#cust_controls");
    const eng = Engine();
    if (!root || !eng) return;

    const s = getModalStyleState();
    const frameMeta = eng.FRAMES.find((f) => f.id === s.frameShape) || eng.FRAMES[0];
    const hasBgImage = Boolean(s.backgroundImage?.name || s.backgroundImage?.data);
    const hasLogo = Boolean(s.image?.data);
    const isLogoForeground = s.image?.placement !== "Background";

    const modelsHtml = `
      <div class="cust-option-grid">
        <button type="button" class="cust-option-btn ${!s.modelName ? "is-active" : ""}" data-opt="modelName" data-val="">
          <span class="cust-option-thumb">${thumbFrameSvg("")}</span>
          <span>Padrão</span>
        </button>
        ${eng.MODELS.map((m) => `
          <button type="button" class="cust-option-btn ${s.modelName === m.id ? "is-active" : ""}" data-opt="modelName" data-val="${m.id}">
            <span class="cust-model-swatches">
              <span class="cust-model-dot" style="background:${m.previewColors[0]}"></span>
              <span class="cust-model-dot" style="background:${m.previewColors[1]}"></span>
            </span>
            <span>${escapeHtml(m.label)}</span>
          </button>
        `).join("")}
      </div>
    `;

    const framesHtml = `
      <div class="cust-option-grid">
        ${eng.FRAMES.map((f) => `
          <button type="button" class="cust-option-btn ${s.frameShape === f.id ? "is-active" : ""}" data-opt="frameShape" data-val="${f.id}">
            <span class="cust-option-thumb">${thumbFrameSvg(f.id)}</span>
            <span>${escapeHtml(f.label)}</span>
          </button>
        `).join("")}
      </div>
      <div id="cust_frame_details" ${s.frameShape ? "" : "hidden"}>
        ${frameMeta.hasText ? `
          <div class="cust-inline-grid" style="margin-bottom: 10px;">
            <div class="cust-field">
              <label for="cust_frame_text">Texto da moldura</label>
              <input type="text" id="cust_frame_text" data-field="frameText" maxlength="60" value="${escapeHtml(s.frameText)}" />
            </div>
            <div class="cust-field">
              <label for="cust_frame_text_size">Tamanho do texto</label>
              <input type="number" id="cust_frame_text_size" data-num="frameTextSize" min="10" max="54" value="${s.frameTextSize}" />
            </div>
          </div>
        ` : ""}
        <div class="cust-range-wrap" style="margin-bottom: 10px;">
          <div class="cust-range-head"><label for="cust_frame_stroke">Espessura da moldura</label><output id="cust_frame_stroke_out">${s.frameStrokeWidth} px</output></div>
          <input type="range" id="cust_frame_stroke" data-range="frameStrokeWidth" min="1" max="10" step="1" value="${s.frameStrokeWidth}" />
        </div>
        ${renderColorEditorHtml("frameColor", "Cor da moldura", s.frameColor)}
      </div>
    `;

    const bodyHtml = `
      <div>
        <div class="cust-block-title">Modelo dos pontos</div>
        <div class="cust-option-grid">
          ${eng.DOT_SHAPES.map((d) => `
            <button type="button" class="cust-option-btn ${s.dotsShape === d.id ? "is-active" : ""}" data-opt="dotsShape" data-val="${d.id}">
              <span class="cust-option-thumb">${thumbDotSvg(d.id)}</span>
              <span>${escapeHtml(d.label)}</span>
            </button>
          `).join("")}
        </div>
      </div>
      ${renderColorEditorHtml("dotsColor", "Cor dos pontos", s.dotsColor)}
    `;

    const bgGalleryHtml = eng.BACKGROUNDS.map((bg) => {
      const active = !s.backgroundImage?.data && (s.backgroundImage?.name || "") === bg.id;
      const thumbStyle = bg.id ? `background: linear-gradient(135deg, ${bg.c1}, ${bg.c2}); border: 1px solid rgba(128,128,128,.25);` : "";
      return `
        <button type="button" class="cust-option-btn ${active ? "is-active" : ""}" data-opt="backgroundImage" data-val="${bg.id}">
          <span class="cust-option-thumb" style="${thumbStyle}">${bg.id ? "" : thumbFrameSvg("")}</span>
          <span>${escapeHtml(bg.label)}</span>
        </button>
      `;
    }).join("");

    const backgroundHtml = `
      <div class="cust-range-wrap">
        <div class="cust-range-head"><label for="cust_margin">Margem ao redor</label><output id="cust_margin_out">${eng.quietZoneModules(s).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} módulos</output></div>
        <input type="range" id="cust_margin" data-range="margin" min="0" max="64" step="2" value="${s.margin}" />
      </div>
      <div id="cust_bg_settings" class="cust-section-body" style="padding:0;">
        <div class="cust-range-wrap">
          <div class="cust-range-head"><label for="cust_rounded">Arredondamento dos cantos</label><output id="cust_rounded_out">${s.rounded}</output></div>
          <input type="range" id="cust_rounded" data-range="rounded" min="0" max="50" step="1" value="${s.rounded}" />
        </div>
        ${renderColorEditorHtml("backgroundColor", "Cor do fundo", s.backgroundColor)}
        <div>
          <div class="cust-block-title">Textura de fundo</div>
          <div class="cust-option-grid">${bgGalleryHtml}</div>
        </div>
        <div id="cust_bg_effects" class="cust-section-body" style="padding:0;" ${hasBgImage ? "" : "hidden"}>
          ${renderColorEditorHtml("backgroundFillColor", "Cor sobre a textura", s.backgroundFillColor)}
          <div class="cust-range-wrap">
            <div class="cust-range-head"><label for="cust_bg_fill_op">Opacidade sobre a textura</label><output id="cust_bg_fill_op_out">${Math.round(s.backgroundFillOpacity * 100)}%</output></div>
            <input type="range" id="cust_bg_fill_op" data-range="backgroundFillOpacity" min="0" max="0.95" step="0.05" value="${s.backgroundFillOpacity}" />
          </div>
          <label class="cust-toggle-card" for="cust_draw_bg_dots">
            <span>Pontos de contraste no fundo</span>
            <input type="checkbox" id="cust_draw_bg_dots" data-check="drawBackgroundDots" ${s.drawBackgroundDots ? "checked" : ""} />
          </label>
          <div class="cust-range-wrap" ${s.drawBackgroundDots ? "" : "hidden"}>
            <div class="cust-range-head"><label for="cust_bg_dots_op">Opacidade dos pontos de contraste</label><output id="cust_bg_dots_op_out">${Math.round(s.backgroundDotsOpacity * 100)}%</output></div>
            <input type="range" id="cust_bg_dots_op" data-range="backgroundDotsOpacity" min="0" max="1" step="0.05" value="${s.backgroundDotsOpacity}" />
          </div>
          <label class="cust-toggle-card" for="cust_draw_eye_bg">
            <span>Fundo protetor atrás dos olhos</span>
            <input type="checkbox" id="cust_draw_eye_bg" data-check="drawEyeBackgrounds" ${s.drawEyeBackgrounds ? "checked" : ""} />
          </label>
        </div>
      </div>
    `;

    const eyesHtml = `
      <label class="cust-toggle-card" for="cust_same_eye_colors">
        <span>Usar a cor dos pontos nos olhos</span>
        <input type="checkbox" id="cust_same_eye_colors" data-check="sameColorsForEyes" ${s.sameColorsForEyes ? "checked" : ""} />
      </label>
      ${renderEyeCardHtml(1, "Olhos do QR Code", s.eye1, !s.sameColorsForEyes)}
    `;

    const quickLogos = eng.LOGOS.slice(0, 7).map((l) => `
      <button type="button" class="cust-option-btn ${s.image?.data === l.data ? "is-active" : ""}" data-opt="logoPreset" data-val="${l.id}">
        <span class="cust-option-thumb"><img src="${l.data}" alt="" /></span>
        <span>${escapeHtml(l.label)}</span>
      </button>
    `).join("");

    const maxLogoSlider = activeMatrix && isLogoForeground
      ? Math.min(32, Math.floor(activeMatrix.safeBounds.spanNorm * 100))
      : (isLogoForeground ? 32 : 85);

    const logoHtml = `
      <div class="cust-upload-row">
        <label class="cust-upload-btn" for="cust_logo_upload">Enviar imagem própria</label>
        <input type="file" id="cust_logo_upload" accept="image/*" hidden />
        <button type="button" class="cust-mini-btn" id="open_logo_library">Abrir biblioteca (${eng.LOGOS.length} ícones)</button>
        ${hasLogo ? '<button type="button" class="cust-mini-btn" data-opt="clearLogo" data-val="">Sem logo</button>' : ""}
      </div>
      <div class="cust-option-grid">
        <button type="button" class="cust-option-btn ${!hasLogo ? "is-active" : ""}" data-opt="clearLogo" data-val="">
          <span class="cust-option-thumb">${thumbFrameSvg("")}</span>
          <span>Sem logo</span>
        </button>
        ${quickLogos}
      </div>
      <div id="cust_logo_details" class="cust-section-body" style="padding:0;" ${hasLogo ? "" : "hidden"}>
        <div class="cust-field">
          <label for="cust_logo_layer">Camada da imagem</label>
          <select id="cust_logo_layer" data-img-field="placement">
            <option value="Foreground" ${isLogoForeground ? "selected" : ""}>Na frente dos pontos (protege as referências laterais)</option>
            <option value="Background" ${!isLogoForeground ? "selected" : ""}>Atrás dos pontos (plano de fundo)</option>
          </select>
        </div>
        <label class="cust-toggle-card" for="cust_hide_bg_dots" ${isLogoForeground ? "" : "hidden"}>
          <span>Ocultar pontos atrás da logo</span>
          <input type="checkbox" id="cust_hide_bg_dots" data-img-check="hideBackgroundDots" ${s.image?.hideBackgroundDots !== false ? "checked" : ""} />
        </label>
        ${!isLogoForeground ? `
          <label class="cust-toggle-card" for="cust_logo_eye_bg">
            <span>Fundo protetor atrás dos olhos</span>
            <input type="checkbox" id="cust_logo_eye_bg" data-check="drawEyeBackgrounds" ${s.drawEyeBackgrounds ? "checked" : ""} />
          </label>
        ` : ""}
        <div class="cust-range-wrap">
          <div class="cust-range-head"><label for="cust_logo_size">Tamanho da imagem</label><output id="cust_logo_size_out">${Math.round(s.image?.sizePercent || 22)}%</output></div>
          <input type="range" id="cust_logo_size" data-img-range="sizePercent" min="6" max="${maxLogoSlider}" step="1" value="${Math.min(maxLogoSlider, Math.round(s.image?.sizePercent || 22))}" />
        </div>
        <div class="cust-pos-wrap">
          <div class="cust-pos-pad" id="cust_pos_pad" tabindex="0" role="application" aria-label="Posição da imagem">
            <span class="cust-pos-cross-x"></span>
            <span class="cust-pos-cross-y"></span>
            <span class="cust-pos-safe-box" id="cust_pos_safe_box"></span>
            <span class="cust-pos-cursor" id="cust_pos_cursor" style="left:${s.image?.positionXPercent ?? 50}%; top:${s.image?.positionYPercent ?? 50}%;"></span>
          </div>
          <div class="cust-pos-meta">
            <div class="cust-pos-actions">
              <button type="button" class="cust-mini-btn" data-center-logo="x">Centralizar X</button>
              <button type="button" class="cust-mini-btn" data-center-logo="y">Centralizar Y</button>
              <button type="button" class="cust-mini-btn" data-center-logo="both">Centro</button>
            </div>
            <p class="cust-safe-note" id="cust_pos_note"></p>
          </div>
        </div>
      </div>
    `;

    const advancedHtml = `
      <div class="cust-field">
        <label for="cust_ecc">Correção de erro</label>
        <input type="text" id="cust_ecc" value="Máxima (H) · 30% fixa" readonly />
      </div>
      <div class="cust-range-wrap">
        <div class="cust-range-head"><label for="cust_output_size">Resolução de download</label><output id="cust_output_size_out">${s.outputSize} × ${s.outputSize} px</output></div>
        <input type="range" id="cust_output_size" data-range="outputSize" min="400" max="2048" step="64" value="${s.outputSize}" />
      </div>
      <div class="cust-field">
        <label for="cust_export_format">Formato padrão de download</label>
        <select id="cust_export_format" data-field="exportFormat">
          <option value="png" ${s.exportFormat === "png" ? "selected" : ""}>PNG (alta qualidade)</option>
          <option value="svg" ${s.exportFormat === "svg" ? "selected" : ""}>SVG (vetorial)</option>
          <option value="jpg" ${s.exportFormat === "jpg" ? "selected" : ""}>JPG (fundo sólido)</option>
        </select>
      </div>
    `;

    root.innerHTML = [
      renderSectionHtml("sec-models", "Modelos prontos", modelsHtml),
      renderSectionHtml("sec-frames", "Molduras", framesHtml),
      renderSectionHtml("sec-body", "Corpo (pontos)", bodyHtml),
      renderSectionHtml("sec-background", "Fundo e margem", backgroundHtml),
      renderSectionHtml("sec-eyes", "Olhos e cantos", eyesHtml),
      renderSectionHtml("sec-logo", "Logo e imagem", logoHtml),
      renderSectionHtml("sec-advanced", "Qualidade e correção (30%)", advancedHtml),
    ].join("");
  }

  function syncModalControlValues() {
    const s = getModalStyleState();
    setText("cust_margin_out", `${Engine().quietZoneModules(s).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} módulos`);
    setText("cust_rounded_out", String(s.rounded));
    setText("cust_frame_stroke_out", `${s.frameStrokeWidth} px`);
    setText("cust_bg_fill_op_out", `${Math.round(s.backgroundFillOpacity * 100)}%`);
    setText("cust_bg_dots_op_out", `${Math.round(s.backgroundDotsOpacity * 100)}%`);
    setText("cust_output_size_out", `${s.outputSize} × ${s.outputSize} px`);
  }

  function setNestedColorProp(styleObj, path, colorObj) {
    if (path.includes(".")) {
      const [parent, child] = path.split(".");
      styleObj[parent][child] = colorObj;
      if (!styleObj.customEyes && parent === "eye1") {
        styleObj.eye2[child] = clone(colorObj);
        styleObj.eye3[child] = clone(colorObj);
      }
    } else {
      styleObj[path] = colorObj;
    }
  }

  function readColorEditorFromDom(prefix) {
    const mode = $(`[data-color-mode="${prefix}"]`)?.value || "Solid";
    const color1 = $(`[data-color-primary="${prefix}"]`)?.value || "#111111";
    const color2 = $(`[data-color-secondary="${prefix}"]`)?.value || "#35BDBF";
    const angle = $(`[data-color-angle="${prefix}"]`)?.value || "Horizontal";
    return Engine().normalizeColor({ type: mode, angle, color1, color2 });
  }

  function openLogoLibrary() {
    const drawer = $("#logo_library_drawer");
    const backdrop = $("#logo_library_backdrop");
    if (!drawer || !backdrop) return;
    renderLogoLibrary();
    backdrop.hidden = false;
    drawer.hidden = false;
    $("#logo_library_search")?.focus();
  }

  function closeLogoLibrary() {
    const drawer = $("#logo_library_drawer");
    const backdrop = $("#logo_library_backdrop");
    if (drawer) drawer.hidden = true;
    if (backdrop) backdrop.hidden = true;
  }

  function renderLogoLibrary() {
    const tabs = $("#logo_library_tabs");
    const grid = $("#logo_library_grid");
    const search = ($("#logo_library_search")?.value || "").trim().toLowerCase();
    const eng = Engine();
    if (!tabs || !grid || !eng) return;

    const cats = [
      { id: "all", label: "Todos" },
      { id: "pagamento", label: "Pagamento" },
      { id: "comercio", label: "Comércio" },
      { id: "social", label: "Social" },
      { id: "simbolos", label: "Símbolos" },
    ];
    tabs.innerHTML = cats
      .map(
        (c) =>
          `<button type="button" class="cust-mini-btn ${activeLogoCategory === c.id ? "is-active" : ""}" data-lib-cat="${c.id}">${c.label}</button>`,
      )
      .join("");

    const filtered = eng.LOGOS.filter((item) => {
      const catOk = activeLogoCategory === "all" || item.category === activeLogoCategory;
      const textOk = !search || `${item.label} ${item.category}`.toLowerCase().includes(search);
      return catOk && textOk;
    });

    const activeData = getModalStyleState().image?.data;
    grid.innerHTML = filtered
      .map(
        (l) => `
      <button type="button" class="cust-option-btn ${activeData === l.data ? "is-active" : ""}" data-lib-pick="${l.id}">
        <span class="cust-option-thumb"><img src="${l.data}" alt="" /></span>
        <span>${escapeHtml(l.label)}</span>
      </button>
    `,
      )
      .join("");
  }

  function openCustomizerModal(trigger) {
    const modal = $("#customizer_modal");
    const state = readState();
    if (!modal || !state?.payload) return;

    modalHistory = [];
    modalFuture = [];
    interactionBaseline = null;
    updateHistoryButtons();
    renderModalControls();
    if (typeof modal.showModal === "function") modal.showModal();
    else modal.setAttribute("open", "");
    renderModalPreview(state);
    modal._returnFocus = trigger || null;
  }

  function closeCustomizerModal() {
    const modal = $("#customizer_modal");
    if (!modal) return;
    clearTimeout(modalRenderTimer);
    modalPreviewVersion += 1;
    finishSliderInteraction();
    closeLogoLibrary();
    if (typeof modal.close === "function" && modal.open) modal.close();
    else modal.removeAttribute("open");
    modal._returnFocus?.focus?.();
  }

  function wireCustomizerModal() {
    const modal = $("#customizer_modal");
    const controls = $("#cust_controls");
    if (!modal || !controls) return;

    $("#cust_close")?.addEventListener("click", closeCustomizerModal);
    $("#cust_apply_close")?.addEventListener("click", closeCustomizerModal);
    $("#cust_clear")?.addEventListener("click", clearModalCustomization);
    $("#cust_undo")?.addEventListener("click", undoModal);
    $("#cust_redo")?.addEventListener("click", redoModal);

    $("#cust_download_now")?.addEventListener("click", async () => {
      const state = readState();
      if (!state?.payload) return;
      const qrStyle = getActiveQrStyle(state);
      await Engine().downloadQRCode(state.payload, qrStyle, {
        name: "pix-brcode",
        format: qrStyle.exportFormat || "png",
      });
    });

    $("#cust_show_safe_guide")?.addEventListener("change", (e) => {
      showSafeGuide = Boolean(e.target.checked);
      const state = readState();
      if (state?.payload) renderModalPreview(state);
    });

    modal.addEventListener("cancel", (e) => {
      e.preventDefault();
      if (!$("#logo_library_drawer")?.hidden) return closeLogoLibrary();
      closeCustomizerModal();
    });

    modal.addEventListener("keydown", (e) => {
      const k = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && k === "z") {
        e.preventDefault();
        return e.shiftKey ? redoModal() : undoModal();
      }
      if ((e.ctrlKey || e.metaKey) && k === "y") {
        e.preventDefault();
        return redoModal();
      }
    });

    controls.addEventListener("click", (e) => {
      const toggle = e.target.closest("[data-acc-toggle]");
      if (toggle) {
        const id = toggle.dataset.accToggle;
        const body = document.getElementById(id);
        const expanded = toggle.getAttribute("aria-expanded") === "true";
        toggle.setAttribute("aria-expanded", String(!expanded));
        if (body) body.hidden = expanded;
        if (expanded) collapsedSections.add(id);
        else collapsedSections.delete(id);
        return;
      }

      if (e.target.closest("#open_logo_library")) {
        openLogoLibrary();
        return;
      }

      const centerBtn = e.target.closest("[data-center-logo]");
      if (centerBtn) {
        const axis = centerBtn.dataset.centerLogo;
        const s = getModalStyleState();
        if (axis === "x" || axis === "both") s.image.positionXPercent = 50;
        if (axis === "y" || axis === "both") s.image.positionYPercent = 50;
        s.modelName = "";
        commitModalStyle(s, { recordHistory: true, rerenderControls: true });
        return;
      }

      const optBtn = e.target.closest("[data-opt]");
      if (!optBtn) return;
      const opt = optBtn.dataset.opt;
      const val = optBtn.dataset.val ?? "";
      const s = getModalStyleState();
      const eng = Engine();

      if (opt === "modelName") {
        if (!val) {
          commitModalStyle(eng.createDefaultState(), { recordHistory: true, rerenderControls: true });
          return;
        }
        const model = eng.MODELS.find((m) => m.id === val);
        if (!model) return;
        const next = eng.normalizeState({ ...eng.createDefaultState(), ...clone(model.patch), modelName: val });
        commitModalStyle(next, { recordHistory: true, rerenderControls: true });
        return;
      }

      if (opt === "backgroundImage") {
        s.backgroundImage = val ? { name: val, data: "" } : { name: "", data: "" };
        if (val) s.backgroundTransparent = false;
      } else if (opt === "logoPreset") {
        const logo = eng.LOGOS.find((l) => l.id === val);
        if (logo) {
          s.image.name = logo.label;
          s.image.data = logo.data;
          if (!s.image.sizePercent) s.image.sizePercent = 22;
        }
      } else if (opt === "clearLogo") {
        s.image.name = "";
        s.image.data = "";
        s.image.placement = "Foreground";
        s.image.positionXPercent = 50;
        s.image.positionYPercent = 50;
      } else if (opt.startsWith("eye")) {
        const [eyeKey, prop] = opt.split(".");
        s[eyeKey][prop] = val;
      } else {
        s[opt] = val;
      }
      s.modelName = "";
      commitModalStyle(s, { recordHistory: true, rerenderControls: true });
    });

    controls.addEventListener("input", (e) => {
      const t = e.target;
      if (!t?.dataset) return;
      if (t.dataset.range || t.dataset.imgRange || t.dataset.field === "frameText" || t.dataset.colorPrimary || t.dataset.colorSecondary) {
        interactionBaseline ||= getModalStyleState();
      }

      const s = getModalStyleState();
      if (t.dataset.range) {
        s[t.dataset.range] = Number(t.value);
        s.modelName = "";
        commitModalStyle(s, { recordHistory: false, rerenderControls: false });
      } else if (t.dataset.imgRange) {
        s.image[t.dataset.imgRange] = Number(t.value);
        s.modelName = "";
        commitModalStyle(s, { recordHistory: false, rerenderControls: false });
      } else if (t.dataset.field === "frameText") {
        s.frameText = t.value;
        s.modelName = "";
        commitModalStyle(s, { recordHistory: false, rerenderControls: false });
      } else if (t.dataset.colorPrimary || t.dataset.colorSecondary) {
        const prefix = t.dataset.colorPrimary || t.dataset.colorSecondary;
        setNestedColorProp(s, prefix, readColorEditorFromDom(prefix));
        s.modelName = "";
        commitModalStyle(s, { recordHistory: false, rerenderControls: false });
      }
    });

    controls.addEventListener("change", async (e) => {
      const t = e.target;
      if (t.id === "cust_logo_upload") {
        const file = t.files?.[0];
        t.value = "";
        if (!file || !file.type.startsWith("image/")) return;
        const dataUrl = await prepareImageFile(file);
        const s = getModalStyleState();
        s.image.name = file.name;
        s.image.data = dataUrl;
        s.image.placement = s.image.placement || "Foreground";
        s.modelName = "";
        commitModalStyle(s, { recordHistory: true, rerenderControls: true });
        return;
      }

      finishSliderInteraction();
      const s = getModalStyleState();

      if (t.dataset?.colorPrimary || t.dataset?.colorSecondary) {
        const prefix = t.dataset.colorPrimary || t.dataset.colorSecondary;
        setNestedColorProp(s, prefix, readColorEditorFromDom(prefix));
        s.modelName = "";
        commitModalStyle(s, { recordHistory: true, rerenderControls: false });
      } else if (t.dataset?.colorMode || t.dataset?.colorAngle) {
        const prefix = t.dataset.colorMode || t.dataset.colorAngle;
        setNestedColorProp(s, prefix, readColorEditorFromDom(prefix));
        s.modelName = "";
        commitModalStyle(s, { recordHistory: true, rerenderControls: true });
      } else if (t.dataset?.check) {
        s[t.dataset.check] = Boolean(t.checked);
        s.modelName = "";
        commitModalStyle(s, { recordHistory: true, rerenderControls: true });
      } else if (t.dataset?.imgCheck) {
        s.image[t.dataset.imgCheck] = Boolean(t.checked);
        s.modelName = "";
        commitModalStyle(s, { recordHistory: true, rerenderControls: true });
      } else if (t.dataset?.imgField) {
        s.image[t.dataset.imgField] = t.value;
        if (t.dataset.imgField === "placement") {
          if (t.value === "Background") {
            s.image.sizePercent = Math.min(85, Math.max(s.image.sizePercent || 60, 60));
          } else {
            s.image.sizePercent = Math.min(s.image.sizePercent || 22, 32);
          }
        }
        s.modelName = "";
        commitModalStyle(s, { recordHistory: true, rerenderControls: true });
      } else if (t.dataset?.num) {
        s[t.dataset.num] = Number(t.value);
        s.modelName = "";
        commitModalStyle(s, { recordHistory: true, rerenderControls: true });
      } else if (t.dataset?.field && t.dataset.field !== "frameText") {
        s[t.dataset.field] = t.value;
        if (t.dataset.field === "exportFormat" && $("#download_format")) {
          $("#download_format").value = t.value;
        }
        commitModalStyle(s, { recordHistory: true, rerenderControls: true });
      }
    });

    // Arraste 2D no pad de posição da logo (respeitando limites em tempo real)
    let padDragging = false;
    const applyPointerPosition = (e, pad, recordHistory) => {
      const rect = pad.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const rawX = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
      const rawY = Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100));
      const snap = (v) => (v >= 47 && v <= 53 ? 50 : v);
      const s = getModalStyleState();
      s.image.positionXPercent = snap(rawX);
      s.image.positionYPercent = snap(rawY);
      s.modelName = "";
      commitModalStyle(s, { recordHistory, rerenderControls: false });
    };

    controls.addEventListener("pointerdown", (e) => {
      const pad = e.target.closest("#cust_pos_pad");
      if (!pad) return;
      e.preventDefault();
      padDragging = true;
      interactionBaseline = getModalStyleState();
      pad.setPointerCapture?.(e.pointerId);
      applyPointerPosition(e, pad, false);
    });

    controls.addEventListener("pointermove", (e) => {
      if (!padDragging) return;
      const pad = $("#cust_pos_pad");
      if (pad) applyPointerPosition(e, pad, false);
    });

    controls.addEventListener("pointerup", () => {
      if (!padDragging) return;
      padDragging = false;
      finishSliderInteraction();
    });

    controls.addEventListener("keydown", (e) => {
      const pad = e.target.closest("#cust_pos_pad");
      if (!pad) return;
      const step = e.shiftKey ? 8 : 2;
      const s = getModalStyleState();
      if (e.key === "ArrowLeft") s.image.positionXPercent = Math.max(0, (s.image.positionXPercent ?? 50) - step);
      else if (e.key === "ArrowRight") s.image.positionXPercent = Math.min(100, (s.image.positionXPercent ?? 50) + step);
      else if (e.key === "ArrowUp") s.image.positionYPercent = Math.max(0, (s.image.positionYPercent ?? 50) - step);
      else if (e.key === "ArrowDown") s.image.positionYPercent = Math.min(100, (s.image.positionYPercent ?? 50) + step);
      else return;
      e.preventDefault();
      s.modelName = "";
      commitModalStyle(s, { recordHistory: true, rerenderControls: false });
    });

    // Biblioteca de Logos Drawer
    $("#logo_library_close")?.addEventListener("click", closeLogoLibrary);
    $("#logo_library_backdrop")?.addEventListener("click", closeLogoLibrary);
    $("#logo_library_search")?.addEventListener("input", renderLogoLibrary);
    $("#logo_library_drawer")?.addEventListener("click", (e) => {
      const catBtn = e.target.closest("[data-lib-cat]");
      if (catBtn) {
        activeLogoCategory = catBtn.dataset.libCat || "all";
        renderLogoLibrary();
        return;
      }
      const pickBtn = e.target.closest("[data-lib-pick]");
      if (pickBtn) {
        const logo = Engine().LOGOS.find((l) => l.id === pickBtn.dataset.libPick);
        if (logo) {
          const s = getModalStyleState();
          s.image.name = logo.label;
          s.image.data = logo.data;
          s.modelName = "";
          commitModalStyle(s, { recordHistory: true, rerenderControls: true });
        }
        closeLogoLibrary();
      }
    });
  }

  /* ------------------------------------------------------------------ *
   * Montagem das páginas
   * ------------------------------------------------------------------ */

  function applyFormState(state) {
    if (!state) return;
    if (state.pixKeyType) setSelectedPixKeyType(state.pixKeyType, { keepValue: true });
    else setSelectedPixKeyType("");

    if ($("#chave_pix") && typeof (state.pixKeyInput || state.chavePix || state.pixKeyNormalized) === "string") {
      $("#chave_pix").value = state.pixKeyInput || state.chavePix || state.pixKeyNormalized;
    }
    if ($("#nome_recebedor") && typeof state.nomeRecebedor === "string") $("#nome_recebedor").value = state.nomeRecebedor;
    if ($("#cidade_recebedor") && typeof state.cidadeRecebedor === "string") $("#cidade_recebedor").value = state.cidadeRecebedor;
    if ($("#valor_pix") && typeof state.valor === "string") $("#valor_pix").value = state.valor;
    if ($("#txid_pix") && typeof state.txid === "string" && state.txid !== "***") $("#txid_pix").value = state.txid;
  }

  function mountFormPage() {
    const form = $("#pix_form");
    if (!form) return;

    const state = readState();
    applyFormState(state);
    setMode(state?.valorMode === "free" ? "free" : "fixed");

    if (state?.payload) showGeneratedWorkspace(state);
    else showEmptySidePreview();

    getPixKeyTypeButtons().forEach((button) => {
      button.addEventListener("click", () => {
        clearErrors();
        setSelectedPixKeyType(button.dataset.pixType || "");
        updateGenerateButtonState();
        syncDraft();
        $("#chave_pix")?.focus();
      });
    });

    const keyInput = $("#chave_pix");
    if (keyInput) {
      keyInput.addEventListener("input", () => {
        clearErrors();
        syncDraft();
        updateGenerateButtonState();
      });
      keyInput.addEventListener("blur", () => {
        const result = normalizeCurrentPixKey();
        if (result.valid) {
          syncDraft({ pixKeyNormalized: result.normalizedValue, chavePix: result.normalizedValue });
        }
      });
      keyInput.addEventListener("keydown", (event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          normalizeCurrentPixKey();
        }
      });
    }

    ["nome_recebedor", "cidade_recebedor", "valor_pix", "txid_pix"].forEach((id) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener("input", () => {
        clearErrors();
        syncDraft();
        updateGenerateButtonState();
      });
    });

    $("#nome_recebedor")?.addEventListener("blur", (e) => {
      e.target.value = sanitizeMerchantName(e.target.value);
      syncDraft();
      updateGenerateButtonState();
    });
    $("#cidade_recebedor")?.addEventListener("blur", (e) => {
      if (e.target.value.trim()) e.target.value = sanitizeMerchantCity(e.target.value);
      syncDraft();
    });
    $("#txid_pix")?.addEventListener("blur", (e) => {
      e.target.value = sanitizeTxid(e.target.value);
      syncDraft();
    });

    $("#mode_fixed")?.addEventListener("click", () => setMode("fixed"));
    $("#mode_free")?.addEventListener("click", () => setMode("free"));

    $("#clear_form")?.addEventListener("click", () => {
      clearState();
      form.reset();
      clearErrors();
      showEmptySidePreview();
      setSelectedPixKeyType("");
      setMode("fixed");
      updateGenerateButtonState();
    });

    form.addEventListener("submit", handleGenerate);

    $("#open_customization")?.addEventListener("click", (e) => openCustomizerModal(e.currentTarget));
    $("#print_plaque")?.addEventListener("click", printPixPlaque);

    $("#download_format")?.addEventListener("change", (e) => {
      const current = readState() || {};
      const qrStyle = getActiveQrStyle(current);
      qrStyle.exportFormat = e.target.value;
      current.qrStyle = qrStyle;
      writeState(current);
    });

    $("#download_qr")?.addEventListener("click", async () => {
      const current = readState();
      if (!current?.payload || !Engine()) return;
      const fmt = $("#download_format")?.value || getActiveQrStyle(current).exportFormat || "png";
      try {
        await Engine().downloadQRCode(current.payload, getActiveQrStyle(current), {
          name: "pix-brcode",
          format: fmt,
        });
        setText("download_status", `Arquivo ${fmt.toUpperCase()} gerado com sucesso.`);
        if ($("#download_status")) $("#download_status").dataset.tone = "success";
      } catch (error) {
        setText("download_status", error.message || "Não foi possível baixar o QR.");
        if ($("#download_status")) $("#download_status").dataset.tone = "error";
      }
    });

    $("#copy_payload")?.addEventListener("click", () => {
      const current = readState();
      if (current?.payload) handleCopyText(current.payload, "#copy_status");
    });

    wireCustomizerModal();
    updateGenerateButtonState();
  }

  function mountResultPage() {
    const state = readState();
    if (!state || !state.payload) {
      window.location.replace("/gerador-pix/");
      return;
    }

    setText("result_name", state.merchantName || sanitizeMerchantName(state.nomeRecebedor || ""));
    setText("result_key", state.chavePix || "-");
    setText("result_txid", state.txid || "***");
    setText("result_value", state.valorFixo ? formatCurrency(state.valorNumerico) : "Valor livre");
    setText("result_mode", state.valorFixo ? "Valor fixo" : "Valor livre");
    setText("result_status", state.valorFixo ? "O pagador verá o valor definido." : "O banco vai permitir digitação do valor.");
    setText("payload_text", state.payload);
    setText("payload_length", `${state.payload.length} caracteres`);
    setText("merchant_city", state.merchantCity || DEFAULT_CITY);
    setText("merchant_country", "BR");

    const container = $("#qr_container");
    if (container && Engine()) {
      const canvas = document.createElement("canvas");
      container.replaceChildren(canvas);
      Engine().renderToCanvas(canvas, state.payload, getActiveQrStyle(state), { width: 640 });
    }

    $("#copy_payload")?.addEventListener("click", () => handleCopyText(state.payload, "#copy_status"));
    $("#download_qr")?.addEventListener("click", async () => {
      if (!Engine()) return;
      const qrStyle = getActiveQrStyle(state);
      await Engine().downloadQRCode(state.payload, qrStyle, {
        name: "pix-brcode",
        format: qrStyle.exportFormat || "png",
      });
    });
    $("#back_to_form")?.addEventListener("click", () => {
      window.location.href = "/gerador-pix/";
    });
  }

  document.addEventListener("DOMContentLoaded", () => {
    const page = document.body.dataset.page;
    if (page === "form") mountFormPage();
    else if (page === "result") mountResultPage();
  });
})();
