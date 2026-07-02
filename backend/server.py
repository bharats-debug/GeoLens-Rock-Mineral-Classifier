"""
GeoLens backend — Flask API wrapping the rock/mineral CNNs and the
Groq LLM field-guide explainer, for a plain HTML/CSS/JS frontend.

Run locally:
    export GROQ_API_KEY="your-key-here"
    python server.py

Endpoints:
    GET  /api/health
    POST /api/predict   multipart form: image=<file>, category=rock|mineral
    POST /api/explain    json: {name, category, others: [str, ...]}
"""

import io
import os

from flask import Flask, jsonify, request, send_from_directory
from flask_cors import CORS
from PIL import Image

from inference import run_inference
from llm_explain import get_specimen_info

FRONTEND_DIR = os.path.join(os.path.dirname(__file__), "..", "frontend")

app = Flask(__name__, static_folder=FRONTEND_DIR, static_url_path="")
CORS(app)  # relax during dev; tighten allowed origins for production

VALID_CATEGORIES = {"rock", "mineral"}
TOP_K = 8


@app.route("/api/health")
def health():
    return jsonify({"status": "ok"})


@app.route("/api/predict", methods=["POST"])
def predict():
    category = request.form.get("category", "").lower()
    if category not in VALID_CATEGORIES:
        return jsonify({"error": "category must be 'rock' or 'mineral'"}), 400

    if "image" not in request.files:
        return jsonify({"error": "no image file provided (field name 'image')"}), 400

    file = request.files["image"]
    try:
        image = Image.open(io.BytesIO(file.read())).convert("RGB")
    except Exception:
        return jsonify({"error": "could not read image file"}), 400

    try:
        result = run_inference(image, category, top_k=TOP_K)
    except FileNotFoundError:
        return jsonify({"error": f"{category}_model.h5 or {category}_labels.txt not found on server"}), 500
    except Exception as e:
        return jsonify({"error": f"inference failed: {e}"}), 500

    return jsonify(result)


@app.route("/api/explain", methods=["POST"])
def explain():
    data = request.get_json(silent=True) or {}
    name = data.get("name")
    category = data.get("category", "").lower()
    others = tuple(data.get("others", []))

    if not name or category not in VALID_CATEGORIES:
        return jsonify({"error": "name and category ('rock'|'mineral') are required"}), 400

    info = get_specimen_info(name, category, others)
    return jsonify(info)


# ---------------------------------------------------------------------
# Serve the static frontend (index.html / style.css / script.js) so you
# can deploy backend + frontend together as a single service. If you'd
# rather host the frontend separately (e.g. Netlify/Vercel), you can
# delete this block and just point script.js's API_BASE at this
# backend's URL instead.
# ---------------------------------------------------------------------
@app.route("/")
def index():
    return send_from_directory(FRONTEND_DIR, "index.html")


@app.route("/<path:path>")
def static_files(path):
    return send_from_directory(FRONTEND_DIR, path)


if __name__ == "__main__":
    port = int(os.environ.get("PORT", 5000))
    app.run(host="0.0.0.0", port=port, debug=True)
