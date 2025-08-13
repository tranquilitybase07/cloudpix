/* eslint-disable @typescript-eslint/no-unused-vars */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import axios from "axios";
import "./App.css";
import Library from "./components/Library";

type CaptionResponse = {
  id?: string;
  createdAt?: string;
  imageUrl: string;
  captions: string[];
};

type Tone = "playful" | "witty" | "romantic" | "minimal" | "edgy" | "wholesome";
type Emojis = "none" | "light" | "medium";

type LibraryItem = {
  id: string;
  createdAt: string;
  imageUrl: string;
  captions: string[];
  s3Key: string;
};

type View = "upload" | "library";

export default function App() {
  // --- Auth state ---
  const [token, setToken] = useState<string | null>(() =>
    localStorage.getItem("token")
  );
  const [email, setEmail] = useState<string | null>(() =>
    localStorage.getItem("email")
  );
  const [showAuth, setShowAuth] = useState(false);
  const [authMode, setAuthMode] = useState<"login" | "signup">("signup");
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");

  // --- Nav state ---
  const [view, setView] = useState<View>("upload");

  // --- Upload state (same as before) ---
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [imgLoaded, setImgLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<CaptionResponse | null>(null);
  const [chosen, setChosen] = useState<string>("");
  const [dragOver, setDragOver] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  // Advanced (LLM)
  const [llm, setLlm] = useState(true);
  const [tone, setTone] = useState<Tone>("playful");
  const [emojis, setEmojis] = useState<Emojis>("light");
  const [count, setCount] = useState(10);
  const [hashtags, setHashtags] = useState(false);
  const [maxWords, setMaxWords] = useState(10);
  const [brandVoice, setBrandVoice] = useState("");

  // --- Library state ---
  const [library, setLibrary] = useState<LibraryItem[]>([]);
  const [libLoading, setLibLoading] = useState(false);

  // attach/remove auth header
  useEffect(() => {
    if (token)
      axios.defaults.headers.common["Authorization"] = `Bearer ${token}`;
    else delete axios.defaults.headers.common["Authorization"];
  }, [token]);

  const openAuth = (mode: "login" | "signup") => {
    setAuthMode(mode);
    setShowAuth(true);
  };

  const logout = () => {
    setToken(null);
    setEmail(null);
    localStorage.removeItem("token");
    localStorage.removeItem("email");
  };

  const doAuth = async () => {
    try {
      const url =
        authMode === "signup" ? "/api/auth/signup" : "/api/auth/login";
      const { data } = await axios.post(url, {
        email: authEmail.trim(),
        password: authPassword,
      });
      const t = data.token as string;
      setToken(t);
      setEmail(data.email);
      localStorage.setItem("token", t);
      localStorage.setItem("email", data.email);
      setShowAuth(false);
      setAuthEmail("");
      setAuthPassword("");
    } catch (e: any) {
      alert(e?.response?.data?.error || e.message || "Auth failed");
    }
  };

  const handleSetFile = (f: File | null) => {
    setFile(f);
    setResult(null);
    setChosen("");
    setImgLoaded(false);
    setPreview(f ? URL.createObjectURL(f) : null);
  };

  const pickFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    handleSetFile(e.target.files?.[0] || null);
  };

  const onDrop = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragOver(false);
    const f = e.dataTransfer.files?.[0] || null;
    if (f && f.type.startsWith("image/")) handleSetFile(f);
  }, []);
  const onDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragOver(true);
  };
  const onDragLeave = () => setDragOver(false);

  const upload = async () => {
    if (!file) return;
    if (!token) {
      openAuth("signup");
      return;
    } // require auth
    setLoading(true);
    setResult(null);
    setChosen("");
    try {
      const form = new FormData();
      form.append("photo", file);

      const qs = new URLSearchParams();
      if (llm) {
        qs.set("mode", "llm");
        qs.set("tone", tone);
        qs.set("emojis", emojis);
        qs.set("count", String(Math.max(3, Math.min(20, count))));
        qs.set("hashtags", String(!!hashtags));
        qs.set("maxWords", String(Math.max(6, Math.min(18, maxWords))));
        if (brandVoice.trim()) qs.set("brandVoice", brandVoice.trim());
      }

      const url = `/api/upload${qs.toString() ? `?${qs.toString()}` : ""}`;
      const { data } = await axios.post<CaptionResponse>(url, form, {
        headers: { "Content-Type": "multipart/form-data" },
      });

      setResult(data);
      setChosen(data.captions?.[0] || "");
      // After upload, refresh library quickly (best-effort)
      loadLibrary(false);
    } catch (e: any) {
      alert(e?.response?.data?.error || e.message || "Upload failed");
    } finally {
      setLoading(false);
    }
  };

  const copy = async (text?: string) => {
    const t = (text ?? chosen) || "";
    if (!t) return;
    await navigator.clipboard.writeText(t);
    const msg = document.createElement("div");
    msg.textContent = "Copied";
    Object.assign(msg.style, {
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
    document.body.appendChild(msg);
    setTimeout(() => msg.remove(), 1200);
  };

  const loadLibrary = async (showErrors = true) => {
    if (!token) return;
    try {
      setLibLoading(true);
      const { data } = await axios.get<{ items: LibraryItem[] }>(
        "/api/library"
      );
      setLibrary(data.items || []);
    } catch (e: any) {
      if (showErrors)
        alert(
          e?.response?.data?.error || e.message || "Failed to load library"
        );
    } finally {
      setLibLoading(false);
    }
  };

  useEffect(() => {
    if (view === "library" && token) loadLibrary();
  }, [view, token]);

  const hasResult = !!result;
  const showRight = loading || hasResult;
  const dropzoneClasses = useMemo(
    () => ["dropzone", dragOver ? "dragover" : ""].join(" "),
    [dragOver]
  );

  return (
    <div className="shell">
      <div className="container">
        {/* Hero */}
        <div className="hero">
          <h1>CloudPix</h1>
          <p>AI-captioned photo sharing — clean, fast, and simple.</p>
        </div>

        {/* Layout with sidebar */}
        <div className="app-layout">
          {/* Sidebar */}
          <aside className="sidebar">
            <h2 className="side-title">Menu</h2>
            <div className="nav">
              <button
                className={`nav-btn ${view === "upload" ? "active" : ""}`}
                onClick={() => setView("upload")}
              >
                📤 Upload
              </button>
              <button
                className={`nav-btn ${view === "library" ? "active" : ""}`}
                onClick={() => setView("library")}
                disabled={!token}
                title={!token ? "Sign in to view your library" : ""}
              >
                🖼️ My Library
              </button>
              {!token ? (
                <button className="nav-btn" onClick={() => openAuth("signup")}>
                  🔐 Sign In / Sign Up
                </button>
              ) : (
                <button className="nav-btn" onClick={logout}>
                  🚪 Log out
                </button>
              )}
            </div>

            <div className="user-box">
              <div style={{ fontWeight: 700 }}>Account</div>
              <div>{email || "Not signed in"}</div>
            </div>
          </aside>

          {/* Main content */}
          <main className="grid" style={{ alignSelf: "start" }}>
            {view === "upload" && (
              <div className={`grid ${showRight ? "grid-2" : ""}`}>
                {/* Left: Upload + Advanced panel */}
                <section className="card">
                  <div className="card-body grid" style={{ gap: 16 }}>
                    <div className="section-title">Upload a photo</div>

                    <div
                      className={dropzoneClasses}
                      onDrop={onDrop}
                      onDragOver={onDragOver}
                      onDragLeave={onDragLeave}
                      onClick={() => inputRef.current?.click()}
                      role="button"
                      aria-label="Upload image"
                    >
                      <div style={{ fontWeight: 700 }}>
                        Drag & drop or click to upload
                      </div>
                      <div style={{ color: "var(--text-dim)", fontSize: 13 }}>
                        JPG, PNG, HEIC — up to 10MB
                      </div>
                      <input
                        ref={inputRef}
                        type="file"
                        accept="image/*"
                        onChange={pickFile}
                        style={{ display: "none" }}
                      />
                    </div>

                    {/* Advanced AI panel */}
                    <div className="card" style={{ borderStyle: "dashed" }}>
                      <div className="card-body grid" style={{ gap: 12 }}>
                        <div className="section-title">
                          Advanced (AI captions)
                        </div>

                        <label
                          className="radio-card"
                          style={{ alignItems: "center" }}
                        >
                          <input
                            type="checkbox"
                            checked={llm}
                            onChange={(e) => setLlm(e.target.checked)}
                            disabled={loading}
                          />
                          <span>Use AI captions (LLM)</span>
                        </label>

                        {llm && (
                          <div className="grid" style={{ gap: 12 }}>
                            <div
                              style={{
                                display: "grid",
                                gridTemplateColumns: "1fr 1fr 1fr",
                                gap: 12,
                              }}
                            >
                              <div>
                                <div
                                  style={{ fontWeight: 600, marginBottom: 6 }}
                                >
                                  Tone
                                </div>
                                <select
                                  className="input"
                                  value={tone}
                                  onChange={(e) =>
                                    setTone(e.target.value as Tone)
                                  }
                                  disabled={loading}
                                >
                                  <option value="playful">Playful</option>
                                  <option value="witty">Witty</option>
                                  <option value="romantic">Romantic</option>
                                  <option value="minimal">Minimal</option>
                                  <option value="edgy">Edgy</option>
                                  <option value="wholesome">Wholesome</option>
                                </select>
                              </div>
                              <div>
                                <div
                                  style={{ fontWeight: 600, marginBottom: 6 }}
                                >
                                  Emojis
                                </div>
                                <select
                                  className="input"
                                  value={emojis}
                                  onChange={(e) =>
                                    setEmojis(e.target.value as Emojis)
                                  }
                                  disabled={loading}
                                >
                                  <option value="none">None</option>
                                  <option value="light">Light</option>
                                  <option value="medium">Medium</option>
                                </select>
                              </div>
                              <div>
                                <div
                                  style={{ fontWeight: 600, marginBottom: 6 }}
                                >
                                  Count
                                </div>
                                <input
                                  className="input"
                                  type="number"
                                  min={3}
                                  max={20}
                                  value={count}
                                  onChange={(e) =>
                                    setCount(Number(e.target.value))
                                  }
                                  disabled={loading}
                                />
                              </div>
                            </div>

                            <div
                              style={{
                                display: "grid",
                                gridTemplateColumns: "1fr 1fr 1fr",
                                gap: 12,
                              }}
                            >
                              <label
                                className="radio-card"
                                style={{ alignItems: "center" }}
                              >
                                <input
                                  type="checkbox"
                                  checked={hashtags}
                                  onChange={(e) =>
                                    setHashtags(e.target.checked)
                                  }
                                  disabled={loading}
                                />
                                <span>Allow tasteful hashtags</span>
                              </label>

                              <div>
                                <div
                                  style={{ fontWeight: 600, marginBottom: 6 }}
                                >
                                  Max words
                                </div>
                                <input
                                  className="input"
                                  type="number"
                                  min={6}
                                  max={18}
                                  value={maxWords}
                                  onChange={(e) =>
                                    setMaxWords(Number(e.target.value))
                                  }
                                  disabled={loading}
                                />
                              </div>

                              <div>
                                <div
                                  style={{ fontWeight: 600, marginBottom: 6 }}
                                >
                                  Brand voice (optional)
                                </div>
                                <input
                                  className="input"
                                  placeholder="e.g., calm, optimistic, concise"
                                  value={brandVoice}
                                  onChange={(e) =>
                                    setBrandVoice(e.target.value)
                                  }
                                  disabled={loading}
                                />
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Preview */}
                    {preview && (
                      <div className="media-frame">
                        {!imgLoaded && (
                          <div className="skeleton img-skeleton" />
                        )}
                        <img
                          src={preview}
                          alt="preview"
                          className="preview"
                          loading="eager"
                          decoding="async"
                          onLoad={() => setImgLoaded(true)}
                          style={{ opacity: imgLoaded ? 1 : 0 }}
                        />
                      </div>
                    )}

                    <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
                      <button
                        className="btn btn-primary"
                        onClick={upload}
                        disabled={!file || loading}
                      >
                        {loading ? "Analyzing…" : "Upload & Generate"}
                      </button>
                      <button
                        className="btn btn-ghost"
                        onClick={() => handleSetFile(null)}
                        disabled={loading && !file}
                      >
                        Reset
                      </button>
                    </div>
                  </div>
                </section>

                {/* Right: Suggestions */}
                {showRight && (
                  <section className="card">
                    <div className="card-body grid" style={{ gap: 16 }}>
                      <div className="section-title">Caption suggestions</div>

                      {loading && (
                        <div className="grid" style={{ gap: 10 }}>
                          <div className="skeleton" style={{ height: 46 }} />
                          <div className="skeleton" style={{ height: 46 }} />
                          <div className="skeleton" style={{ height: 46 }} />
                          <div className="skeleton" style={{ height: 46 }} />
                        </div>
                      )}

                      {!loading && result && (
                        <>
                          <div className="grid" style={{ gap: 10 }}>
                            {result.captions.map((c, i) => (
                              <label key={i} className="radio-card">
                                <input
                                  type="radio"
                                  name="cap"
                                  checked={chosen === c}
                                  onChange={() => setChosen(c)}
                                />
                                <span>{c}</span>
                              </label>
                            ))}
                          </div>

                          <div>
                            <div style={{ marginBottom: 8, fontWeight: 700 }}>
                              Edit caption
                            </div>
                            <textarea
                              className="textarea"
                              rows={3}
                              value={chosen}
                              onChange={(e) => setChosen(e.target.value)}
                              placeholder="Tweak your caption…"
                            />
                          </div>

                          <div
                            style={{
                              display: "flex",
                              gap: 12,
                              flexWrap: "wrap",
                            }}
                          >
                            <button
                              className="btn btn-success"
                              onClick={() => copy()}
                              disabled={!chosen}
                            >
                              Copy caption
                            </button>
                            {result.imageUrl && (
                              <a
                                className="btn"
                                href={result.imageUrl}
                                target="_blank"
                                rel="noreferrer"
                              >
                                View image
                              </a>
                            )}
                          </div>
                        </>
                      )}
                    </div>
                  </section>
                )}
              </div>
            )}

            {view === "library" && (
              <Library token={token} onRequireAuth={() => openAuth("signup")} />
            )}
          </main>
        </div>
      </div>

      {/* Auth modal */}
      {showAuth && (
        <div className="modal-backdrop" onClick={() => setShowAuth(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h3>{authMode === "signup" ? "Create your account" : "Sign in"}</h3>
            <div className="row">
              <label>Email</label>
              <input
                className="input"
                value={authEmail}
                onChange={(e) => setAuthEmail(e.target.value)}
              />
            </div>
            <div className="row">
              <label>Password</label>
              <input
                className="input"
                type="password"
                value={authPassword}
                onChange={(e) => setAuthPassword(e.target.value)}
              />
            </div>
            <div style={{ display: "flex", gap: 10, marginTop: 8 }}>
              <button className="btn btn-primary" onClick={doAuth}>
                {authMode === "signup" ? "Sign up" : "Sign in"}
              </button>
              <button className="btn" onClick={() => setShowAuth(false)}>
                Cancel
              </button>
              <button
                className="btn"
                onClick={() =>
                  setAuthMode(authMode === "signup" ? "login" : "signup")
                }
              >
                Switch to {authMode === "signup" ? "Sign in" : "Sign up"}
              </button>
            </div>
            <div
              style={{ color: "var(--text-dim)", fontSize: 12, marginTop: 6 }}
            >
              Demo auth (email+password). For production, prefer Cognito or a
              hosted provider.
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
