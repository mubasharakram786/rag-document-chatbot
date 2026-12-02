# RAG Document Chatbot

Upload a PDF or text file, then ask questions about it. Built with React, Express, MongoDB Atlas Vector Search, local embeddings, and OpenRouter (free LLMs).

## Flow

1. Upload → `pdf-parse` extracts the text
2. `utils/chunkText.js` splits it into overlapping chunks (1000 chars, 200 overlap)
3. Each chunk is embedded **locally** with `Xenova/all-MiniLM-L6-v2` (384-dim, via `@huggingface/transformers`). There is no API cost, and the ~23 MB model downloads on first use.
4. Each chunk and its embedding is saved as one document in the `documents` collection
5. Question → embedded locally → `$vectorSearch` finds the top-K chunks → an LLM on OpenRouter (default `google/gemma-4-31b-it:free`) answers from that context

## Setup

### 1. MongoDB Atlas vector index

On database `rag_chatbot`, collection `documents`, create an **Atlas Vector Search** index named `vector_index`:

```json
{
  "fields": [
    { "type": "vector", "path": "embedding", "numDimensions": 384, "similarity": "cosine" },
    { "type": "filter", "path": "documentId" }
  ]
}
```

If you change `EMBEDDING_MODEL`, update `numDimensions` to match and re-upload your documents.

If the index is missing, the backend logs a warning and falls back to in-memory cosine search. That is fine for testing but slow with a lot of data.

### 2. Backend

```bash
cd backend
cp .env.example .env   # then set MONGODB_URI and OPENROUTER_API_KEY
npm install
npm run dev        # http://localhost:5000
```

### 3. Frontend

```bash
cd frontend
npm install
npm run dev        # http://localhost:5173 (proxies /api to :5000)
```

## Configuration (`backend/.env`)

| Variable | Default | Notes |
|---|---|---|
| `MONGODB_URI` | – | Atlas connection string |
| `OPENROUTER_API_KEY` | – | From openrouter.ai → Keys |
| `CHAT_MODEL` | `google/gemma-4-31b-it:free` | Any OpenRouter model id (`:free` models cost nothing but are rate-limited) |
| `CHAT_FALLBACK_MODELS` | `nvidia/nemotron-3.5-super-vl:free` | Comma-separated; used if the main model is busy or down |
| `EMBEDDING_MODEL` | `Xenova/all-MiniLM-L6-v2` | Local embedding model |
| `CHUNK_SIZE` / `CHUNK_OVERLAP` / `TOP_K` | 1000 / 200 / 5 | Retrieval tuning |

## API

| Method | Endpoint | Body | Description |
|---|---|---|---|
| POST | `/api/upload` | multipart, field `file` | Extract, chunk, embed and store a document |
| POST | `/api/ask` | `{ question, documentId? }` | Answer a question (searches all documents if no `documentId`) |
| GET | `/api/documents` | – | List uploaded documents |
| DELETE | `/api/documents/:id` | – | Delete a document and its chunks |
| GET | `/api/health` | – | Health check |

## Notes

- Scanned or image-only PDFs have no text layer, so they need OCR first.
- Max upload size is 20 MB (`routes/ragRoutes.js`).
- Free OpenRouter models have daily request limits. If you hit them, add a few dollars of credits or switch `CHAT_MODEL` to a paid model.
- Answers come back in the language and script of the question (English, Roman Urdu, Urdu).
