# GeoLens — Rock & Mineral Classifier (HTML + Flask)

This replaces the Streamlit UI with a plain HTML/CSS/JS frontend backed by
a small Flask API that runs your existing `.h5` models.

## Structure

```
geolens/
├── backend/
│   ├── server.py           # Flask app (API + serves the frontend)
│   ├── inference.py        # loads rock_model.h5 / mineral_model.h5
│   ├── llm_explain.py      # Groq field-guide explanations
│   ├── rock_labels.txt
│   ├── mineral_labels.txt
│   ├── rock_model.h5       # ← YOU NEED TO ADD THIS (not included)
│   ├── mineral_model.h5    # ← YOU NEED TO ADD THIS (not included)
│   └── requirements.txt
└── frontend/
    ├── index.html
    ├── style.css
    └── script.js
```

**Important:** copy your `rock_model.h5` and `mineral_model.h5` files into
`backend/` before running — they weren't uploaded to this chat, so I
couldn't include them.

## 1. Run it locally

```bash
cd geolens/backend
python -m venv venv
source venv/bin/activate        # Windows: venv\Scripts\activate
pip install -r requirements.txt

export GROQ_API_KEY="your-groq-key-here"    # Windows: set GROQ_API_KEY=...
python server.py
```

Open **http://localhost:5000** — Flask serves the frontend and the API
from the same origin, so there's nothing else to configure.

If you'd rather open `frontend/index.html` directly as a static file
(e.g. via VS Code's Live Server) while the backend runs separately on
port 5000, change this line in `frontend/script.js`:

```js
const API_BASE = '';
```
to:
```js
const API_BASE = 'http://localhost:5000';
```

## 2. How it works

- **Step 1** — pick Rock or Mineral (mirrors your old Streamlit flow).
- **Step 2** — upload or take a photo.
- **Classify** — the browser sends the image to `POST /api/predict`,
  which runs the correct `.h5` model server-side and returns the top-8
  predictions.
- The app then calls `POST /api/explain`, which asks Groq's Llama 3.3
  for a structured field-guide write-up (hardness, color, luster,
  formation, uses) for the top prediction — same behavior as
  `llm_explain.py` in your Streamlit app, just called over HTTP instead
  of imported directly.

## 3. Deploying

You have two models totaling potentially 10s–100s of MB plus
TensorFlow as a dependency, so a platform with persistent storage and no
strict cold-start size limit works best. A few solid options:

### Render.com (simplest)
1. Push this whole `geolens/` folder to a GitHub repo (use Git LFS for
   the `.h5` files if they're large — GitHub blocks files over 100MB).
2. On Render: **New → Web Service**, connect the repo.
   - Root directory: `backend`
   - Build command: `pip install -r requirements.txt`
   - Start command: `gunicorn server:app --bind 0.0.0.0:$PORT --timeout 120`
3. Add an environment variable `GROQ_API_KEY` in the Render dashboard.
4. Deploy. Your app will be live at `https://<your-service>.onrender.com`
   serving both the API and the frontend.

### Railway.app
Same idea as Render: connect the repo, set root to `backend`, set
`GROQ_API_KEY`, and Railway auto-detects the `Procfile`/start command
(add a `Procfile` with `web: gunicorn server:app --bind 0.0.0.0:$PORT`
if it doesn't auto-detect).

### Hugging Face Spaces (Docker)
Good if your `.h5` files are large — HF Spaces handles bigger repos
gracefully. Use the "Docker" SDK, add a `Dockerfile` that installs
`backend/requirements.txt` and runs `gunicorn server:app`.

### Splitting frontend/backend
If you'd rather host the frontend on something like Netlify/Vercel/GitHub
Pages and the backend separately: deploy `backend/` per above, then set
`API_BASE` in `frontend/script.js` to your backend's public URL, and
enable CORS for your frontend's domain in `server.py` (currently
`CORS(app)` allows all origins — fine for testing, tighten it for
production with `CORS(app, origins=["https://your-frontend-domain"])`).

## 4. Notes / gotchas

- **Model size**: if `.h5` files are large, cold starts on free hosting
  tiers can be slow (30s+) the first time TensorFlow loads them. This is
  normal.
- **GROQ_API_KEY missing**: the app still works — predictions still run,
  but the field-guide panel shows a fallback message instead of an
  LLM-generated description.
- **CORS**: currently wide open (`CORS(app)`). Fine for development;
  restrict allowed origins before going live publicly.
