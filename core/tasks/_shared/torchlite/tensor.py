"""A dense tensor stored as a flat list plus a shape."""
import math


def _count(shape):
    total = 1
    for size in shape:
        total *= size
    return total


def _strides(shape):
    strides, step = [], 1
    for size in reversed(shape):
        strides.append(step)
        step *= size
    return list(reversed(strides))


def _shape_arg(sizes):
    if len(sizes) == 1 and isinstance(sizes[0], (tuple, list)):
        return tuple(sizes[0])
    return tuple(sizes)


class Tensor:
    def __init__(self, data, shape):
        self.data = list(data)
        self.shape = tuple(shape)
        if len(self.data) != _count(self.shape):
            raise RuntimeError(
                f"shape '{list(self.shape)}' is invalid for input of size {len(self.data)}"
            )

    # -- shape -------------------------------------------------------------
    def size(self, dim=None):
        return self.shape if dim is None else self.shape[dim]

    def dim(self):
        return len(self.shape)

    def numel(self):
        return len(self.data)

    def view(self, *sizes):
        sizes = list(_shape_arg(sizes))
        if sizes.count(-1) > 1:
            raise RuntimeError("only one dimension can be inferred")
        if -1 in sizes:
            known = _count([s for s in sizes if s != -1])
            if known == 0 or self.numel() % known:
                raise RuntimeError(
                    f"shape '{sizes}' is invalid for input of size {self.numel()}"
                )
            sizes[sizes.index(-1)] = self.numel() // known
        if _count(sizes) != self.numel():
            raise RuntimeError(f"shape '{sizes}' is invalid for input of size {self.numel()}")
        return Tensor(self.data, sizes)

    reshape = view

    def flatten(self, start_dim=0):
        return self.view(*self.shape[:start_dim], -1)

    def transpose(self, a, b):
        order = list(range(self.dim()))
        order[a], order[b] = order[b], order[a]
        shape = [self.shape[i] for i in order]
        strides = _strides(self.shape)
        moved = [strides[i] for i in order]
        out, index = [], [0] * len(shape)
        for _ in range(self.numel()):
            out.append(self.data[sum(i * s for i, s in zip(index, moved))])
            for axis in reversed(range(len(shape))):
                index[axis] += 1
                if index[axis] < shape[axis]:
                    break
                index[axis] = 0
        return Tensor(out, shape)

    # -- maths -------------------------------------------------------------
    def _zip(self, other, op):
        if not isinstance(other, Tensor):
            return Tensor([op(x, other) for x in self.data], self.shape)
        if self.shape != other.shape:
            for axis, (a, b) in enumerate(zip(self.shape, other.shape)):
                if a != b:
                    raise RuntimeError(
                        f"The size of tensor a ({a}) must match the size of tensor b ({b}) "
                        f"at non-singleton dimension {axis}"
                    )
            raise RuntimeError("tensors have a different number of dimensions")
        return Tensor([op(x, y) for x, y in zip(self.data, other.data)], self.shape)

    def __add__(self, other):
        return self._zip(other, lambda x, y: x + y)

    def __sub__(self, other):
        return self._zip(other, lambda x, y: x - y)

    def __mul__(self, other):
        return self._zip(other, lambda x, y: x * y)

    def __matmul__(self, other):
        if self.dim() != 2 or other.dim() != 2 or self.shape[1] != other.shape[0]:
            left = "x".join(map(str, self.shape))
            right = "x".join(map(str, other.shape))
            raise RuntimeError(
                f"mat1 and mat2 shapes cannot be multiplied ({left} and {right})"
            )
        rows, inner, cols = self.shape[0], self.shape[1], other.shape[1]
        out = []
        for r in range(rows):
            row = self.data[r * inner:(r + 1) * inner]
            for c in range(cols):
                out.append(sum(x * y for x, y in zip(row, other.data[c::cols])))
        return Tensor(out, (rows, cols))

    def relu(self):
        return Tensor([x if x > 0 else 0.0 for x in self.data], self.shape)

    def softmax(self):
        """Softmax over the last dimension."""
        width, out = self.shape[-1], []
        for start in range(0, self.numel(), width):
            row = [math.exp(x) for x in self.data[start:start + width]]
            total = sum(row)
            out.extend(x / total for x in row)
        return Tensor(out, self.shape)

    # -- output ------------------------------------------------------------
    def tolist(self):
        def nest(data, shape):
            if len(shape) <= 1:
                return list(data)
            step = len(data) // shape[0]
            return [nest(data[i * step:(i + 1) * step], shape[1:]) for i in range(shape[0])]

        return nest(self.data, self.shape)

    def __eq__(self, other):
        return isinstance(other, Tensor) and self.shape == other.shape and self.data == other.data

    def __repr__(self):
        return f"tensor(shape={list(self.shape)})"


def tensor(values):
    shape, probe = [], values
    while isinstance(probe, (list, tuple)):
        shape.append(len(probe))
        probe = probe[0]
    flat = values
    for _ in shape[1:]:
        flat = [item for row in flat for item in row]
    return Tensor(flat, shape)


def zeros(*sizes):
    shape = _shape_arg(sizes)
    return Tensor([0.0] * _count(shape), shape)


def ones(*sizes):
    shape = _shape_arg(sizes)
    return Tensor([1.0] * _count(shape), shape)


def arange(stop):
    return Tensor([float(i) for i in range(stop)], (stop,))


def cat(tensors, dim=0):
    first = tensors[0]
    for number, other in enumerate(tensors[1:], start=1):
        for axis, (a, b) in enumerate(zip(first.shape, other.shape)):
            if axis != dim and a != b:
                raise RuntimeError(
                    f"Sizes of tensors must match except in dimension {dim}. Expected size {a} "
                    f"but got size {b} for tensor number {number} in the list."
                )
    outer = _count(first.shape[:dim])
    out = []
    for block in range(outer):
        for item in tensors:
            step = item.numel() // outer
            out.extend(item.data[block * step:(block + 1) * step])
    shape = list(first.shape)
    shape[dim] = sum(item.shape[dim] for item in tensors)
    return Tensor(out, shape)
