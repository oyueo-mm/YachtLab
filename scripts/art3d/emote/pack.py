"""렌더한 칸을 투명 시트 한 장(6×6)으로 묶는다. 사용: python pack.py <칸 폴더> <출력.webp> [칸 크기]"""
import glob, sys
import numpy as np
from PIL import Image

src, out, size = sys.argv[1], sys.argv[2], int(sys.argv[3]) if len(sys.argv) > 3 else 256
files = sorted(glob.glob(f"{src}/*.png"))
assert len(files) == 36, f"36칸이 필요한데 {len(files)}칸입니다"
u = np.abs(np.linspace(-1, 1, size))
edge = np.clip((1 - np.maximum(u[None, :], u[:, None])) / 0.22, 0, 1) ** 1.5  # 바닥 그림자가 칸 끝에서 잘려 보이지 않게 한다
sheet = Image.new("RGBA", (size * 6, size * 6))
for i, f in enumerate(files):
    a = np.asarray(Image.open(f).convert("RGBA").resize((size, size), Image.LANCZOS)).astype(np.float32)
    shadow = (a[..., :3].max(-1) < 40) & (a[..., 3] < 200)
    al = a[..., 3]
    a[..., 3] = np.where(shadow, np.clip(al - 12, 0, None) * edge, al)
    sheet.paste(Image.fromarray(a.clip(0, 255).astype(np.uint8)), (i % 6 * size, i // 6 * size))
sheet.save(out, "WEBP", quality=84, method=6, alpha_quality=88)
