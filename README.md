# VLM OCR Lab

A tool for preparing high-quality OCR training data for Vision Language Models.

## Features

- Create projects and upload PDF + DOCX files
- Render PDF pages to images (300 DPI PNG)
- Convert DOCX to Markdown sections
- Align PDF page images with Markdown blocks
- Edit Markdown manually with revision tracking
- Run Tesseract OCR on selected pages
- Crop and preprocess page images
- Approve/reject aligned examples
- Export approved examples as JSONL/JSON for VLM fine-tuning
- Save and version datasets

## Stack

| Layer | Technology |
|-------|-----------|
| Backend | Django + Django REST Framework |
| Frontend | Next.js + TypeScript + Tailwind CSS |
| Database | PostgreSQL 15 |
| Background jobs | Celery + Redis |
| PDF rendering | PyMuPDF (fitz) |
| OCR | Tesseract |
| Image processing | Pillow, OpenCV |

## Quick Start

```bash
# 1. Clone the repo
git clone <repo-url> vlm-ocr-lab
cd vlm-ocr-lab

# 2. Copy environment variables
cp .env.example .env

# 3. Start all services
docker compose up --build

# 4. Access the app
# Frontend:  http://localhost:3000
# Backend:   http://localhost:8000
# API docs:  http://localhost:8000/api/docs/
# Admin:     http://localhost:8000/admin/
```

## Creating a superuser (for Django admin)

```bash
docker compose exec backend python manage.py createsuperuser
```

## API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | /api/health/ | Health check |
| POST | /api/projects/ | Create project |
| GET | /api/projects/ | List projects |
| GET | /api/projects/{id}/ | Get project |
| POST | /api/projects/{id}/files/ | Upload file (PDF or DOCX) |
| GET | /api/projects/{id}/files/ | List project files |
| POST | /api/source-files/{id}/process-pdf/ | Trigger PDF rendering |
| GET | /api/schema/ | OpenAPI schema |
| GET | /api/docs/ | Swagger UI |

## Development

```bash
# Backend only (without Docker)
cd apps/backend
pip install -r requirements.txt
python manage.py migrate
python manage.py runserver

# Frontend only
cd apps/frontend
npm install
npm run dev
```

## Directory Structure

```
vlm-ocr-lab/
├── apps/
│   ├── backend/          # Django backend
│   │   ├── config/       # Django settings, URLs, Celery
│   │   ├── projects/     # Project and file management
│   │   ├── documents/    # DOCX sections
│   │   ├── processing/   # PDF rendering, OCR
│   │   └── datasets/     # Alignments, training examples, exports
│   └── frontend/         # Next.js frontend
├── docker/               # Additional Docker files
├── data/
│   ├── media/            # Uploaded and rendered files
│   └── exports/          # Exported datasets
└── docs/                 # Documentation
```
