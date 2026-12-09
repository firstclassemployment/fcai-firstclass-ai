from PIL import Image
import os

src = r"C:\Users\DELL\Downloads\fcai-logo-square.png"
img = Image.open(src).convert("RGBA")
w, h = img.size
# Composite onto black (attached artwork is gold on black)
bg = Image.new("RGBA", (w, h), (0, 0, 0, 255))
img = Image.alpha_composite(bg, img).convert("RGB")
px = img.load()

def lerp(a, b, t):
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))

DARK = (168, 108, 8)    # deep gold (right side of swoosh)
LIGHT = (255, 214, 74)  # bright gold (left/top highlights)
for y in range(h):
    for x in range(w):
        r, g, b = px[x, y]
        # Neutral grey/white background (low saturation) -> pure black, as in the attached artwork.
        if max(r, g, b) - min(r, g, b) < 28:
            px[x, y] = (0, 0, 0)
            continue
        lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255.0
        t = max(0.0, min(1.0, (lum - 0.04) / 0.82))
        px[x, y] = lerp(DARK, LIGHT, t)

gold = img.convert("RGBA")
out = r"C:\Users\DELL\Downloads\fcai-logo-gold.png"
gold.save(out)
print("saved gold:", out, gold.size, os.path.getsize(out))

# Installer icon: 512x512 (pad 500->512 on black) + ICO multi-size
canvas = Image.new("RGBA", (512, 512), (0, 0, 0, 255))
small = gold.resize((500, 500), Image.LANCZOS)
canvas.alpha_composite(small, (6, 6))
icon_out = r"D:\AI-Development\FCAI\apps\desktop\build\icon.png"
canvas.save(icon_out)
canvas.save(r"D:\AI-Development\FCAI\apps\desktop\build\icon.ico", sizes=[(256,256),(128,128),(64,64),(48,48),(32,32),(16,16)])
print("icon png/ico written")

# Desktop bundled default logo asset (500px)
asset_dir = r"D:\AI-Development\FCAI\apps\desktop\src\assets"
os.makedirs(asset_dir, exist_ok=True)
gold.save(os.path.join(asset_dir, "default-logo.png"))
# Temporary public copy for visual check
gold.save(r"D:\AI-Development\FCAI\apps\web\public\check-gold.png")
print("desktop asset + check copy written")
