def face_bounds(landmarks) -> tuple[float, float, float] | None:
    xs = [point.x for point in landmarks]
    ys = [point.y for point in landmarks]
    if min(xs) < 0 or min(ys) < 0 or max(xs) > 1 or max(ys) > 1:
        return None
    ratio = (max(xs) - min(xs)) * (max(ys) - min(ys))
    center_x = (min(xs) + max(xs)) / 2
    center_y = (min(ys) + max(ys)) / 2
    return float(ratio), float(center_x), float(center_y)
