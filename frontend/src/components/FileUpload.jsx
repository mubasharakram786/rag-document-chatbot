import { useState } from "react";

export default function FileUpload({ onUploaded }) {
  const [file, setFile] = useState(null);
  const [status, setStatus] = useState("");
  const [loading, setLoading] = useState(false);

  const handleUpload = async (e) => {
    e.preventDefault();
    if (!file) return;

    const formData = new FormData();
    formData.append("file", file);

    setLoading(true);
    setStatus("Uploading & processing…");
    try {
      const res = await fetch("/api/upload", { method: "POST", body: formData });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Upload failed");
      setStatus(`✅ ${data.fileName} — ${data.chunks} chunks indexed`);
      setFile(null);
      e.target.reset();
      onUploaded?.(data);
    } catch (err) {
      setStatus(`❌ ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  return (
    <form className="upload" onSubmit={handleUpload}>
      <input
        type="file"
        accept=".pdf,.txt,.md,.csv,application/pdf,text/plain"
        onChange={(e) => setFile(e.target.files[0] || null)}
        disabled={loading}
      />
      <button type="submit" disabled={!file || loading}>
        {loading ? "Processing…" : "Upload"}
      </button>
      {status && <p className="status">{status}</p>}
    </form>
  );
}
