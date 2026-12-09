from PIL import Image
p = r"C:\Users\DELL\Downloads\fcai-logo-square.png"
img = Image.open(p).convert("RGBA")
w, h = img.size
print("size:", img.size, "mode:", img.mode)
print("corners:", img.getpixel((2, 2)), img.getpixel((w - 3, 2)), img.getpixel((2, h - 3)), img.getpixel((w - 3, h - 3)))
print("center:", img.getpixel((w // 2, h // 2)))
# count gold-ish pixels (high R, mid G, low B) vs dark pixels
px = img.resize((125, 125))
gold = dark = total = 0
for r, g, b, a in px.getdata():
    total += 1
    if r > 150 and g > 90 and b < 120:
        gold += 1
    if r < 40 and g < 40 and b < 40:
        dark += 1
print(f"gold-ish: {gold/total:.1%}  dark: {dark/total:.1%}  (sampled {total}px)")
