"""torchlite: a tiny, pure-Python stand-in for the parts of PyTorch these tasks use.

It follows PyTorch's shape rules and raises errors with the same wording, so a
shape bug looks and behaves like the real thing without a 200 MB install.
"""
from . import nn
from .tensor import Tensor, arange, cat, ones, tensor, zeros

__all__ = ["Tensor", "arange", "cat", "nn", "ones", "tensor", "zeros"]
