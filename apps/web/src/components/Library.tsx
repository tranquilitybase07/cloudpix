/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useState } from "react";
import axios from "axios";

type LibraryItem = {
  id: string;
  createdAt: string;
  imageUrl: string;
  captions: string[];
  s3Key: string;
};

type Props = {
  token: string | null;
  onRequireAuth?: () => void;
};

export default function Library({ token, onRequireAuth }: Props) {
  const [items, setItems] = useState<LibraryItem[]>([]);
  const [loading, setLoading] = useState(false);

  const load = async () => {
    if (!token) return;
    try {
      setLoading(true);
      const { data } = await axios.get<{ items: LibraryItem[] }>(
        "/api/library"
      );
      setItems(data.items || []);
    } catch (e: any) {
      alert(e?.response?.data?.error || e.message || "Failed to load library");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (token) load();
  }, [token]);

  const toast = (msg: string) => {
    const el = document.createElement("div");
    el.textContent = msg;
    Object.assign(el.style, {
      position: "fixed",
      bottom: "24px",
      right: "24px",
      padding: "10px 14px",
      background: "#111827",
      color: "#fff",
      borderRadius: "12px",
      boxShadow: "0 10px 24px rgba(0,0,0,.18)",
      zIndex: "9999",
      fontWeight: "600",
    });
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 1200);
  };

  const copy = async (text: string) => {
    if (!text) return;
    await navigator.clipboard.writeText(text);
    toast("Copied");
  };

  const copyAll = async (caps: string[]) => {
    const text = (caps || []).filter(Boolean).join("\n");
    if (!text) return;
    await navigator.clipboard.writeText(text);
    toast("All captions copied");
  };

  if (!token) {
    return (
      <section className="card">
        <div className="card-body">
          <div className="section-title">My Library</div>
          <p style={{ color: "var(--text-dim)" }}>
            You’re not signed in.{" "}
            <button className="btn btn-primary" onClick={onRequireAuth}>
              Sign in to view
            </button>
          </p>
        </div>
      </section>
    );
  }

  return (
    <section className="card">
      <div className="card-body">
        <div className="lib-header">
          <div className="section-title">My Library</div>
          <button className="btn" onClick={load} disabled={loading}>
            Refresh
          </button>
        </div>

        {loading ? (
          <div className="list">
            <div className="list-skel skeleton" />
            <div className="list-skel skeleton" />
            <div className="list-skel skeleton" />
          </div>
        ) : items.length === 0 ? (
          <div style={{ color: "var(--text-dim)", marginTop: 8 }}>
            No items yet. Upload your first photo!
          </div>
        ) : (
          <div className="list">
            {items.map((it) => (
              <details key={it.id} className="list-item">
                <summary className="list-row" aria-label="Expand item">
                  <div className="thumb-mini">
                    <img
                      src={it.imageUrl}
                      alt="uploaded"
                      loading="lazy"
                      decoding="async"
                    />
                  </div>

                  <div className="row-main">
                    <div className="row-cap" title={it.captions?.[0] || ""}>
                      {it.captions?.[0] || "—"}
                    </div>
                    <div className="row-meta">
                      {new Date(it.createdAt).toLocaleString()}
                    </div>
                  </div>

                  <div className="row-expander" aria-hidden="true">
                    <span className="chev">▸</span>
                  </div>
                </summary>

                <div className="list-body">
                  <div className="list-actions">
                    <button
                      className="btn"
                      onClick={() => copyAll(it.captions || [])}
                    >
                      Copy all
                    </button>
                  </div>

                  <ul className="caps-grid" role="list">
                    {(it.captions || []).map((c, idx) => (
                      <li key={idx} className="cap-card">
                        <div className="cap-card-text" title={c}>
                          {c}
                        </div>
                        <button
                          className="btn cap-card-copy"
                          onClick={() => copy(c)}
                        >
                          Copy
                        </button>
                      </li>
                    ))}
                  </ul>

                  <div className="list-footer">
                    <a
                      className="btn"
                      href={it.imageUrl}
                      target="_blank"
                      rel="noreferrer"
                    >
                      View image
                    </a>
                  </div>
                </div>
              </details>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
