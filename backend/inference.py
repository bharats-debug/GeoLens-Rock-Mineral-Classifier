"""
Loads the converted rock_model.onnx / mineral_model.onnx and runs
inference on an uploaded PIL image using onnxruntime — no TensorFlow
required at runtime, so there's no Python-version headache.
"""

import os

import numpy as np
import onnxruntime as ort
from PIL import Image

IMAGE_SIZE = (224, 224)

BASE_DIR = os.path.dirname(os.path.abspath(__file__))

_SESSION_CACHE = {}


def _load_session_and_labels(category: str):
    """
    Loads the .onnx model (as an onnxruntime InferenceSession) and
    labels.txt for the given category ('rock' or 'mineral'). Cached
    across requests within this process.
    """
    if category in _SESSION_CACHE:
        return _SESSION_CACHE[category]

    model_path = os.path.join(BASE_DIR, f"{category}_model.onnx")
    labels_path = os.path.join(BASE_DIR, f"{category}_labels.txt")

    if not os.path.exists(model_path) or not os.path.exists(labels_path):
        raise FileNotFoundError(f"Missing {model_path} or {labels_path}")

    session = ort.InferenceSession(model_path, providers=["CPUExecutionProvider"])
    input_name = session.get_inputs()[0].name

    with open(labels_path, "r") as f:
        class_names = [line.strip() for line in f if line.strip()]

    _SESSION_CACHE[category] = (session, input_name, class_names)
    return session, input_name, class_names


def run_inference(image: Image.Image, category: str, top_k: int = 5) -> dict:
    """
    Runs the appropriate ONNX model on the uploaded image.
    Returns: {
        "top": {"name": str, "confidence": float},
        "candidates": [{"name": str, "confidence": float}, ...]  # sorted desc
    }
    """
    session, input_name, class_names = _load_session_and_labels(category)

    img = image.resize(IMAGE_SIZE)
    arr = np.array(img).astype("float32")
    arr = np.expand_dims(arr, axis=0)  # batch of 1

    # NOTE: do NOT manually rescale here — the original Keras model's
    # first layer is layers.Rescaling(1./127.5, offset=-1), and that
    # layer is baked into the converted ONNX graph, so raw 0-255 pixel
    # values should be passed in directly, same as before.
    outputs = session.run(None, {input_name: arr})
    preds = outputs[0][0]  # shape: (num_classes,)

    order = np.argsort(preds)[::-1][:top_k]
    candidates = [
        {"name": class_names[i], "confidence": float(preds[i])}
        for i in order
    ]

    return {
        "top": candidates[0],
        "candidates": candidates,
    }
