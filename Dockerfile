FROM python:3.13-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
    libtiff6 \
    libjpeg62-turbo \
    zlib1g \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY . .

RUN pip install --no-cache-dir -r requirements.txt

CMD uvicorn app:app --host 0.0.0.0 --port ${PORT:-8080}