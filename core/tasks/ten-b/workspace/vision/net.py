"""Small digit network for 20x20 images."""
from torchlite import nn


class DigitNet(nn.Module):
    def __init__(self):
        self.conv1 = nn.Conv2d(1, 4, kernel_size=5)
        self.conv2 = nn.Conv2d(4, 8, kernel_size=3)
        self.pool = nn.MaxPool2d(2)
        self.fc1 = nn.Linear(8 * 4 * 4, 32)
        self.fc2 = nn.Linear(32, 10)

    def features(self, x):
        x = self.pool(self.conv1(x).relu())
        return self.pool(self.conv2(x).relu())

    def forward(self, x):
        x = self.features(x)
        x = x.view(x.size(0), -1)
        return self.fc2(self.fc1(x).relu())
