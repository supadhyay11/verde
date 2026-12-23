import * as React from "react"
import type { ReactNode } from "react"
import { VerdeMark } from "@/components/VerdeMark"
import { Button } from "@/components/ui/button"
import { useAuth } from "@/lib/auth-context"
import { useT } from "@/lib/i18n"
import {
  LOCK_AFTER_MS,
  biometricLockEnabled,
  biometricLockSupported,
  unlockWithBiometrics,
} from "@/lib/biometric-lock"

/**
 * Locks the signed-in app behind Face ID / fingerprint (or the phone
 * passcode) when it is opened, and again whenever it comes back from the
 * background after a minute or more. Only active in the iPhone/Android app
 * and only while the "Require Face ID / fingerprint" switch in Profile is on
 * (it is on by default). In a browser it does nothing.
 */
export function BiometricLockGate({ children }: { children: ReactNode }) {
  const t = useT()
  const { logout } = useAuth()
  // "checking": first look at the phone; "locked": asking; "open": passed or not needed.
  const [state, setState] = React.useState<"checking" | "locked" | "open">("checking")
  const prompting = React.useRef(false)
  const hiddenAt = React.useRef<number | null>(null)

  const prompt = React.useCallback(async () => {
    if (prompting.current) return
    prompting.current = true
    try {
      const ok = await unlockWithBiometrics(t("Unlock Olivio"))
      setState(ok ? "open" : "locked")
    } finally {
      prompting.current = false
    }
  }, [t])

  const lockIfNeeded = React.useCallback(async () => {
    if (!biometricLockEnabled() || !(await biometricLockSupported())) {
      setState("open")
      return
    }
    setState("locked")
    void prompt()
  }, [prompt])

  // Cold start.
  React.useEffect(() => {
    void lockIfNeeded()
  }, [lockIfNeeded])

  // Coming back from the background.
  React.useEffect(() => {
    function onVisibility() {
      if (document.visibilityState === "hidden") {
        hiddenAt.current = Date.now()
        return
      }
      const away = hiddenAt.current === null ? 0 : Date.now() - hiddenAt.current
      hiddenAt.current = null
      if (away >= LOCK_AFTER_MS && !prompting.current) void lockIfNeeded()
    }
    document.addEventListener("visibilitychange", onVisibility)
    return () => document.removeEventListener("visibilitychange", onVisibility)
  }, [lockIfNeeded])

  return (
    <>
      {children}
      {state !== "open" && (
        <div className="fixed inset-0 z-[100] flex flex-col items-center justify-center gap-6 bg-background px-8 text-center">
          <span className="flex size-16 items-center justify-center rounded-full bg-primary text-primary-foreground">
            <VerdeMark className="size-8" />
          </span>
          {state === "locked" && (
            <>
              <p className="font-display text-[20px] font-semibold">{t("Olivio is locked")}</p>
              <Button onClick={() => void prompt()}>{t("Unlock")}</Button>
              <button type="button" onClick={() => void logout()} className="text-[15px] font-semibold text-primary">
                {t("Sign out")}
              </button>
            </>
          )}
        </div>
      )}
    </>
  )
}
