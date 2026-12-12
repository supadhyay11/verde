"""Run after `npx cap add ios` (from native-shell/), on a Mac or a macOS build
machine. Applies the Verde icon and splash, the camera and photo permission
text, push notification setup (AppDelegate hooks, background mode,
entitlement) and adds GoogleService-Info.plist to the app when it is present.
Opening ios/App/App.xcodeproj in Xcode afterwards only needs a signing team."""
import os
import plistlib
import re
import shutil
from PIL import Image

GREEN = (20, 83, 45, 255)
APP = "ios/App/App"
PBX = "ios/App/App.xcodeproj/project.pbxproj"

# Icon: App Store icons must have no transparency.
Image.open("assets/icon.png").convert("RGB").resize((1024, 1024), Image.LANCZOS).save(
    f"{APP}/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png")

# Splash: brand green with the sprout centred.
fg = Image.open("assets/adaptive-foreground.png").convert("RGBA")
for name in ("splash-2732x2732.png", "splash-2732x2732-1.png", "splash-2732x2732-2.png"):
    img = Image.new("RGBA", (2732, 2732), GREEN)
    s = 900
    img.alpha_composite(fg.resize((s, s), Image.LANCZOS), ((2732 - s) // 2, (2732 - s) // 2))
    img.convert("RGB").save(f"{APP}/Assets.xcassets/Splash.imageset/{name}")

# Info.plist: permission text (shown by iOS when the camera or photos are
# first used for visit photos), push in the background, encryption answer.
ip = f"{APP}/Info.plist"
with open(ip, "rb") as f:
    info = plistlib.load(f)
info["NSCameraUsageDescription"] = (
    "Verde uses the camera so you can take before and after photos of a visit. "
    "Verde usa la cámara para tomar fotos del antes y después de una visita.")
info["NSPhotoLibraryUsageDescription"] = (
    "Verde lets you pick visit photos from your library. "
    "Verde te permite elegir fotos de la visita de tu galería.")
info["NSPhotoLibraryAddUsageDescription"] = (
    "Verde can save visit photos to your library. "
    "Verde puede guardar fotos de la visita en tu galería.")
modes = set(info.get("UIBackgroundModes", []))
modes.add("remote-notification")
info["UIBackgroundModes"] = sorted(modes)
info["ITSAppUsesNonExemptEncryption"] = False
info["CFBundleDisplayName"] = "Verde"
info["CFBundleLocalizations"] = ["en", "es"]
with open(ip, "wb") as f:
    plistlib.dump(info, f)

# AppDelegate: hand the APNs registration to the Firebase Messaging plugin.
ad = f"{APP}/AppDelegate.swift"
s = open(ad).read()
if "capacitorDidRegisterForRemoteNotifications" not in s:
    hooks = '''
    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        NotificationCenter.default.post(name: .capacitorDidRegisterForRemoteNotifications, object: deviceToken)
    }

    func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) {
        NotificationCenter.default.post(name: .capacitorDidFailToRegisterForRemoteNotifications, object: error)
    }

    func application(_ application: UIApplication, didReceiveRemoteNotification userInfo: [AnyHashable: Any], fetchCompletionHandler completionHandler: @escaping (UIBackgroundFetchResult) -> Void) {
        NotificationCenter.default.post(name: Notification.Name.init("didReceiveRemoteNotification"), object: completionHandler, userInfo: userInfo)
    }
}
'''
    s = s.rstrip()
    assert s.endswith("}")
    s = s[:-1].rstrip() + "\n" + hooks
    open(ad, "w").write(s)

pbx = open(PBX).read()

# Push entitlement (production; Xcode uses the development server for debug builds).
ent = f"{APP}/App.entitlements"
with open(ent, "wb") as f:
    plistlib.dump({"aps-environment": "production"}, f)
if "CODE_SIGN_ENTITLEMENTS" not in pbx:
    pbx = pbx.replace("INFOPLIST_FILE = App/Info.plist;",
                      "CODE_SIGN_ENTITLEMENTS = App/App.entitlements;\n\t\t\t\tINFOPLIST_FILE = App/Info.plist;")

# GoogleService-Info.plist (public Firebase app config) as a bundle resource.
if os.path.exists("GoogleService-Info.plist"):
    shutil.copy("GoogleService-Info.plist", f"{APP}/GoogleService-Info.plist")
    if "GoogleService-Info.plist" not in pbx:
        ref, bld = "7E5DA0010000000000000001", "7E5DA0010000000000000002"
        pbx = pbx.replace(
            "/* End PBXBuildFile section */",
            f"\t\t{bld} /* GoogleService-Info.plist in Resources */ = {{isa = PBXBuildFile; fileRef = {ref} /* GoogleService-Info.plist */; }};\n/* End PBXBuildFile section */", 1)
        pbx = pbx.replace(
            "/* End PBXFileReference section */",
            f'\t\t{ref} /* GoogleService-Info.plist */ = {{isa = PBXFileReference; lastKnownFileType = text.plist.xml; path = "GoogleService-Info.plist"; sourceTree = "<group>"; }};\n/* End PBXFileReference section */', 1)
        pbx = re.sub(r"(\t+)(504EC30E1FED79650016851F /\* Assets\.xcassets \*/,\n)",
                     lambda m: f"{m.group(1)}{m.group(2)}{m.group(1)}{ref} /* GoogleService-Info.plist */,\n", pbx, count=1)
        pbx = re.sub(r"(\t+)(504EC30F1FED79650016851F /\* Assets\.xcassets in Resources \*/,\n)",
                     lambda m: f"{m.group(1)}{m.group(2)}{m.group(1)}{bld} /* GoogleService-Info.plist in Resources */,\n", pbx, count=1)
else:
    print("WARNING: GoogleService-Info.plist missing - push will not work in this build")
open(PBX, "w").write(pbx)
print("customized ios")
