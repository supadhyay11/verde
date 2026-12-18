"""Run in CI from native-shell/ before gradle. Sets the Play versionCode (so every
build is newer than the last) and, when a keystore is provided through
environment variables, wires up release signing. Secrets come only from
environment variables; nothing is written to the repo."""
import os
import re

gp = "android/app/build.gradle"
s = open(gp).read()
s = re.sub(r"versionCode \d+", "versionCode " + os.environ["RUN_NUMBER"], s, count=1)
s = re.sub(r'versionName "[^"]*"', 'versionName "1.0.0"', s, count=1)
if os.environ.get("OLIVIO_KEYSTORE_PATH") and "signingConfigs.upload" not in s:
    upload = (
        "    signingConfigs {\n"
        "        upload {\n"
        "            storeFile file(System.getenv('OLIVIO_KEYSTORE_PATH'))\n"
        "            storePassword System.getenv('OLIVIO_KEYSTORE_PASSWORD')\n"
        "            keyAlias System.getenv('OLIVIO_KEY_ALIAS')\n"
        "            keyPassword System.getenv('OLIVIO_KEYSTORE_PASSWORD')\n"
        "        }\n"
        "    }\n"
        "    buildTypes {"
    )
    s = s.replace("    buildTypes {", upload, 1)
    s = s.replace("        release {\n", "        release {\n            signingConfig signingConfigs.upload\n", 1)
open(gp, "w").write(s)
print("android build configured; signed =", bool(os.environ.get("OLIVIO_KEYSTORE_PATH")))
