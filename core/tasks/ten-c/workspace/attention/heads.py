"""Split a sequence into attention heads and put it back together."""


def split_heads(x, heads):
    """(batch, time, width) -> (batch, heads, time, width / heads)"""
    batch, time, width = x.shape
    if width % heads:
        raise ValueError("width must be divisible by heads")
    return x.view(batch, heads, time, width // heads)


def merge_heads(x):
    """(batch, heads, time, depth) -> (batch, time, heads * depth)"""
    batch, heads, time, depth = x.shape
    return x.transpose(1, 2).reshape(batch, time, heads * depth)
