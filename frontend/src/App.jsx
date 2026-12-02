import { useEffect, useState } from "react";
import FileUpload from "./components/FileUpload.jsx";
import Chat from "./components/Chat.jsx";

export default function App() {
  const [documents, setDocuments] = useState([]);
  const [selectedId, setSelectedId] = useState(""); // "" = search all documents

  const loadDocuments = async () => {
    try {
      const res = await fetch("/api/documents");
      if (res.ok) setDocuments(await res.json());
    } catch {
      /* backend not reachable yet */
    }
  };

  useEffect(() => {
    loadDocuments();
  }, []);

  const handleUploaded = (doc) => {
    setSelectedId(doc.documentId);
    loadDocuments();
  };

  const handleDelete = async (id) => {
    await fetch(`/api/documents/${id}`, { method: "DELETE" });
    if (selectedId === id) setSelectedId("");
    loadDocuments();
  };

  return (
    <div className="app">
      <aside className="sidebar">
        <h1>📄 Document Chatbot</h1>
        <FileUpload onUploaded={handleUploaded} />

        <h2>Documents</h2>
        <ul className="doc-list">
          <li className={selectedId === "" ? "active" : ""} onClick={() => setSelectedId("")}>
            All documents
          </li>
          {documents.map((d) => (
            <li
              key={d.documentId}
              className={selectedId === d.documentId ? "active" : ""}
              onClick={() => setSelectedId(d.documentId)}
              title={`${d.chunks} chunks`}
            >
              <span className="doc-name">{d.fileName}</span>
              <button
                className="delete"
                onClick={(e) => {
                  e.stopPropagation();
                  handleDelete(d.documentId);
                }}
                aria-label={`Delete ${d.fileName}`}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      </aside>

      <main className="main">
        <Chat documentId={selectedId} />
      </main>
    </div>
  );
}
