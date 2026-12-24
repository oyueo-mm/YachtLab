"""주사위 한 면의 좌표와 눈·모서리까지의 거리, 여러 재질이 함께 쓰는 도형"""
import numpy as np
from solid import *

RAD, PIP = 0.105, 0.078  # 모서리 둥글기, 눈 반지름 (src/dice3d/next/geometry.ts와 같은 값)
V = lambda *a: np.array(a, np.float32)
FACES = [(2, V(1, 0, 0), V(0, 0, -1), V(0, 1, 0)), (5, V(-1, 0, 0), V(0, 0, 1), V(0, 1, 0)), (1, V(0, 1, 0), V(1, 0, 0), V(0, 0, -1)),
         (6, V(0, -1, 0), V(1, 0, 0), V(0, 0, 1)), (3, V(0, 0, 1), V(1, 0, 0), V(0, 1, 0)), (4, V(0, 0, -1), V(-1, 0, 0), V(0, 1, 0))]
PIPS = {1: [(50, 50)], 2: [(28, 28), (72, 72)], 3: [(28, 28), (50, 50), (72, 72)], 4: [(28, 28), (72, 28), (28, 72), (72, 72)],
        5: [(28, 28), (72, 28), (50, 50), (28, 72), (72, 72)], 6: [(28, 25), (72, 25), (28, 50), (72, 50), (28, 75), (72, 75)]}


class Cell:
    """한 면의 모든 화소에 대한 위치·눈까지 거리·모서리까지 거리"""

    def __init__(s, k, n):
        s.value, N, U, W = FACES[k]
        a = (np.arange(n, dtype=np.float32) + 0.5) / n - 0.5
        s.u, s.v = np.meshgrid(a, -a)
        q = N * 0.5 + U * s.u[..., None] + W * s.v[..., None]
        inner = np.clip(q, -0.5 + RAD, 0.5 - RAD)
        d = q - inner
        s.p = inner + RAD * d / np.maximum(1e-6, np.linalg.norm(d, axis=-1, keepdims=True))
        s.n = d / np.maximum(1e-6, np.linalg.norm(d, axis=-1, keepdims=True))
        s.rho = np.min([np.hypot(s.u - (x / 100 - 0.5), s.v - (0.5 - y / 100)) for x, y in PIPS[s.value]], axis=0)
        s.edge = 0.5 - np.maximum(np.abs(s.u), np.abs(s.v))  # 0 = 이웃 면과 만나는 선
        px = 1.0 / n
        s.pip = step(PIP + px * 0.7, PIP - px * 0.7, s.rho)
        s.k = k


def box(s, r):
    """안쪽으로 r 들어온 둥근 사각형까지의 부호 거리(안이 음수)"""
    qx, qy = np.abs(s.u) - (0.5 - r) + 0.07, np.abs(s.v) - (0.5 - r) + 0.07
    return np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0) - 0.07


def quiet(s, w=0.075):
    """눈 둘레의 빈자리: 무늬는 여기서 사라져 눈금이 먼저 읽힌다(0 = 눈 곁, 1 = 무늬 그대로)"""
    return step(PIP + 0.010, PIP + w, s.rho)


def border(s):
    """눈과 모서리 사이의 띠(폭 0.07). (띠 안 = 1, 가는 두 줄, 변을 따라 가운데에서 잰 거리, 띠 가운데에서 잰 거리, 귀까지 거리)"""
    big, run = np.maximum(np.abs(s.u), np.abs(s.v)), np.minimum(np.abs(s.u), np.abs(s.v))
    d = box(s, 0.130)
    wide = np.abs(d) - 0.034
    return step(0.002, -0.002, wide), step(0.0058, 0.0034, np.abs(wide)), run, -d, np.hypot(np.abs(s.u) - 0.355, np.abs(s.v) - 0.355)


def leaflet(x, y, L, w, turn):
    """원점에서 turn 방향으로 뻗은 잎: (가면, 잎맥)"""
    a, b = x * np.cos(turn) + y * np.sin(turn), -x * np.sin(turn) + y * np.cos(turn)
    t = np.clip(a / L, 0, 1)
    half = w * np.sin(np.pi * t ** 0.8)
    m = step(-0.0008, 0.0022, half - np.abs(b)) * (a > 0) * (a < L)
    return m, m * step(0.0030, 0.0010, np.abs(b))


def crease(f, n):
    """값이 0인 자리까지의 화면 거리: 맥이 어디서나 같은 굵기로 가늘다"""
    gy, gx = np.gradient(f, 1.0 / n)
    return np.abs(f) / (np.hypot(gx, gy) + 0.6)
FREE = {1: ((0.25, 0.25), (-0.25, -0.25), (0.25, -0.25), (-0.25, 0.25)), 2: ((0.23, 0.23), (-0.23, -0.23)), 3: ((0.23, 0.23), (-0.23, -0.23)), 4: ((0, 0), (0, 0.27), (0, -0.27)),
        5: ((0, 0.27), (0, -0.27), (0.27, 0), (-0.27, 0)), 6: ((0, 0.125), (0, -0.125))}  # 눈이 비켜 있는 자리: 단계가 오를 때 장식이 놓이는 곳


def star5(s, x0, y0, R, turn=0.0):
    x, y = s.u - x0, s.v - y0
    a = np.abs((np.arctan2(x, y) + turn + np.pi / 5) % (2 * np.pi / 5) - np.pi / 5)
    d = np.hypot(x, y) * (np.cos(a) + 1.15 * np.sin(a)) / R
    return step(1.04, 0.94, d), np.sqrt(np.clip(1 - d * d, 0, 1))


def holly(s, x0, y0, R):
    """호랑가시 잎 두 장과 열매 세 알: (잎 가면, 잎맥, 열매 가면, 열매 봉긋함)"""
    leaf, rib, ber, dome = (np.zeros_like(s.u) for _ in range(4))
    for a in (np.radians(28), np.radians(152)):
        x, y = (s.u - x0) * np.cos(a) + (s.v - y0) * np.sin(a), -(s.u - x0) * np.sin(a) + (s.v - y0) * np.cos(a)
        t = np.clip((x - 0.10 * R) / (0.95 * R), 0, 1)
        half = R * 0.34 * np.sqrt(np.sin(np.pi * t)) * (1 - 0.42 * np.abs(np.sin(np.pi * 3 * t)))  # 가시처럼 뾰족한 물결 가장자리
        m = step(0.0, 0.0035, half - np.abs(y)) * (t > 0) * (t < 1)
        leaf = np.maximum(leaf, m)
        rib = np.maximum(rib, m * np.maximum(step(0.0030, 0.0012, np.abs(y)), 0.6 * step(0.0022, 0.0008, np.abs(((x - np.abs(y)) / (0.16 * R)) % 1 - 0.5) * 0.16 * R)))
    for bx, by in ((-0.13, -0.10), (0.14, -0.12), (0.0, 0.12)):
        d = np.hypot(s.u - x0 - bx * R, s.v - y0 - by * R) / (0.155 * R)
        ber, dome = np.maximum(ber, step(1.04, 0.94, d)), np.maximum(dome, np.sqrt(np.clip(1 - d * d, 0, 1)))
    return leaf, rib, ber, dome
