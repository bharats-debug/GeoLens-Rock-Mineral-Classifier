# GeoLens

**AI-powered rock and mineral classification from a photo — with an AI-generated field guide explanation for every result.**

GeoLens is a full-stack web application that identifies rocks and minerals from photographs using a convolutional neural network, then explains the result using an LLM-generated, geologically grounded description covering hardness, color, luster, formation, and common uses.

---

## Features

- **Two specialized models** — separate CNNs trained for rock and mineral classification (42 classes total)
- **Upload or camera capture** — works with a photo file or a live device camera
- **Top-8 confidence ranking** — see not just the top guess but how close the alternatives were
- **AI field guide** — every prediction is paired with a structured, LLM-generated explanation (Groq / Llama 3.3)
- **Lightweight inference** — models run on ONNX Runtime, not full TensorFlow, for fast and simple deployment
- **Responsive UI** — plain HTML/CSS/JS frontend, no framework required

---

## How it works

```
┌─────────────┐      ┌───────────┐      ┌────────────────┐      ┌───────────┐
│  Frontend   │ ───▶ │ Flask API │ ───▶ │  ONNX Runtime   │ ───▶ │  Groq LLM │
│ HTML/CSS/JS │      │  (REST)   │      │  CNN Inference   │      │ Field guide│
└─────────────┘      └───────────┘      └────────────────┘      └───────────┘
```

1. User selects **Rock** or **Mineral** and uploads/captures a photo
2. The Flask backend runs the matching `.onnx` model and returns the top-8 predictions with confidence scores
3. The backend queries Groq's Llama 3.3 model to generate a structured explanation for the top prediction
4. The frontend renders animated confidence bars and a field-guide card with the specimen's properties

---

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | HTML, CSS, JavaScript |
| Backend | Flask (Python) |
| Model inference | ONNX Runtime |
| Model training | TensorFlow / Keras (offline, converted to ONNX for serving) |
| AI explanations | Groq API (Llama 3.3 70B) |
| Image processing | Pillow, NumPy |
| Hosting | Render (or any Python-friendly host) |

---

## Dataset & Training

- **23 rock classes**: Anorthosite, Basalt, Coal, Dacite, Dunite, Granite, Granodiorite, Limestone, Marble, Pegmatite, Phosphate, Quartzite, Rhyolite, Sandstone, Schists, Chalk, Diorite, Obsidian, Olivine Basalt, Pumice, Skarn, Slate, Syenite
- **19 mineral classes**: Gold, Labradorite, Malachite, Mica, Nickel, Potash, Pyrite, Silica, Sulfur, Uranium, Vanadium, Calcite, Copper, Feldspar, Lapis Lazuli, Platinum, Quartz, Silver, Zinc
- **Input size**: 224×224×3
- **Data augmentation**: rotation, horizontal/vertical flip, zoom, and brightness adjustment applied during training to improve generalization and reduce overfitting on a limited image dataset
- Each model's first layer is a `Rescaling(1/127.5, offset=-1)` layer, so raw 0–255 pixel values are passed directly at inference — no manual normalization needed

Model training was done separately in Keras/TensorFlow; the resulting `.h5` models are converted to `.onnx` for lightweight production serving (see [Model Conversion](#model-conversion) below).

---

## Project Structure

```
geolens/
├── backend/
│   ├── server.py            # Flask app — REST API + serves the frontend
│   ├── inference.py         # Loads .onnx models, runs predictions
│   ├── llm_explain.py       # Groq LLM field-guide explanation generator
│   ├── rock_labels.txt
│   ├── mineral_labels.txt
│   ├── rock_model.onnx      # not committed — see Setup
│   ├── mineral_model.onnx   # not committed — see Setup
│   └── requirements.txt
├── frontend/
│   ├── index.html
│   ├── style.css
│   └── script.js
└── README.md
```

---

## Getting Started

### Prerequisites

- Python 3.9+ (any recent version — no strict version pin needed since inference runs on ONNX Runtime, not TensorFlow)
- A [Groq API key](https://console.groq.com) (free tier available) for AI explanations — optional; the app still classifies without it

### Installation

```bash
git clone https://github.com/YOUR_USERNAME/geolens.git
cd geolens/backend

python -m venv venv
source venv/bin/activate        # Windows: venv\Scripts\activate

pip install -r requirements.txt
```

### Add your models

Place your trained `.onnx` model files in `backend/`:

```
backend/rock_model.onnx
backend/mineral_model.onnx
```

> Models are trained in Keras and converted to ONNX with `tf2onnx`. See [Model Conversion](#model-conversion) if you only have `.h5` files.

### Run locally

```bash
export GROQ_API_KEY="your-groq-key-here"     # Windows: set GROQ_API_KEY=your-key
python server.py
```

Open **http://localhost:5000** in your browser.

---

## Model Conversion

If your trained models are in Keras `.h5` format, convert them to `.onnx` before running the backend (Google Colab is the easiest place to do this, since it has TensorFlow preinstalled):

```python
!pip install -q tf2onnx onnx

import tensorflow as tf
import tf2onnx

model = tf.keras.models.load_model("rock_model.h5")
spec = (tf.TensorSpec(model.inputs[0].shape, tf.float32, name="input"),)
tf2onnx.convert.from_keras(model, input_signature=spec, output_path="rock_model.onnx")
```

Repeat for the mineral model, then drop both `.onnx` files into `backend/`.

---

## API Reference

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/health` | Health check |
| `POST` | `/api/predict` | Multipart form: `image` (file), `category` (`rock` \| `mineral`). Returns top-8 ranked predictions. |
| `POST` | `/api/explain` | JSON: `{ name, category, others }`. Returns an AI-generated field-guide description. |

**Example `/api/predict` response:**

```json
{
  "top": { "name": "Basalt", "confidence": 0.94 },
  "candidates": [
    { "name": "Basalt", "confidence": 0.94 },
    { "name": "Obsidian", "confidence": 0.03 },
    { "name": "Dacite", "confidence": 0.01 }
  ]
}
```

---

## Deployment

GeoLens is designed to deploy easily on any Python host (Render, Railway, Hugging Face Spaces, etc.) since it no longer depends on TensorFlow at runtime.

**Render (recommended):**

1. Push this repo to GitHub
2. Create a new Render Web Service pointed at the `backend` directory
3. Build command: `pip install -r requirements.txt`
4. Start command: `gunicorn server:app --bind 0.0.0.0:$PORT --timeout 120`
5. Add the `GROQ_API_KEY` environment variable
6. Deploy

If your `.onnx` files exceed GitHub's 100MB limit, use [Git LFS](https://git-lfs.com/) to track them.

---

## Roadmap

- [ ] Native mobile app for offline field use
- [ ] Expanded dataset with more classes and images per class
- [ ] User feedback loop to improve model accuracy over time
- [ ] Multi-specimen detection within a single photo

---

## Acknowledgements

- Model inference powered by [ONNX Runtime](https://onnxruntime.ai/)
- AI explanations powered by [Groq](https://groq.com/) running Llama 3.3
