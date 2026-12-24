const els = {
  provider: document.getElementById("provider"),
  apiKey: document.getElementById("apiKey"),
  endpoint: document.getElementById("endpoint"),
  voiceId: document.getElementById("voiceId"),
  modelId: document.getElementById("modelId"),
  lang: document.getElementById("lang"),
  maxSec: document.getElementById("maxSec"),
  textInput: document.getElementById("textInput"),
  generateBtn: document.getElementById("generateBtn"),
  downloadLink: document.getElementById("downloadLink"),
  status: document.getElementById("status"),
  player: document.getElementById("player"),
};

// Simpan API key lokal (opsional; hindari di perangkat publik)
els.apiKey.value = localStorage.getItem("tts_api_key") || "";
els.apiKey.addEventListener("change", () => {
  localStorage.setItem("tts_api_key", els.apiKey.value.trim());
});

function splitSentences(text) {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return [];
  return clean.match(/[^.!?]+[.!?]*\s*/g)?.map((s) => s.trim()).filter(Boolean) || [clean];
}

function groupChunks(sentences, maxChars = 280) {
  const chunks = [];
  let current = "";
  for (const s of sentences) {
    if ((current + " " + s).trim().length <= maxChars) {
      current = (current + " " + s).trim();
    } else {
      if (current) chunks.push(current);
      current = s;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

async function fetchTTSChunk(text) {
  const provider = els.provider.value;
  const apiKey = els.apiKey.value.trim();
  const voiceId = els.voiceId.value.trim();
  const modelId = els.modelId.value.trim();
  const languageCode = els.lang.value.trim();

  if (provider === "elevenlabs") {
    const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "xi-api-key": apiKey,
      },
      body: JSON.stringify({
        text,
        model_id: modelId || "eleven_v4",
        language_code: languageCode || undefined,
      }),
    });
    if (!res.ok) throw new Error(`ElevenLabs error ${res.status}: ${await res.text()}`);
    return await res.arrayBuffer();
  }

  // Adapter generic untuk proxy / endpoint TTS lain (mis. Gemini TTS wrapper / OpenAI-compatible)
  const endpoint = els.endpoint.value.trim();
  if (!endpoint) throw new Error("Isi Endpoint URL untuk mode Custom/Proxy.");
  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
    },
    body: JSON.stringify({ text, voice: voiceId, model: modelId, language: languageCode }),
  });
  if (!res.ok) throw new Error(`Custom TTS error ${res.status}: ${await res.text()}`);
  return await res.arrayBuffer();
}

async function getAudioDurationSec(arrayBuffer) {
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  try {
    const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
    return decoded.duration;
  } finally {
    await ctx.close();
  }
}

els.generateBtn.addEventListener("click", async () => {
  const rawText = els.textInput.value.trim();
  const maxSec = Math.min(60, Math.max(10, Number(els.maxSec.value) || 60));
  if (!rawText) return;

  els.generateBtn.disabled = true;
  els.downloadLink.classList.add("disabled");

  try {
    const sentences = splitSentences(rawText);
    const chunks = groupChunks(sentences);
    const acceptedBuffers = [];
    let totalSec = 0;

    for (let i = 0; i < chunks.length; i++) {
      els.status.textContent = `Generating chunk ${i + 1}/${chunks.length}...`;
      const buf = await fetchTTSChunk(chunks[i]);
      const dur = await getAudioDurationSec(buf);

      if (totalSec + dur > maxSec && acceptedBuffers.length > 0) {
        els.status.textContent = `Dihentikan di batas kalimat lengkap (${totalSec.toFixed(1)}s / ${maxSec}s) agar tidak terpotong.`;
        break;
      }
      acceptedBuffers.push(buf);
      totalSec += dur;
    }

    // Gabungkan byte MP3 (untuk hasil final produksi, gunakan ffmpeg.wasm / backend agar frame MP3 & Xing header bersih)
    const mergedBlob = new Blob(acceptedBuffers, { type: "audio/mpeg" });
    const url = URL.createObjectURL(mergedBlob);

    els.player.src = url;
    els.downloadLink.href = url;
    els.downloadLink.classList.remove("disabled");
    els.status.textContent = `Selesai! Total durasi ~${totalSec.toFixed(1)} detik (maks ${maxSec}s).`;
  } catch (err) {
    els.status.textContent = `Error: ${err.message}`;
  } finally {
    els.generateBtn.disabled = false;
  }
});
