"""Layers with the constructor arguments and shape checks of torch.nn."""
from .tensor import Tensor, zeros


def _weights(count, seed):
    """Small fixed numbers, so that every run is the same."""
    state, out = seed * 7919 + 13, []
    for _ in range(count):
        state = (state * 1103515245 + 12345) % 2147483648
        out.append((state / 2147483648 - 0.5) / 4)
    return out


class Module:
    def forward(self, *inputs):
        raise NotImplementedError

    def __call__(self, *inputs):
        return self.forward(*inputs)

    def named_parameters(self, prefix=""):
        for name, value in vars(self).items():
            if isinstance(value, Tensor):
                yield prefix + name, value
            elif isinstance(value, Module):
                yield from value.named_parameters(prefix + name + ".")

    def state_dict(self):
        return {name: value.tolist() for name, value in self.named_parameters()}

    def load_state_dict(self, state, strict=True):
        from .tensor import tensor

        problems = []
        own = dict(self.named_parameters())
        loaded = {name: tensor(values) for name, values in state.items()}
        if strict:
            missing = sorted(set(own) - set(loaded))
            if missing:
                problems.append("Missing key(s) in state_dict: " + ", ".join(missing) + ".")
        for name, value in loaded.items():
            if name in own and own[name].shape != value.shape:
                problems.append(
                    f"size mismatch for {name}: copying a param with shape "
                    f"torch.Size({list(value.shape)}) from checkpoint, the shape in current "
                    f"model is torch.Size({list(own[name].shape)})."
                )
        if problems:
            raise RuntimeError(
                f"Error(s) in loading state_dict for {type(self).__name__}:\n\t"
                + "\n\t".join(problems)
            )
        for name, value in loaded.items():
            if name in own:
                own[name].data = list(value.data)


class Linear(Module):
    def __init__(self, in_features, out_features, bias=True):
        self.in_features, self.out_features = in_features, out_features
        self.weight = Tensor(_weights(in_features * out_features, 1), (out_features, in_features))
        self.bias = zeros(out_features) if bias else None

    def forward(self, x):
        flat = x.view(-1, x.shape[-1])
        out = flat @ self.weight.transpose(0, 1)
        if self.bias is not None:
            width = self.out_features
            out = Tensor(
                [value + self.bias.data[i % width] for i, value in enumerate(out.data)], out.shape
            )
        return out.view(*x.shape[:-1], self.out_features)


class Conv2d(Module):
    def __init__(self, in_channels, out_channels, kernel_size, stride=1, padding=0):
        self.in_channels, self.out_channels = in_channels, out_channels
        self.kernel_size, self.stride, self.padding = kernel_size, stride, padding
        shape = (out_channels, in_channels, kernel_size, kernel_size)
        self.weight = Tensor(_weights(out_channels * in_channels * kernel_size ** 2, 2), shape)
        self.bias = zeros(out_channels)

    def forward(self, x):
        batch, channels, height, width = x.shape
        if channels != self.in_channels:
            raise RuntimeError(
                f"Given groups=1, weight of size {list(self.weight.shape)}, expected "
                f"input{list(x.shape)} to have {self.in_channels} channels, but got "
                f"{channels} channels instead"
            )
        k, pad, step = self.kernel_size, self.padding, self.stride
        out_h = (height + 2 * pad - k) // step + 1
        out_w = (width + 2 * pad - k) // step + 1
        out = []
        for n in range(batch):
            for o in range(self.out_channels):
                for row in range(out_h):
                    for col in range(out_w):
                        total = self.bias.data[o]
                        for c in range(channels):
                            for i in range(k):
                                y = row * step + i - pad
                                if not 0 <= y < height:
                                    continue
                                for j in range(k):
                                    z = col * step + j - pad
                                    if 0 <= z < width:
                                        total += (
                                            x.data[((n * channels + c) * height + y) * width + z]
                                            * self.weight.data[((o * channels + c) * k + i) * k + j]
                                        )
                        out.append(total)
        return Tensor(out, (batch, self.out_channels, out_h, out_w))


class MaxPool2d(Module):
    def __init__(self, kernel_size):
        self.kernel_size = kernel_size

    def forward(self, x):
        batch, channels, height, width = x.shape
        k = self.kernel_size
        out = []
        for block in range(batch * channels):
            base = block * height * width
            for row in range(height // k):
                for col in range(width // k):
                    out.append(
                        max(
                            x.data[base + (row * k + i) * width + col * k + j]
                            for i in range(k)
                            for j in range(k)
                        )
                    )
        return Tensor(out, (batch, channels, height // k, width // k))
