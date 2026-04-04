# 🐦 Bird Sound Classification using Explainable AI (AudioProtoNet-Lite)

## 📌 Overview

This project implements an **AI-powered bird sound classification system** with **built-in explainability**. Unlike traditional black-box models, this system not only predicts bird species from audio recordings but also explains *why* a prediction was made using **prototype-based learning**.

The system is built as a **full-stack application** with a **React frontend** and a **Flask backend**, integrated with a **PyTorch deep learning model**.

---

## 🚀 Features

* 🎧 Upload and analyze bird audio recordings
* 🧠 Deep learning-based classification using CNN
* 🔍 Prototype-based explainability (Explainable AI)
* 🐦 Multi-label classification (detect multiple birds)
* 📊 Spectrogram visualization of audio
* 🌐 Full-stack web application (React + Flask)
* ⚡ Fast and interactive UI

---

## 🧠 How It Works

1. Audio input is uploaded via the frontend
2. Backend converts audio into a **log-mel spectrogram**
3. A **CNN model** extracts feature embeddings
4. A **prototype layer** compares embeddings with learned bird sound patterns
5. **Cosine similarity** is used to compute similarity scores
6. The system outputs:

   * Predicted bird species
   * Confidence scores
   * Explanation (matched prototype)

---

## 🏗️ System Architecture

```
React Frontend
      ↓
Flask Backend (API)
      ↓
Audio Processing (librosa)
      ↓
Spectrogram Generation
      ↓
CNN Backbone (Feature Extraction)
      ↓
Prototype Layer (Similarity Matching)
      ↓
Prediction + Explanation
```

---

## ⚙️ Tech Stack

### 🧠 Machine Learning

* Python
* PyTorch
* librosa
* NumPy

### 🌐 Backend

* Flask
* Flask-CORS

### ⚛️ Frontend

* React.js
* Axios

### 📊 Visualization

* Matplotlib / Plotly

---

## 📂 Project Structure

```
birdnet-project/
│
├── backend/
│   ├── app.py
│   ├── model/
│   ├── utils/
│   └── requirements.txt
│
├── frontend/
│   ├── src/
│   ├── public/
│   └── package.json
│
└── dataset/
```

---

## 📊 Dataset

Due to computational constraints, a **subset of bird audio datasets** (e.g., BirdCLEF / Xeno-Canto) is used instead of the full BirdSet dataset.

* 🎵 Audio clips (~5 seconds)
* 🏷️ Labeled bird species
* Supports multi-label scenarios

---

## ▶️ Installation & Setup

### 🔹 Backend Setup

```bash
cd backend
pip install -r requirements.txt
python app.py
```

---

### 🔹 Frontend Setup

```bash
cd frontend
npm install
npm start
```

---

## 🌟 Unique Selling Points (USP)

* Explainable AI using prototype learning
* Visual reasoning via spectrogram matching
* Multi-label bird detection
* Full-stack deployable system
* Extensible to other audio classification domains



## 🎓 Use Cases

* Biodiversity monitoring
* Wildlife research
* Environmental analysis
* Educational tools for bird identification


