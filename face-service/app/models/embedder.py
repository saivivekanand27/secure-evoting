import numpy as np
import torch
from facenet_pytorch import MTCNN, InceptionResnetV1
from PIL import Image


class FaceEmbedder:
    name = "FaceNet"
    version = "vggface2-facenet-pytorch-2.6.0"
    embedding_dim = 512

    def __init__(self) -> None:
        self.mtcnn = MTCNN(image_size=160, margin=20, keep_all=False, device="cpu")
        self.resnet = InceptionResnetV1(pretrained="vggface2").eval()

    def embed(self, rgb: np.ndarray) -> np.ndarray | None:
        pil = Image.fromarray(rgb)
        face = self.mtcnn(pil)
        if face is None:
            return None
        with torch.no_grad():
            embedding = self.resnet(face.unsqueeze(0) if face.ndim == 3 else face)
        embedding = torch.nn.functional.normalize(embedding, p=2, dim=1).cpu().numpy()[0]
        if embedding.shape[0] != 512:
            raise RuntimeError("Unexpected FaceNet embedding dimension")
        return embedding
