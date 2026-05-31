# VLM OCR Lab — End-to-End MVP Workflow

This guide walks a new developer through the complete workflow from raw documents to a JSONL dataset ready for VLM fine-tuning. Follow every step in order.

---

## Architecture Overview

```
PDF files ──┐                     ┌── Alignment editor ──► Approve examples
            ├─► Upload & Process ─┤
DOCX files ─┘                     └── Markdown sections

Approved alignments ──► Validate ──► Create version ──► Export JSONL
```

**Services and ports (default local):**

| Service  | URL                          |
|----------|------------------------------|
| Frontend | http://localhost:3000        |
| Backend  | http://localhost:8000        |
| API docs | http://localhost:8000/api/docs/ |
| Admin    | http://localhost:8000/admin/ |

---

## Prerequisites

### 1. Start the stack

```bash
# Copy environment file (first time only)
cp .env.example .env

# Start all services (Postgres, Redis, backend, Celery worker, frontend)
docker compose up
```

Wait until you see both:
- `frontend` logs: `✓ Ready in Xms` (or `compiled successfully`)
- `backend` logs: `Gunicorn booted`

### 2. Verify services are healthy

```bash
curl http://localhost:8000/api/health/
# Expected: {"status": "ok"}
```

### 3. Required files for this walkthrough

You need at least:
- One PDF file (the source of page images)
- One DOCX file whose content corresponds to text on those PDF pages

The PDF and DOCX do not need to be identical documents — you will manually create the page-to-section mapping in the alignment editor.

---

## Step 1 — Create a Project

**Route:** `http://localhost:3000/projects/new`

**What to do:**
1. Navigate to `http://localhost:3000/projects`.
2. Click **New Project**.
3. Enter a **Name** (required) and an optional **Description**.
4. Click **Create Project**.

**What happens:** The app calls `POST /api/projects/` and immediately redirects you to the Files page for the new project (`/projects/[projectId]/files`).

**Success state:** You are on the Files page and the URL contains your project's numeric ID.

---

## Step 2 — Upload a PDF

**Route:** `http://localhost:3000/projects/[projectId]/files`

**What to do:**
1. Click **Upload File**.
2. Select your `.pdf` file.

**What happens:** The app calls `POST /api/projects/{id}/files/` with `multipart/form-data`. The file is stored under `data/media/` and **processing starts automatically** — the backend immediately dispatches a Celery task to render all PDF pages to 300 DPI PNG images.

**Success state:** A table row shows your filename, type `pdf`, and status `processing`. It transitions to `completed` once all pages are rendered.

> **Tip:** You can upload multiple PDFs to a single project. Each is processed independently.

---

## Step 3 — Upload a DOCX

**Route:** `http://localhost:3000/projects/[projectId]/files` (same page)

**What to do:**
1. Click **Upload File** again.
2. Select your `.docx` file.

**What happens:** Same as Step 2 — the backend automatically dispatches a Celery task to extract Markdown sections from the DOCX on upload.

**Success state:** A second row appears with type `docx` and status `processing`, then `completed`.

---

## Step 4 — Confirm PDF Processing Completed

**Route:** `http://localhost:3000/projects/[projectId]/files`

Processing starts automatically on upload, but you should confirm it succeeded before moving on.

**What to do:**
1. Wait for the PDF row status to show `completed`.
2. If the status is stuck at `processing`, check the Celery worker logs:
   ```bash
   docker compose logs celery_worker --tail=50
   ```
3. If processing failed, click the **Re-process** button in the file row to re-trigger it. This calls `POST /api/source-files/{id}/process-pdf/`.

**Monitoring:** Navigate to `http://localhost:3000/projects/[projectId]/jobs` for per-page job progress.

**Success state:** File status is `completed`. Navigate to `/projects/[projectId]/pages` to see a thumbnail grid of all rendered pages.

---

## Step 5 — Confirm DOCX Processing Completed

**Route:** `http://localhost:3000/projects/[projectId]/files`

**What to do:**
1. Wait for the DOCX row status to show `completed`.
2. If stuck, click **Re-process** to re-trigger `POST /api/source-files/{id}/process-docx/`.

**What the task does:** python-docx extracts heading-delimited blocks from the DOCX. Each block becomes one `DocxSection` stored in the database.

**Success state:** File status is `completed`. Navigate to `/projects/[projectId]/sections` to see the extracted Markdown sections listed.

> **Note:** Section extraction is heading-based. A DOCX with no headings will produce a single section containing all content.

---

## Step 6 — Open the Alignment Editor

**Route:** `http://localhost:3000/projects/[projectId]/align`

**Navigation:** Click the **Align** tab in the project navigation bar, or go directly to the URL above.

**What you see:**

```
┌───────────────┬──────────────────────┬────────────────────────┐
│  Thumbnails   │   PDF Page Image     │   Markdown Editor      │
│  (left panel) │   (center panel)     │   (right panel)        │
│               │                      │                        │
│  Page 1 ●     │  [rendered image]    │  # Section heading     │
│  Page 2 ○     │                      │  Body text here...     │
│  Page 3 ○     │                      │                        │
│               │                      │  [AlignmentControls]   │
└───────────────┴──────────────────────┴────────────────────────┘
```

- **Left panel:** Thumbnail list of all PDF pages. Status badges:
  - No badge — not yet aligned (raw)
  - `●` green — approved
  - `●` yellow — needs review
  - `●` red — rejected
  - `—` — excluded
- **Center panel:** Full-resolution rendered image of the selected page.
- **Right panel:** CodeMirror Markdown editor pre-populated with the aligned section (if one exists).

---

## Step 7 — Create Alignments

**Route:** `http://localhost:3000/projects/[projectId]/align`

An **alignment** is a link between one PDF page and a block of Markdown text. This is the core labelling step.

**What to do (per page):**

1. Click a page thumbnail in the left panel to load it.
2. Review the PDF image in the center panel.
3. In the right panel, type or paste the Markdown that corresponds to this page. The editor supports full CommonMark syntax.
4. Click **Save** (or the equivalent action in `AlignmentControls`).

**What happens:** The app calls `POST /api/alignments/` (new) or `PATCH /api/alignments/{id}/` (update) with the page ID and Markdown body.

**Success state:** The thumbnail badge updates. The alignment is saved with status `raw` by default until you explicitly approve it (Step 9).

> **Tip:** Use the search box above the thumbnail list to filter pages by Markdown content — useful when re-checking specific sections.

---

## Step 8 — Edit Markdown

**Route:** `http://localhost:3000/projects/[projectId]/align` (same editor)

**What to do:**
1. Select any page with an existing alignment.
2. Edit the Markdown in the right panel.
3. Click **Save**.

**Revision history:** Every save creates a `MarkdownRevision` entry. Click **History** (if visible in `RevisionHistory`) to see previous versions and roll back if needed. The API endpoint is `GET /api/alignments/{id}/revisions/`.

**What to check:**
- Headings match the document structure.
- Tables, code blocks, and lists are correctly fenced.
- No trailing whitespace that would affect token counts downstream.

---

## Step 9 — Approve Examples

**Route:** `http://localhost:3000/projects/[projectId]/align`

Only **approved** alignments are included in dataset exports by default.

**What to do:**
1. With a page loaded in the editor, review the image and the Markdown side-by-side.
2. In `AlignmentControls` (bottom of the right panel), click **Approve**.

**Status transitions:**

| Button | Sets status to | Meaning |
|--------|---------------|---------|
| Approve | `approved` | Ready for export — included in dataset by default |
| Reviewed | `reviewed` | Checked but not yet final — can be included selectively |
| Needs Review | `needs_review` | Flagged for another pass |
| Reject | `rejected` | Excluded from all exports |

**What happens:** The app calls `PATCH /api/alignments/{id}/` with `{"status": "approved"}`.

**Success state:** Thumbnail badge turns green. Repeat for all pages you want in the dataset.

> **Tip:** Use the thumbnail filter (status dropdown) to show only `raw` pages and work through them efficiently.

---

## Step 10 — Validate the Dataset

**Route:** `http://localhost:3000/projects/[projectId]/validate`

**Navigation:** Click the **Validate** tab in the project navigation bar.

**What to do:**
1. Click **Run Validation** (or load the page — validation may run automatically).
2. Review the **Summary Cards** at the top:
   - Total approved alignments
   - Errors (blocking)
   - Warnings (non-blocking)
3. Review the **Issue Table** below for details.

**What happens:** The app calls `POST /api/projects/{id}/validate-dataset/`. The backend checks:
- Image file exists on disk for each alignment
- Markdown body is non-empty
- OCR confidence score (if available) is above threshold
- No duplicate page assignments

**Success state:** Zero errors. Warnings are acceptable but should be reviewed.

**Common errors and fixes:**

| Error | Fix |
|-------|-----|
| `Image file missing` | Re-run PDF processing (Step 4) |
| `Empty markdown body` | Return to editor and fill in the alignment |
| `Duplicate page assignment` | Open the alignment and remove the duplicate |

---

## Step 11 — Create a Dataset Version

**Route:** `http://localhost:3000/projects/[projectId]/dataset`

**Navigation:** Click the **Dataset** tab.

**What to do:**
1. Click **Create Version** to open `CreateVersionForm`.
2. Fill in the form:

   | Field | Recommended default | Notes |
   |-------|---------------------|-------|
   | Name | `v1` | Semantic label for this snapshot |
   | Description | _(optional)_ | Free-text notes about this version |
   | Annotation Spec | _(optional)_ | Version string of the active annotation spec |
   | Include Statuses | `approved` (checked) | Multi-checkbox; uncheck others to exclude non-approved examples |
   | Image variant | `cropped` | Switch to `original_render` if you skipped the crop step |
   | Split strategy | `simple_ratio` | Use `by_document` for multi-PDF projects |
   | Train ratio | `0.8` | 80 % train |
   | Validation ratio | `0.1` | 10 % val |
   | Test ratio | `0.1` | 10 % test |

3. Click **Create**.

**What happens:** The app calls `POST /api/projects/{id}/dataset-versions/`. The backend snapshots all matching alignments into a versioned dataset object with train/val/test split indices.

**Success state:** A `VersionCard` appears in the list showing the version name, alignment count, and split statistics.

---

## Step 12 — Export JSONL

**Route:** `http://localhost:3000/projects/[projectId]/dataset`

**What to do:**
1. Find the version card you just created.
2. Click **Export**.
3. Choose export format:

   | Format | Use case |
   |--------|----------|
   | `simple_jsonl` | One JSON object per line: `{"image": "...", "text": "..."}` |
   | `prompt_answer_jsonl` | Instruction-following format with prompt and answer fields |
   | `conversation_jsonl` | Multi-turn chat format for conversational VLMs |
   | `full_json` | Single JSON file with full metadata including split labels (useful for debugging) |
   | `hf_dataset` | HuggingFace Datasets format for direct use with `datasets.load_dataset()` |

   **Recommended for most VLM fine-tuning:** `prompt_answer_jsonl`

4. Click **Start Export**.

**What happens:** The app calls `POST /api/dataset-versions/{id}/export/`, which enqueues a Celery export task. The task assembles images and Markdown into the chosen format and writes the output to `data/exports/`.

**Monitoring:** The `ExportJobRow` component shows a progress indicator. Poll or refresh the page to update status.

**Download:** When status is `completed`, click **Download** in the `ExportJobRow`. This calls `GET /api/export-jobs/{id}/download/` and streams the file.

**Success state:** A `.jsonl` (or `.json`) file is downloaded to your machine. Each line (for JSONL formats) is a valid JSON object with an image path and the corresponding Markdown text.

---

## Full Workflow Summary

```
/projects/new           → Create project
/projects/[id]/files    → Upload PDF + DOCX
/projects/[id]/files    → Process PDF  (renders pages → PNGs)
/projects/[id]/files    → Process DOCX (extracts Markdown sections)
/projects/[id]/align    → Create alignments (map pages to Markdown)
/projects/[id]/align    → Edit Markdown (refine text)
/projects/[id]/align    → Approve examples (set status = approved)
/projects/[id]/validate → Validate dataset (check for errors)
/projects/[id]/dataset  → Create dataset version (snapshot + split)
/projects/[id]/dataset  → Export JSONL (download training data)
```

---

## Additional Features (beyond core workflow)

These tabs are available in the project navigation bar but are not required for the basic export workflow:

| Route | Tab | Purpose |
|-------|-----|---------|
| `/projects/[id]/dashboard` | Dashboard | Project statistics — page counts, alignment status breakdown, export totals |
| `/projects/[id]/ocr` | OCR | Run Tesseract OCR on selected pages; produces confidence-scored text that can be manually referenced while editing Markdown |
| `/projects/[id]/crop` | Crop | Interactively draw crop regions on page images using React Konva; cropped variants become available as the `cropped` image variant in dataset versions |
| `/projects/[id]/guidelines` | Guidelines | View the active annotation specification — formatting rules and examples for labellers |
| `/projects/[id]/predictions` | Predictions | Import and display VLM predictions against exported dataset versions |
| `/projects/[id]/evaluate` | Evaluate | Compute CER/WER/exact-match metrics between predictions and ground-truth alignments |

---

## Known Limitations

### Processing

- **PDF rendering is synchronous per page.** Large PDFs (200+ pages) can take several minutes. Monitor `/projects/[id]/jobs` and watch Celery logs if jobs stall.
- **DOCX section extraction is heading-based.** Documents without headings produce one monolithic section. Consider manually splitting large sections in the alignment editor.
- **No automatic PDF-to-DOCX alignment.** The alignment editor is fully manual — there is no automatic matching of page images to Markdown sections.

### Alignment Editor

- **One page maps to at most one Markdown block by convention, not by enforcement.** The database has no unique constraint on `(project, pdf_page)` — it is technically possible to create two alignments for the same page. Multi-column layouts or pages that span multiple logical sections must be handled by splitting or merging Markdown manually.
- **Revision history is per-alignment, not per-project.** There is no global undo or bulk revert.
- **No OCR-assisted pre-fill.** Even if OCR was run (`/projects/[id]/ocr`), the alignment editor does not auto-populate the Markdown panel from OCR results. You must copy-paste manually or run OCR and then manually reference its output.

### Dataset & Export

- **Image paths in JSONL are absolute paths inside the container** (`/data/media/...`). When running training outside Docker, you must remap these paths or mount the same `data/media/` directory at the same path.
- **No deduplication across versions.** If you create multiple versions from the same alignments, the export files will contain duplicate image-text pairs. Track versions manually.
- **Export format does not include split metadata.** The JSONL file contains all examples in a flat list. Train/val/test split indices are only stored in the database — you must re-implement the split in your training script or use `full_json` format which includes a `split` field per example.
- **Concurrent exports are not rate-limited.** Triggering many exports simultaneously can saturate the Celery worker. Export one version at a time in production.

### Infrastructure

- **No persistent Celery result backend.** Restarting the `celery_worker` container clears in-memory job state. Jobs that were `processing` when the worker restarted will appear stuck. Re-trigger processing from the Files page.
- **Media files are stored on the host filesystem** (`data/media/`). There is no S3 or object-storage integration in the current MVP. Back up this directory before wiping Docker volumes.
- **No authentication.** The API has no token or session auth. Do not expose port 8000 to the public internet in its current state.
