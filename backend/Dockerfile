FROM mcr.microsoft.com/playwright/python:v1.49.0-noble

WORKDIR /app

# Install Python dependencies
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt && \
    python -m playwright install chromium

# Copy application code
COPY app ./app

# Ensure writable data directory (HF Spaces runs as non-root or root depending on config)
RUN mkdir -p /app/data/screenshots /app/data/reports && chmod -R 777 /app/data

ENV PORT=7860
EXPOSE 7860

CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-7860}"]
