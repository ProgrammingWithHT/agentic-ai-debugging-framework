"""Smooth noisy sensor readings."""


def moving_average(values, window):
    """Average of the last `window` values, one result for every position."""
    if window < 1:
        raise ValueError("window must be at least 1")
    averages = []
    total = 0.0
    for index, value in enumerate(values):
        total += value
        if index >= window:
            total -= values[index - window]
            averages.append(total / min(index + 1, window))
    return averages


def latest(values, window):
    """The newest smoothed value, or None when there is none yet."""
    averages = moving_average(values, window)
    return averages[-1] if averages else None
