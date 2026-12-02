const mongoose = require("mongoose");

// One MongoDB document per text chunk. Atlas Vector Search indexes the
// `embedding` field; `documentId` lets us restrict search to one upload.
const documentChunkSchema = new mongoose.Schema(
  {
    documentId: { type: String, required: true, index: true },
    fileName: { type: String, required: true },
    chunkIndex: { type: Number, required: true },
    text: { type: String, required: true },
    embedding: { type: [Number], required: true },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Document", documentChunkSchema, "documents");
