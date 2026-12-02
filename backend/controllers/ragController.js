const crypto = require("crypto");
const path = require("path");
// Require the lib file directly: pdf-parse@1.1.1's index.js runs debug code when loaded.
const pdfParse = require("pdf-parse/lib/pdf-parse.js");
const Document = require("../models/Document");
const chunkText = require("../utils/chunkText");
const { generateEmbedding, generateEmbeddings, generateAnswer } = require("../services/aiService");

const num = (v, d) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : d);

async function extractText(file) {
  const ext = path.extname(file.originalname).toLowerCase();
  if (file.mimetype === "application/pdf" || ext === ".pdf") {
    const data = await pdfParse(file.buffer);
    return data.text;
  }
  if (file.mimetype.startsWith("text/") || [".txt", ".md", ".csv"].includes(ext)) {
    return file.buffer.toString("utf8");
  }
  const err = new Error("Unsupported file type. Upload a PDF or text file.");
  err.status = 400;
  throw err;
}

// Steps 1-5: upload -> extract -> chunk -> embed -> store
exports.uploadDocument = async (req, res, next) => {
  try {
    if (!req.file) return res.status(400).json({ error: "No file uploaded (field name: 'file')." });

    const text = await extractText(req.file);
    const chunks = chunkText(text, num(process.env.CHUNK_SIZE, 1000), num(process.env.CHUNK_OVERLAP, 200));
    if (chunks.length === 0) {
      return res.status(400).json({ error: "No extractable text found (scanned PDFs need OCR)." });
    }

    const embeddings = await generateEmbeddings(chunks);
    const documentId = crypto.randomUUID();
    const fileName = req.file.originalname;

    await Document.insertMany(
      chunks.map((chunk, i) => ({ documentId, fileName, chunkIndex: i, text: chunk, embedding: embeddings[i] }))
    );

    res.status(201).json({ documentId, fileName, chunks: chunks.length, characters: text.length });
  } catch (err) {
    next(err);
  }
};

// Steps 6-10: question -> embed -> vector search -> LLM answer
exports.askQuestion = async (req, res, next) => {
  try {
    const { question, documentId } = req.body || {};
    if (!question || !question.trim()) return res.status(400).json({ error: "Question is required." });

    const queryVector = await generateEmbedding(question.trim());
    const topK = num(process.env.TOP_K, 5);
    const chunks = await searchChunks(queryVector, documentId, topK);

    if (chunks.length === 0) {
      return res.json({ answer: "No document content found. Please upload a document first.", sources: [] });
    }

    const answer = await generateAnswer(question.trim(), chunks);
    res.json({
      answer,
      sources: chunks.map((c, i) => ({
        ref: i + 1,
        fileName: c.fileName,
        chunkIndex: c.chunkIndex,
        score: c.score,
        preview: c.text.slice(0, 200),
      })),
    });
  } catch (err) {
    next(err);
  }
};

exports.listDocuments = async (req, res, next) => {
  try {
    const docs = await Document.aggregate([
      { $group: { _id: "$documentId", fileName: { $first: "$fileName" }, chunks: { $sum: 1 }, createdAt: { $min: "$createdAt" } } },
      { $sort: { createdAt: -1 } },
      { $project: { _id: 0, documentId: "$_id", fileName: 1, chunks: 1, createdAt: 1 } },
    ]);
    res.json(docs);
  } catch (err) {
    next(err);
  }
};

exports.deleteDocument = async (req, res, next) => {
  try {
    const { deletedCount } = await Document.deleteMany({ documentId: req.params.id });
    if (!deletedCount) return res.status(404).json({ error: "Document not found." });
    res.json({ deleted: deletedCount });
  } catch (err) {
    next(err);
  }
};

/**
 * Atlas Vector Search ($vectorSearch). Falls back to in-memory cosine similarity
 * if the index isn't set up, or if it returns nothing (Atlas indexes new chunks
 * a few seconds after insert, so a question asked right after upload can miss).
 */
async function searchChunks(queryVector, documentId, topK) {
  const filter = documentId ? { documentId } : undefined;
  const results = await vectorSearch(queryVector, filter, topK);
  if (results.length > 0) return results;

  const docs = await Document.find(filter || {}, { fileName: 1, chunkIndex: 1, text: 1, embedding: 1 }).lean();
  return docs
    .map((d) => ({ fileName: d.fileName, chunkIndex: d.chunkIndex, text: d.text, score: cosine(queryVector, d.embedding) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);
}

async function vectorSearch(queryVector, filter, topK) {
  try {
    return await Document.aggregate([
      {
        $vectorSearch: {
          index: process.env.VECTOR_INDEX_NAME || "vector_index",
          path: "embedding",
          queryVector,
          numCandidates: Math.max(topK * 20, 100),
          limit: topK,
          ...(filter && { filter }),
        },
      },
      { $project: { _id: 0, fileName: 1, chunkIndex: 1, text: 1, score: { $meta: "vectorSearchScore" } } },
    ]);
  } catch (err) {
    console.warn(`$vectorSearch failed (${err.message}). Falling back to in-memory cosine search.`);
    return [];
  }
}

function cosine(a, b) {
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return dot / (Math.sqrt(na) * Math.sqrt(nb) || 1);
}
