# Build from the repository root (Railway build context is the repo root):
#   docker build -f backend/Dockerfile -t talentscout-api .
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1

WORKDIR /app

COPY backend/requirements.txt .
RUN pip install -r requirements.txt

COPY backend/app ./app

# Without DATABASE_URL the API falls back to SQLite under DATA_DIR.
# On Railway use DATABASE_URL (Postgres); attach a Railway Volume to /data only if you need local files.
ENV DATA_DIR=/data CACHE_DIR=/data/cache

# Railway injects PORT; default 8000 for local `docker run -p 8000:8000`.
ENV PORT=8000
EXPOSE 8000
CMD ["sh", "-c", "uvicorn app.api.main:app --host 0.0.0.0 --port ${PORT}"]
