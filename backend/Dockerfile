FROM python:3.11-slim

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    PIP_NO_CACHE_DIR=1

WORKDIR /app

# Copy pre-downloaded wheels for faster install on slow PyPI networks
COPY pip-wheels /tmp/pip-wheels

COPY pyproject.toml .
# Install from local wheels first (fast, no network), then resolve remaining from PyPI
RUN pip install --find-links /tmp/pip-wheels --prefer-binary . && rm -rf /tmp/pip-wheels

COPY app ./app

EXPOSE 8000

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--proxy-headers", "--forwarded-allow-ips", "*"]
