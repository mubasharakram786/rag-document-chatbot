const OpenAI = require("openai");

// ---------- Embeddings (local, free) ----------
// Anthropic has no embeddings endpoint, so vectors are generated locally with
// all-MiniLM-L6-v2 (384 dimensions). The model (~23 MB) downloads on first use.
const EMBEDDING_MODEL = () => process.env.EMBEDDING_MODEL || "Xenova/all-MiniLM-L6-v2";
let extractorPromise;

function getExtractor() {
  if (!extractorPromise) {
    extractorPromise = import("@huggingface/transformers").then(({ pipeline }) =>
      pipeline("feature-extraction", EMBEDDING_MODEL(), { dtype: "fp32" })
    );
  }
  return extractorPromise;
}

/** Embed many texts in batches; returns an array of number[] (normalized). */
async function generateEmbeddings(texts, batchSize = 32) {
  const extractor = await getExtractor();
  const all = [];
  for (let i = 0; i < texts.length; i += batchSize) {
    const batch = texts.slice(i, i + batchSize);
    const output = await extractor(batch, { pooling: "mean", normalize: true });
    all.push(...output.tolist());
  }
  return all;
}

async function generateEmbedding(text) {
  const [embedding] = await generateEmbeddings([text]);
  return embedding;
}

// ---------- Answer generation (OpenRouter) ----------
// OpenRouter exposes an OpenAI-compatible API, so the OpenAI SDK is pointed at it.
let client;
function getClient() {
  if (!client) {
    if (!process.env.OPENROUTER_API_KEY) throw new Error("OPENROUTER_API_KEY is not set in .env");
    client = new OpenAI({
      apiKey: process.env.OPENROUTER_API_KEY,
      baseURL: "https://openrouter.ai/api/v1",
      defaultHeaders: { "X-Title": "RAG Document Chatbot" },
    });
  }
  return client;
}

const CHAT_MODEL = () => process.env.CHAT_MODEL || "google/gemma-4-31b-it:free";
// Tried in order if the primary model is rate-limited or down (comma-separated).
const FALLBACK_MODELS = () =>
  (process.env.CHAT_FALLBACK_MODELS || "nvidia/nemotron-3.5-super-vl:free")
    .split(",")
    .map((m) => m.trim())
    .filter(Boolean);

const SYSTEM_PROMPT =
  "You answer questions about the user's uploaded documents. Answer only from the provided " +
  "context. If the answer is not in the context, say you couldn't find it in the document. " +
  "Cite sources like [1], [2] where relevant. Reply in the same language and script as the " +
  "question: English → English; Roman Urdu (Urdu written in Latin letters, e.g. 'kya milta hai') → " +
  "Roman Urdu in Latin letters, never Hindi/Devanagari; Urdu script → Urdu script.";

/** Ask Claude to answer using only the retrieved context. */
async function generateAnswer(question, contextChunks) {
  const context = contextChunks
    .map((c, i) => `<source id="${i + 1}" file="${c.fileName}" chunk="${c.chunkIndex}">\n${c.text}\n</source>`)
    .join("\n");

  const response = await getClient().chat.completions.create({
    model: CHAT_MODEL(),
    models: [CHAT_MODEL(), ...FALLBACK_MODELS()], // OpenRouter-specific fallback routing
    temperature: 0.2,
    max_tokens: 2000,
    messages: [
      { role: "system", content: SYSTEM_PROMPT },
      { role: "user", content: `<context>\n${context}\n</context>\n\nQuestion: ${question}` },
    ],
  });

  const answer = response.choices?.[0]?.message?.content?.trim();
  if (!answer) throw new Error("The model returned an empty answer. Please try again.");
  return answer;
}

module.exports = { generateEmbedding, generateEmbeddings, generateAnswer };
