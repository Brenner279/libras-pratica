const DB_NAME = "libras-em-pratica-dicionario";
const STORE_NAME = "signals";
const FEATURE_VERSION = 1;
const FEATURE_SIZE = 161;
const FRAME_LIMIT = 45;
const TARGET_FRAMES = 36;
const SAMPLE_DURATION_MS = 1500;
const SAMPLE_LIMIT = 5;
const MIN_FRAMES = 12;
const $ = id => document.getElementById(id);

const ui = {
  enable: $("translatorEnableBtn"),
  label: $("translatorLabel"),
  record: $("translatorRecordBtn"),
  hold: $("translatorHoldBtn"),
  message: $("translatorMessage"),
  cameraState: $("translatorCameraState"),
  poseState: $("translatorPoseState"),
  sampleCount: $("translatorSampleCount"),
  dictionary: $("translatorDictionary"),
  phrase: $("translatorPhrase"),
  speak: $("translatorSpeakBtn"),
  undo: $("translatorUndoBtn"),
  clearPhrase: $("translatorClearBtn"),
  export: $("translatorExportBtn"),
  import: $("translatorImportFile"),
  threshold: $("translatorThreshold"),
  thresholdValue: $("translatorThresholdValue"),
  captureProgress: $("translatorCaptureProgress")
};

let databasePromise = null;
let dictionary = [];
let enabled = false;
let cameraReady = false;
let poseReady = false;
let sampleCapture = null;
let signalCapture = null;
let phrase = [];
let lastFrameAt = 0;
let lastAcceptedAt = 0;
let lastAcceptedLabel = "";

function setMessage(message, state) {
  if (!ui.message) return;
  ui.message.textContent = message;
  ui.message.dataset.state = state || "info";
}

function updateControls() {
  if (!ui.enable) return;
  ui.enable.disabled = !cameraReady;
  ui.enable.textContent = enabled ? "Desativar modo tradutor" : "Ativar modo tradutor";
  ui.enable.setAttribute("aria-pressed", String(enabled));
  ui.record.disabled = !enabled || !poseReady || Boolean(sampleCapture) || Boolean(signalCapture);
  ui.hold.disabled = !enabled || !poseReady || Boolean(sampleCapture);
  ui.label.disabled = Boolean(sampleCapture);
  if (sampleCapture) ui.record.textContent = "Gravando amostra…";
  else ui.record.textContent = "＋ Gravar amostra";
}

function openDatabase() {
  if (databasePromise) return databasePromise;
  databasePromise = new Promise((resolve, reject) => {
    if (!("indexedDB" in window)) {
      reject(new Error("Este navegador não oferece IndexedDB."));
      return;
    }
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "id" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Falha ao abrir o dicionário local."));
    request.onblocked = () => reject(new Error("Feche outras abas do Libras em Prática e tente novamente."));
  });
  return databasePromise;
}

async function readAllSignals() {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const request = db.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).getAll();
    request.onsuccess = () => resolve(request.result || []);
    request.onerror = () => reject(request.error);
  });
}

async function saveSignal(signal) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, "readwrite");
    transaction.objectStore(STORE_NAME).put(signal);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error || new Error("Não foi possível salvar o sinal."));
  });
}

async function removeSignal(id) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, "readwrite");
    transaction.objectStore(STORE_NAME).delete(id);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
  });
}

function normalizeLabel(value) {
  return String(value || "").trim().replace(/\s+/g, " ").toLocaleUpperCase("pt-BR").slice(0, 32);
}

function createId() {
  if (window.crypto && typeof window.crypto.randomUUID === "function") return window.crypto.randomUUID();
  return "signal-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 9);
}

async function refreshDictionary() {
  try {
    dictionary = await readAllSignals();
    dictionary.sort((a, b) => a.label.localeCompare(b.label, "pt-BR"));
    renderDictionary();
  } catch (error) {
    setMessage("Não foi possível abrir o dicionário local: " + error.message, "error");
  }
}

function renderDictionary() {
  if (!ui.dictionary) return;
  ui.dictionary.replaceChildren();
  if (!dictionary.length) {
    const empty = document.createElement("p");
    empty.className = "translator-empty";
    empty.textContent = "Seu dicionário ainda está vazio. Cadastre o primeiro sinal acima.";
    ui.dictionary.appendChild(empty);
  } else {
    dictionary.forEach(signal => {
      const row = document.createElement("div");
      row.className = "translator-dictionary-row";
      const details = document.createElement("div");
      details.className = "translator-dictionary-details";
      const name = document.createElement("strong");
      name.textContent = signal.label;
      const meta = document.createElement("small");
      meta.textContent = (signal.samples || []).length + " de 5 amostras";
      details.append(name, meta);
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "translator-delete-btn";
      remove.textContent = "Remover";
      remove.setAttribute("aria-label", "Remover o sinal " + signal.label);
      remove.addEventListener("click", async () => {
        if (!window.confirm("Remover " + signal.label + " e todas as suas amostras?")) return;
        try {
          await removeSignal(signal.id);
          await refreshDictionary();
          setMessage("Sinal " + signal.label + " removido do dicionário.", "success");
        } catch (error) {
          setMessage("Não foi possível remover o sinal: " + error.message, "error");
        }
      });
      row.append(details, remove);
      ui.dictionary.appendChild(row);
    });
  }
  updateSampleCounter();
}

function updateSampleCounter() {
  const label = normalizeLabel(ui.label && ui.label.value);
  const existing = dictionary.find(item => item.label === label);
  const count = existing ? (existing.samples || []).length : 0;
  ui.sampleCount.textContent = count + " / " + SAMPLE_LIMIT + " amostras";
  ui.record.title = count >= SAMPLE_LIMIT ? "Este sinal já possui cinco amostras." : "Grave uma repetição do sinal.";
}

function getPoseVisibility(point) {
  return point && (point.visibility === undefined || point.visibility >= 0.35);
}

function getHandLabel(entry) {
  const category = Array.isArray(entry) ? entry[0] : entry;
  return String(category && (category.categoryName || category.displayName || category.label) || "").toLowerCase();
}

function buildSignalFrame(handLandmarks, handedness, poseLandmarks) {
  if (!poseLandmarks || poseLandmarks.length < 25) return null;
  const shoulderLeft = poseLandmarks[11];
  const shoulderRight = poseLandmarks[12];
  if (!getPoseVisibility(shoulderLeft) || !getPoseVisibility(shoulderRight)) return null;

  const center = {
    x: (shoulderLeft.x + shoulderRight.x) / 2,
    y: (shoulderLeft.y + shoulderRight.y) / 2,
    z: ((shoulderLeft.z || 0) + (shoulderRight.z || 0)) / 2
  };
  const shoulderWidth = Math.hypot(
    shoulderRight.x - shoulderLeft.x,
    shoulderRight.y - shoulderLeft.y,
    (shoulderRight.z || 0) - (shoulderLeft.z || 0)
  );
  if (!Number.isFinite(shoulderWidth) || shoulderWidth < 0.05) return null;

  const values = [];
  const poseIndices = [0, 7, 8, 11, 12, 13, 14, 15, 16, 23, 24];
  poseIndices.forEach(index => {
    const point = poseLandmarks[index];
    if (!getPoseVisibility(point)) {
      values.push(0, 0, 0);
      return;
    }
    values.push(
      (point.x - center.x) / shoulderWidth,
      (point.y - center.y) / shoulderWidth,
      ((point.z || 0) - center.z) / shoulderWidth
    );
  });

  let leftHand = null;
  let rightHand = null;
  const unassigned = [];
  (handLandmarks || []).forEach((hand, index) => {
    const label = getHandLabel((handedness || [])[index]);
    if (label.includes("left") && !leftHand) leftHand = hand;
    else if (label.includes("right") && !rightHand) rightHand = hand;
    else unassigned.push(hand);
  });

  if (unassigned.length) {
    unassigned.sort((a, b) => {
      const ax = a.reduce((sum, point) => sum + point.x, 0) / a.length;
      const bx = b.reduce((sum, point) => sum + point.x, 0) / b.length;
      return ax - bx;
    });
    if (!leftHand) leftHand = unassigned.shift() || null;
    if (!rightHand) rightHand = unassigned.shift() || null;
  }

  if (!leftHand && !rightHand) return null;

  [leftHand, rightHand].forEach(hand => {
    if (!hand || hand.length < 21) {
      for (let i = 0; i < 63; i++) values.push(0);
      values.push(0);
      return;
    }
    hand.forEach(point => {
      values.push(
        (point.x - center.x) / shoulderWidth,
        (point.y - center.y) / shoulderWidth,
        (point.z || 0) / shoulderWidth
      );
    });
    values.push(1);
  });

  if (values.length !== FEATURE_SIZE) return null;
  return values.map(value => Number.isFinite(value) ? value : 0);
}

function resampleFrames(frames, count) {
  if (!Array.isArray(frames) || !frames.length) return [];
  if (frames.length === 1) return Array.from({ length: count }, () => frames[0].slice());
  return Array.from({ length: count }, (_, index) => {
    const position = index * (frames.length - 1) / (count - 1);
    const start = Math.floor(position);
    const end = Math.min(frames.length - 1, start + 1);
    const fraction = position - start;
    return frames[start].map((value, feature) => value + (frames[end][feature] - value) * fraction);
  });
}

function frameDistance(first, second) {
  let sum = 0;
  for (let i = 0; i < FEATURE_SIZE; i++) {
    const difference = first[i] - second[i];
    sum += difference * difference;
  }
  return Math.sqrt(sum / FEATURE_SIZE);
}

function dynamicTimeWarping(first, second) {
  if (!first || !second || first.length < MIN_FRAMES || second.length < MIN_FRAMES) return Infinity;
  const a = resampleFrames(first, TARGET_FRAMES);
  const b = resampleFrames(second, TARGET_FRAMES);
  const rows = a.length;
  const columns = b.length;
  const band = Math.max(6, Math.ceil(TARGET_FRAMES * 0.2));
  const costs = Array.from({ length: rows + 1 }, () => {
    const row = new Float64Array(columns + 1);
    row.fill(Infinity);
    return row;
  });
  costs[0][0] = 0;

  for (let i = 1; i <= rows; i++) {
    const firstColumn = Math.max(1, i - band);
    const lastColumn = Math.min(columns, i + band);
    for (let j = firstColumn; j <= lastColumn; j++) {
      const bestPrevious = Math.min(costs[i - 1][j], costs[i][j - 1], costs[i - 1][j - 1]);
      costs[i][j] = frameDistance(a[i - 1], b[j - 1]) + bestPrevious;
    }
  }
  return costs[rows][columns] / (rows + columns);
}

async function classifySignal(frames) {
  if (!dictionary.length) {
    setMessage("O dicionário está vazio. Grave pelo menos um sinal antes de traduzir.", "warning");
    return;
  }
  let best = null;
  dictionary.forEach(signal => {
    (signal.samples || []).forEach(sample => {
      const score = dynamicTimeWarping(frames, sample.frames);
      if (!best || score < best.score) best = { label: signal.label, score: score, sampleCount: signal.samples.length };
    });
  });

  const threshold = Number(ui.threshold.value);
  if (!best || !Number.isFinite(best.score) || best.score > threshold) {
    setMessage("Nenhum sinal atingiu o limiar de confiança. Resultado descartado para evitar uma palavra aleatória.", "warning");
    return;
  }

  const now = Date.now();
  if (best.label === lastAcceptedLabel && now - lastAcceptedAt < 1000) {
    setMessage("Sinal repetido ignorado pelo intervalo de segurança. Aguarde um instante antes de sinalizar novamente.", "info");
    return;
  }

  lastAcceptedAt = now;
  lastAcceptedLabel = best.label;
  const confidence = Math.max(0, Math.min(100, Math.round((1 - best.score / threshold) * 100)));
  phrase.push(best.label);
  renderPhrase();
  setMessage("Sinal reconhecido: " + best.label + " · correspondência relativa " + confidence + "%. Foram usadas " + best.sampleCount + " gravações disponíveis.", "success");
}

function renderPhrase() {
  ui.phrase.textContent = phrase.length ? phrase.join("  ·  ") : "Os sinais reconhecidos aparecerão aqui.";
  ui.undo.disabled = phrase.length === 0;
  ui.clearPhrase.disabled = phrase.length === 0;
  ui.speak.disabled = phrase.length === 0 || !("speechSynthesis" in window);
}

function startSampleRecording() {
  if (!enabled || !poseReady || !cameraReady) return;
  const label = normalizeLabel(ui.label.value);
  if (!label) {
    setMessage("Digite a palavra ou glosa que será cadastrada antes de gravar.", "warning");
    ui.label.focus();
    return;
  }
  const existing = dictionary.find(item => item.label === label);
  const currentCount = existing ? (existing.samples || []).length : 0;
  if (currentCount >= SAMPLE_LIMIT) {
    setMessage("Este sinal já possui cinco amostras. Exporte o dicionário ou remova o sinal para recomeçar.", "warning");
    return;
  }
  sampleCapture = { label: label, frames: [], startedAt: performance.now(), lastAt: 0 };
  ui.captureProgress.style.width = "0%";
  setMessage("Gravando amostra " + (currentCount + 1) + " de " + SAMPLE_LIMIT + " para " + label + ". Execute o sinal inteiro mantendo os ombros e as mãos visíveis.", "info");
  updateControls();
  sampleCapture.timer = window.setTimeout(finishSampleRecording, SAMPLE_DURATION_MS + 250);
}

async function finishSampleRecording() {
  if (!sampleCapture) return;
  const capture = sampleCapture;
  sampleCapture = null;
  if (capture.timer) clearTimeout(capture.timer);
  updateControls();
  if (capture.frames.length < MIN_FRAMES) {
    ui.captureProgress.style.width = "0%";
    setMessage("Amostra incompleta: foram capturados poucos quadros. Confira a câmera, mantenha os ombros visíveis e tente novamente.", "warning");
    return;
  }

  try {
    const existing = dictionary.find(item => item.label === capture.label);
    const signal = existing || {
      id: createId(),
      label: capture.label,
      schemaVersion: FEATURE_VERSION,
      samples: [],
      createdAt: new Date().toISOString()
    };
    if (signal.samples.length >= SAMPLE_LIMIT) {
      setMessage("O limite de cinco amostras para este sinal já foi atingido.", "warning");
      return;
    }
    const elapsed = Math.max(1, performance.now() - capture.startedAt);
    signal.samples.push({
      fps: Math.round(capture.frames.length / (elapsed / 1000)),
      frames: capture.frames,
      recordedAt: new Date().toISOString()
    });
    signal.updatedAt = new Date().toISOString();
    await saveSignal(signal);
    await refreshDictionary();
    ui.captureProgress.style.width = "100%";
    setMessage("Amostra " + signal.samples.length + " de " + SAMPLE_LIMIT + " salva para " + signal.label + ". Grave pelo menos três repetições, variando um pouco a velocidade do gesto.", "success");
  } catch (error) {
    setMessage("Falha ao salvar a amostra no IndexedDB: " + error.message, "error");
  }
}

function beginSignalCapture(event) {
  if (!enabled || !poseReady || !cameraReady || signalCapture || sampleCapture || !dictionary.length) {
    if (!dictionary.length) setMessage("Cadastre um ou mais sinais antes de usar o reconhecimento.", "warning");
    return;
  }
  if (event && event.cancelable) event.preventDefault();
  signalCapture = { frames: [], startedAt: performance.now(), lastAt: 0 };
  ui.hold.classList.add("is-recording");
  ui.hold.textContent = "Sinal em captura — solte para reconhecer";
  setMessage("Execute o sinal agora. O sistema está reunindo até 45 quadros normalizados pelo centro dos ombros.", "info");
  updateControls();
}

async function endSignalCapture() {
  if (!signalCapture) return;
  const capture = signalCapture;
  signalCapture = null;
  ui.hold.classList.remove("is-recording");
  ui.hold.textContent = "Segurar para sinalizar";
  updateControls();
  if (capture.frames.length < MIN_FRAMES) {
    setMessage("Movimento muito curto ou corpo não localizado. Tente novamente mostrando os ombros e as mãos.", "warning");
    return;
  }
  setMessage("Comparando a sequência com as amostras do dicionário usando DTW…", "info");
  await classifySignal(capture.frames);
}

function exportDictionary() {
  const payload = {
    format: "libras-em-pratica-dictionary",
    version: FEATURE_VERSION,
    exportedAt: new Date().toISOString(),
    featureSize: FEATURE_SIZE,
    signals: dictionary
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "dicionario-libras-em-pratica.json";
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  setMessage("Dicionário exportado em JSON. Guarde uma cópia para não perder as gravações.", "success");
}

function validateImportedSignal(signal) {
  if (!signal || typeof signal.label !== "string" || !Array.isArray(signal.samples)) return false;
  if (!normalizeLabel(signal.label) || signal.samples.length < 1 || signal.samples.length > SAMPLE_LIMIT) return false;
  return signal.samples.every(sample =>
    sample && Number.isFinite(Number(sample.fps)) && Array.isArray(sample.frames) &&
    sample.frames.length >= MIN_FRAMES && sample.frames.length <= FRAME_LIMIT &&
    sample.frames.every(frame => Array.isArray(frame) && frame.length === FEATURE_SIZE &&
      frame.every(value => typeof value === "number" && Number.isFinite(value)))
  );
}

async function importDictionary(file) {
  if (!file) return;
  try {
    const payload = JSON.parse(await file.text());
    if (payload.format !== "libras-em-pratica-dictionary" || payload.version !== FEATURE_VERSION ||
        payload.featureSize !== FEATURE_SIZE || !Array.isArray(payload.signals) || payload.signals.length > 100) {
      throw new Error("O arquivo não corresponde ao formato do dicionário desta versão.");
    }
    const valid = payload.signals.filter(validateImportedSignal);
    if (!valid.length) throw new Error("Nenhum sinal válido foi encontrado no arquivo.");
    const mergedByLabel = new Map(dictionary.map(item => [item.label, item]));

    for (const imported of valid) {
      const label = normalizeLabel(imported.label);
      const existing = mergedByLabel.get(label);
      if (!existing && mergedByLabel.size >= 100) continue;
      const merged = existing || {
        id: createId(),
        label: label,
        schemaVersion: FEATURE_VERSION,
        samples: [],
        createdAt: new Date().toISOString()
      };
      imported.samples.forEach(sample => {
        if (merged.samples.length < SAMPLE_LIMIT) {
          merged.samples.push({
            fps: Number(sample.fps) || 30,
            frames: sample.frames,
            recordedAt: sample.recordedAt || new Date().toISOString()
          });
        }
      });
      merged.updatedAt = new Date().toISOString();
      await saveSignal(merged);
      mergedByLabel.set(label, merged);
    }
    await refreshDictionary();
    setMessage(valid.length + " sinal(is) importado(s). Foram mantidas no máximo cinco amostras por palavra.", "success");
  } catch (error) {
    setMessage("Não foi possível importar o JSON: " + error.message, "error");
  } finally {
    ui.import.value = "";
  }
}

function speakPhrase() {
  if (!phrase.length || !("speechSynthesis" in window)) return;
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(phrase.join(" "));
  utterance.lang = "pt-BR";
  window.speechSynthesis.speak(utterance);
}

export function initSignTranslator() {
  if (!ui.enable) return;
  ui.enable.addEventListener("click", () => {
    if (!cameraReady) return;
    enabled = !enabled;
    if (!enabled) {
      if (sampleCapture && sampleCapture.timer) clearTimeout(sampleCapture.timer);
      sampleCapture = null;
      signalCapture = null;
      ui.hold.classList.remove("is-recording");
      ui.hold.textContent = "Segurar para sinalizar";
      setMessage("Modo tradutor desativado. O modo de prática do alfabeto continua disponível.", "info");
    } else {
      setMessage("Preparando o rastreamento corporal. Aguarde a confirmação antes de gravar sinais.", "info");
    }
    updateControls();
  });

  ui.label.addEventListener("input", updateSampleCounter);
  ui.record.addEventListener("click", startSampleRecording);
  ui.hold.addEventListener("pointerdown", beginSignalCapture);
  window.addEventListener("pointerup", endSignalCapture);
  window.addEventListener("pointercancel", endSignalCapture);
  ui.hold.addEventListener("keydown", event => {
    if ((event.key === " " || event.key === "Enter") && !event.repeat) beginSignalCapture(event);
  });
  window.addEventListener("keyup", event => {
    if (event.key === " " || event.key === "Enter") endSignalCapture();
  });
  ui.threshold.addEventListener("input", () => {
    ui.thresholdValue.textContent = Number(ui.threshold.value).toFixed(2);
  });
  ui.speak.addEventListener("click", speakPhrase);
  ui.undo.addEventListener("click", () => { phrase.pop(); renderPhrase(); });
  ui.clearPhrase.addEventListener("click", () => { phrase = []; renderPhrase(); });
  ui.export.addEventListener("click", exportDictionary);
  ui.import.addEventListener("change", () => importDictionary(ui.import.files && ui.import.files[0]));

  ui.thresholdValue.textContent = Number(ui.threshold.value).toFixed(2);
  ui.captureProgress.style.width = "0%";
  renderPhrase();
  updateControls();
  refreshDictionary();
}

export function isSignTranslatorEnabled() {
  return enabled && cameraReady;
}

export function setSignTranslatorCameraReady(ready) {
  cameraReady = Boolean(ready);
  if (!cameraReady) {
    enabled = false;
    poseReady = false;
    if (sampleCapture && sampleCapture.timer) clearTimeout(sampleCapture.timer);
    sampleCapture = null;
    signalCapture = null;
  }
  ui.cameraState.textContent = cameraReady ? "Câmera ativa" : "Aguardando câmera";
  ui.enable.disabled = !cameraReady;
  updateControls();
}

export function setSignTranslatorPoseState(state, message) {
  if (state === "ready") {
    poseReady = true;
    ui.poseState.textContent = "Modelo corporal pronto";
    setMessage("Rastreamento corporal pronto. Cadastre três a cinco gravações do mesmo sinal.", "success");
  } else if (state === "loading") {
    poseReady = false;
    ui.poseState.textContent = "Carregando modelo corporal…";
    setMessage("Carregando o modelo de postura para localizar ombros, tronco e articulações. Na primeira instalação, os arquivos precisam estar disponíveis localmente.", "info");
  } else {
    poseReady = false;
    enabled = false;
    ui.poseState.textContent = "Modelo corporal indisponível";
    setMessage("Não foi possível iniciar o rastreamento corporal: " + (message || "erro desconhecido"), "error");
  }
  updateControls();
}

export function feedSignTranslatorFrame(data) {
  if (!enabled || !poseReady) return;
  const now = Number(data.timestamp) || performance.now();
  if (now - lastFrameAt < 33) return;
  lastFrameAt = now;

  const frame = buildSignalFrame(data.handLandmarks, data.handedness, data.poseLandmarks);
  if (!frame) {
    if (sampleCapture || signalCapture) ui.poseState.textContent = "Mostre ombros e ao menos uma mão";
    return;
  }
  ui.poseState.textContent = "Ombros e mãos localizados";

  if (sampleCapture && now - sampleCapture.lastAt >= 33) {
    if (sampleCapture.frames.length < FRAME_LIMIT) sampleCapture.frames.push(frame);
    sampleCapture.lastAt = now;
    const progress = Math.min(100, ((now - sampleCapture.startedAt) / SAMPLE_DURATION_MS) * 100);
    ui.captureProgress.style.width = progress + "%";
    if (progress >= 100) finishSampleRecording();
  }

  if (signalCapture && now - signalCapture.lastAt >= 33) {
    signalCapture.frames.push(frame);
    signalCapture.lastAt = now;
    if (signalCapture.frames.length > FRAME_LIMIT) signalCapture.frames.shift();
  }
}

export function stopSignTranslator() {
  enabled = false;
  cameraReady = false;
  poseReady = false;
  if (sampleCapture && sampleCapture.timer) clearTimeout(sampleCapture.timer);
  sampleCapture = null;
  signalCapture = null;
  if (ui.hold) {
    ui.hold.classList.remove("is-recording");
    ui.hold.textContent = "Segurar para sinalizar";
  }
  if (ui.cameraState) ui.cameraState.textContent = "Aguardando câmera";
  if (ui.poseState) ui.poseState.textContent = "Modelo corporal não iniciado";
  if (ui.message) setMessage("Ative a câmera e o modo tradutor para começar.", "info");
  updateControls();
}

initSignTranslator();
