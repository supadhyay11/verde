"""Run after `npx cap add android` (from native-shell/). Applies the Verde brand
(icon, splash, notification icon), camera and notification permissions, the
Firebase config for push, the version and release signing.
Signing secrets come from environment variables only."""
import glob
import os
import re
import shutil
from PIL import Image, ImageDraw

GREEN = (20, 83, 45, 255)  # #14532D, Verde's brand green
ASSETS = "assets"
RES = "android/app/src/main/res"
MANIFEST = "android/app/src/main/AndroidManifest.xml"

fg = Image.open(f"{ASSETS}/adaptive-foreground.png").convert("RGBA")
icon = Image.open(f"{ASSETS}/icon.png").convert("RGBA")

# Launcher icons (adaptive background colour + legacy square and round icons).
with open(f"{RES}/values/ic_launcher_background.xml", "w") as f:
    f.write('<?xml version="1.0" encoding="utf-8"?>\n<resources>\n'
            '    <color name="ic_launcher_background">#14532D</color>\n</resources>\n')

dens = {"mdpi": 1, "hdpi": 1.5, "xhdpi": 2, "xxhdpi": 3, "xxxhdpi": 4}
for d, k in dens.items():
    out = f"{RES}/mipmap-{d}"
    big = round(108 * k)
    fg.resize((big, big), Image.LANCZOS).save(f"{out}/ic_launcher_foreground.png")
    sz = round(48 * k)
    square = icon.resize((sz, sz), Image.LANCZOS)
    square.save(f"{out}/ic_launcher.png")
    mask = Image.new("L", (sz * 4, sz * 4), 0)
    ImageDraw.Draw(mask).ellipse((0, 0, sz * 4 - 1, sz * 4 - 1), fill=255)
    mask = mask.resize((sz, sz), Image.LANCZOS)
    round_img = Image.new("RGBA", (sz, sz), (0, 0, 0, 0))
    round_img.paste(square, (0, 0), mask)
    round_img.save(f"{out}/ic_launcher_round.png")

# Splash: brand green with the sprout centred (shown for a moment before the site loads).
for p in glob.glob(f"{RES}/drawable*/splash.png"):
    w, h = Image.open(p).size
    img = Image.new("RGBA", (w, h), GREEN)
    s = round(min(w, h) * 0.45)
    img.alpha_composite(fg.resize((s, s), Image.LANCZOS), ((w - s) // 2, (h - s) // 2))
    img.convert("RGB").save(p)

# Notification icon: Android draws it as a flat white silhouette.
alpha = fg.split()[3]
for d, k in dens.items():
    sz = round(24 * k)
    img = Image.new("RGBA", (sz, sz), (255, 255, 255, 0))
    img.putalpha(alpha.resize((sz, sz), Image.LANCZOS))
    os.makedirs(f"{RES}/drawable-{d}", exist_ok=True)
    img.save(f"{RES}/drawable-{d}/ic_stat_verde.png")

# Permissions: camera for visit photos (not required to install), and
# Android 13+ notification permission.
m = open(MANIFEST).read()
inet = '<uses-permission android:name="android.permission.INTERNET" />'
extra = []
if "android.permission.CAMERA" not in m:
    extra += ['<uses-permission android:name="android.permission.CAMERA" />',
              '<uses-feature android:name="android.hardware.camera" android:required="false" />']
if "POST_NOTIFICATIONS" not in m:
    extra += ['<uses-permission android:name="android.permission.POST_NOTIFICATIONS" />']
if extra:
    m = m.replace(inet, inet + "\n    " + "\n    ".join(extra), 1)
if "default_notification_icon" not in m:
    m = m.replace(
        "        <provider",
        '        <meta-data android:name="com.google.firebase.messaging.default_notification_icon"\n'
        '            android:resource="@drawable/ic_stat_verde" />\n'
        '        <meta-data android:name="com.google.firebase.messaging.default_notification_color"\n'
        '            android:resource="@color/ic_launcher_background" />\n\n'
        "        <provider",
        1,
    )
open(MANIFEST, "w").write(m)

# Firebase config for push (public app config, not a secret).
if os.path.exists("google-services.json"):
    shutil.copy("google-services.json", "android/app/google-services.json")
else:
    print("WARNING: google-services.json missing - push will not work in this build")

# Version and signing.
gp = "android/app/build.gradle"
s = open(gp).read()
s = re.sub(r"versionCode \d+", "versionCode " + os.environ.get("RUN_NUMBER", "1"), s, count=1)
s = re.sub(r'versionName "[^"]*"', 'versionName "1.0.0"', s, count=1)
if os.environ.get("VERDE_KEYSTORE_PATH"):
    upload = (
        "    signingConfigs {\n"
        "        upload {\n"
        "            storeFile file(System.getenv('VERDE_KEYSTORE_PATH'))\n"
        "            storePassword System.getenv('VERDE_KEYSTORE_PASSWORD')\n"
        "            keyAlias System.getenv('VERDE_KEY_ALIAS')\n"
        "            keyPassword System.getenv('VERDE_KEYSTORE_PASSWORD')\n"
        "        }\n"
        "    }\n"
        "    buildTypes {"
    )
    s = s.replace("    buildTypes {", upload, 1)
    s = s.replace("        release {\n", "        release {\n            signingConfig signingConfigs.upload\n", 1)
open(gp, "w").write(s)
print("customized android")
