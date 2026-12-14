import math
import os
from PIL import Image, ImageDraw, ImageFont

RES_DIR = r"C:\Users\Harshit Singh\OneDrive\Desktop\ITW App\android\app\src\main\res"


def load_font(size):
    for path in [
        r"C:\Windows\Fonts\segoeuib.ttf",
        r"C:\Windows\Fonts\arialbd.ttf",
        r"C:\Windows\Fonts\calibrib.ttf",
    ]:
        if os.path.exists(path):
            return ImageFont.truetype(path, size)
    return ImageFont.load_default()


def load_regular_font(size):
    for path in [
        r"C:\Windows\Fonts\segoeui.ttf",
        r"C:\Windows\Fonts\arial.ttf",
        r"C:\Windows\Fonts\calibri.ttf",
    ]:
        if os.path.exists(path):
            return ImageFont.truetype(path, size)
    return ImageFont.load_default()


def lerp_color(c1, c2, t):
    return tuple(int(c1[i] + (c2[i] - c1[i]) * t) for i in range(len(c1)))


def draw_gradient_bg(w, h, top_left=(30, 27, 75), mid=(37, 99, 235), bottom_right=(6, 182, 212)):
    """Fast scanline diagonal linear gradient using 1px resize trick + soft glow accents."""
    grad = Image.new("RGBA", (256, 256))
    px = grad.load()
    for y in range(256):
        for x in range(256):
            t = (x + y) / 510.0
            if t < 0.55:
                c = lerp_color(top_left, mid, t / 0.55)
            else:
                c = lerp_color(mid, bottom_right, (t - 0.55) / 0.45)
            px[x, y] = (*c, 255)
    bg = grad.resize((w, h), Image.Resampling.BICUBIC)

    # Soft ambient radial highlights
    glow = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    m = min(w, h)
    gd.ellipse([-int(m * 0.15), -int(m * 0.15), int(m * 0.65), int(m * 0.65)], fill=(129, 140, 248, 55))
    gd.ellipse([w - int(m * 0.60), h - int(m * 0.60), w + int(m * 0.20), h + int(m * 0.20)], fill=(34, 211, 238, 65))
    bg.alpha_composite(glow)
    return bg


def draw_star(draw, cx, cy, outer_r, inner_r, fill):
    pts = []
    for i in range(8):
        angle = i * math.pi / 4.0
        r = outer_r if i % 2 == 0 else inner_r
        pts.append((cx + r * math.sin(angle), cy - r * math.cos(angle)))
    draw.polygon(pts, fill=fill)


def draw_emblem_layer(size=1024, tilt_deg=-8):
    """Creates crisp BookMyCollege 3D ticket + QR dots + sparkle star centered inside safe zone."""
    # Draw unrotated ticket onto transparent canvas, then rotate smoothly
    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(canvas)

    left = int(size * 0.21)
    right = int(size * 0.79)
    top = int(size * 0.31)
    bottom = int(size * 0.69)
    radius = int(size * 0.065)

    # 1. Back ticket silhouette (coral/amber shadow card rotated slightly via offset)
    back = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    bd = ImageDraw.Draw(back)
    bd.rounded_rectangle(
        [left + int(size * 0.015), top - int(size * 0.025), right + int(size * 0.015), bottom - int(size * 0.025)],
        radius=radius,
        fill=(245, 158, 11, 235),
    )
    back = back.rotate(10, resample=Image.Resampling.BICUBIC)
    canvas.alpha_composite(back)

    # 2. Main crisp white ticket card + drop shadow
    ticket = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    td = ImageDraw.Draw(ticket)
    td.rounded_rectangle([left + 8, top + 16, right + 8, bottom + 16], radius=radius, fill=(15, 23, 42, 95))
    td.rounded_rectangle([left, top, right, bottom], radius=radius, fill=(255, 255, 255, 255))

    # Vibrant top accent ribbon (gradient bar look with two segments: Amber -> Pink)
    rib_top = top + int(size * 0.032)
    rib_h = int(size * 0.048)
    rib_left = left + int(size * 0.055)
    rib_right = right - int(size * 0.055)
    td.rounded_rectangle([rib_left, rib_top, rib_right, rib_top + rib_h], radius=rib_h // 2, fill=(37, 99, 235, 255))
    # Right accent highlight pill on the ribbon
    td.rounded_rectangle([int(size * 0.56), rib_top, rib_right, rib_top + rib_h], radius=rib_h // 2, fill=(245, 158, 11, 255))

    # Mini stylized QR matrix on left side of ticket
    qr_x = left + int(size * 0.065)
    qr_y = top + int(size * 0.115)
    cell = int(size * 0.028)
    gap = int(size * 0.010)
    pattern = [
        [1, 1, 0, 1],
        [1, 0, 1, 1],
        [0, 1, 1, 0],
        [1, 1, 0, 1],
    ]
    for r_i, row in enumerate(pattern):
        for c_i, val in enumerate(row):
            if val:
                x0 = qr_x + c_i * (cell + gap)
                y0 = qr_y + r_i * (cell + gap)
                td.rounded_rectangle([x0, y0, x0 + cell, y0 + cell], radius=int(size * 0.006), fill=(30, 58, 138, 255))

    # Bold "BMC" typography on right side of ticket
    font = load_font(int(size * 0.128))
    bbox = td.textbbox((0, 0), "BMC", font=font)
    tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
    tx = int(size * 0.57) - tw // 2 - bbox[0]
    ty = int(size * 0.52) - th // 2 - bbox[1]
    td.text((tx, ty), "BMC", font=font, fill=(15, 23, 42, 255))

    # Perforation side notches punched out cleanly
    notch_r = int(size * 0.042)
    cy = size // 2
    mask = ticket.getchannel("A")
    md = ImageDraw.Draw(mask)
    md.ellipse([left - notch_r, cy - notch_r, left + notch_r, cy + notch_r], fill=0)
    md.ellipse([right - notch_r, cy - notch_r, right + notch_r, cy + notch_r], fill=0)
    ticket.putalpha(mask)

    canvas.alpha_composite(ticket)
    canvas = canvas.rotate(tilt_deg, resample=Image.Resampling.BICUBIC)

    # 3. Crisp golden 4-point sparkle stars at top-right and bottom-left of safe zone
    sd = ImageDraw.Draw(canvas)
    draw_star(sd, int(size * 0.74), int(size * 0.25), int(size * 0.068), int(size * 0.022), (250, 204, 21, 255))
    draw_star(sd, int(size * 0.26), int(size * 0.75), int(size * 0.042), int(size * 0.014), (103, 232, 249, 255))

    return canvas


def make_round(img):
    size = img.size[0]
    mask = Image.new("L", (size, size), 0)
    ImageDraw.Draw(mask).ellipse([0, 0, size, size], fill=255)
    out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    out.paste(img, (0, 0), mask)
    return out


def generate_icons():
    fg_master = draw_emblem_layer(1024, tilt_deg=-6)
    bg_master = draw_gradient_bg(1024, 1024)

    # Adaptive foreground scales nicely inside 108dp canvas; legacy square scales icon slightly larger
    sq_master = bg_master.copy()
    fg_legacy = fg_master.resize((int(1024 * 1.18), int(1024 * 1.18)), Image.Resampling.LANCZOS)
    off = (1024 - fg_legacy.size[0]) // 2
    sq_master.alpha_composite(fg_legacy, (off, off))
    rd_master = make_round(sq_master)

    DENSITIES = {
        "mipmap-mdpi": (48, 108),
        "mipmap-hdpi": (72, 162),
        "mipmap-xhdpi": (96, 216),
        "mipmap-xxhdpi": (144, 324),
        "mipmap-xxxhdpi": (192, 432),
    }

    for folder, (legacy_sz, fg_sz) in DENSITIES.items():
        out_dir = os.path.join(RES_DIR, folder)
        sq_master.resize((legacy_sz, legacy_sz), Image.Resampling.LANCZOS).save(os.path.join(out_dir, "ic_launcher.png"))
        rd_master.resize((legacy_sz, legacy_sz), Image.Resampling.LANCZOS).save(os.path.join(out_dir, "ic_launcher_round.png"))
        fg_master.resize((fg_sz, fg_sz), Image.Resampling.LANCZOS).save(os.path.join(out_dir, "ic_launcher_foreground.png"))

    # Also update drawable/ic_launcher_background.xml with smooth Indigo-to-Cyan Android adaptive gradient
    bg_xml_path = os.path.join(RES_DIR, "drawable", "ic_launcher_background.xml")
    with open(bg_xml_path, "w", encoding="utf-8") as f:
        f.write("""<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">
    <gradient
        android:type="linear"
        android:angle="315"
        android:startColor="#1E1B4B"
        android:centerColor="#2563EB"
        android:endColor="#06B6D4" />
</shape>
""")

    # Adaptive mipmap-anydpi-v26 uses @drawable/ic_launcher_background now
    for xml_name in ["ic_launcher.xml", "ic_launcher_round.xml"]:
        p = os.path.join(RES_DIR, "mipmap-anydpi-v26", xml_name)
        with open(p, "w", encoding="utf-8") as f:
            f.write("""<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@drawable/ic_launcher_background"/>
    <foreground android:drawable="@mipmap/ic_launcher_foreground"/>
</adaptive-icon>
""")

    print("Generated vibrant BookMyCollege launcher icons and adaptive gradient background!")
    return fg_master


def generate_splashes(fg_master):
    for root, dirs, files in os.walk(RES_DIR):
        if "splash.png" not in files:
            continue
        p = os.path.join(root, "splash.png")
        with Image.open(p) as im:
            w, h = im.size

        bg = draw_gradient_bg(w, h, top_left=(15, 23, 42), mid=(30, 58, 138), bottom_right=(37, 99, 235))
        m = min(w, h)
        logo_sz = int(m * 0.42)
        logo = fg_master.resize((logo_sz, logo_sz), Image.Resampling.LANCZOS)

        lx = (w - logo_sz) // 2
        ly = int(h * 0.44) - logo_sz // 2
        bg.alpha_composite(logo, (lx, ly))

        draw = ImageDraw.Draw(bg)
        title_font = load_font(max(18, int(m * 0.08)))
        sub_font = load_regular_font(max(11, int(m * 0.036)))

        title = "BookMyCollege"
        tb = draw.textbbox((0, 0), title, font=title_font)
        tw = tb[2] - tb[0]
        tx = (w - tw) // 2 - tb[0]
        ty = ly + logo_sz - int(logo_sz * 0.06)
        draw.text((tx, ty), title, font=title_font, fill=(255, 255, 255, 255))

        sub = "CAMPUS EVENTS  •  QR TICKET WALLET"
        sb = draw.textbbox((0, 0), sub, font=sub_font)
        sw = sb[2] - sb[0]
        sx = (w - sw) // 2 - sb[0]
        sy = ty + (tb[3] - tb[1]) + max(8, int(m * 0.025))
        draw.text((sx, sy), sub, font=sub_font, fill=(191, 219, 254, 240))

        bg.convert("RGB").save(p, format="PNG")

    print("Generated branded BookMyCollege splash screens across all drawable densities!")


if __name__ == "__main__":
    fg = generate_icons()
    generate_splashes(fg)
