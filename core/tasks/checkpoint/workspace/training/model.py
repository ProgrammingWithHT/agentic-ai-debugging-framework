from torchlite import nn


class Tagger(nn.Module):
    """Two trained layers and a small head."""

    def __init__(self):
        self.embed = nn.Linear(4, 3)
        self.head = nn.Linear(3, 2)

    def forward(self, x):
        return self.head(self.embed(x).relu())
