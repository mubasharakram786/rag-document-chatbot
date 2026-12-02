const express = require("express");
const multer = require("multer");
const rag = require("../controllers/ragController");

const router = express.Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024 }, // 20 MB
});

router.post("/upload", upload.single("file"), rag.uploadDocument);
router.post("/ask", rag.askQuestion);
router.get("/documents", rag.listDocuments);
router.delete("/documents/:id", rag.deleteDocument);

module.exports = router;
