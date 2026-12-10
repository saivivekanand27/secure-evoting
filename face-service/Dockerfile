FROM python:3.11-slim
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends libgl1 libglib2.0-0 && rm -rf /var/lib/apt/lists/*
RUN python -m pip install --no-cache-dir numpy==1.26.4 pillow==10.2.0 torch==2.2.2 torchvision==0.17.2
RUN python -m pip install --no-cache-dir --no-deps facenet-pytorch==2.6.0
RUN python -m pip install --no-cache-dir requests==2.32.3 tqdm==4.67.1 mediapipe==0.10.21 fastapi==0.115.8 uvicorn==0.34.0 python-multipart==0.0.20
COPY . .
ENV FACE_LANDMARKER_MODEL=/app/models/face_landmarker.task
EXPOSE 8001
CMD ["python", "-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", "8001"]
