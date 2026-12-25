"""Text classifier: embedding -> hidden layer -> classes."""
from torchlite import nn

from model import config


class Classifier(nn.Module):
    def __init__(self):
        self.encoder = nn.Linear(config.EMBED, config.HIDDEN)
        self.head = nn.Linear(128, config.CLASSES)

    def forward(self, x):
        hidden = self.encoder(x).relu()
        return self.head(hidden)
