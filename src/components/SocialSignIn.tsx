import * as React from "react"
import { siApple } from "simple-icons"
import { FcGoogle } from "react-icons/fc"
import { useT } from "@/lib/i18n"
import { useAuth } from "@/lib/auth-context"

function BrandIcon({ path, className }: { path: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className} fill="currentColor">
      <path d={path} />
    </svg>
  )
}

/** "Continue with Google / Apple" - used on the login screen. Returns true
 * through onDone() once someone is signed in (or needs to finish setup). */
export function SocialSignIn({ onDone }: { onDone: () => void }) {
  const t = useT()
  const { signInWithSocial } = useAuth()
  const [busy, setBusy] = React.useState<"google" | "apple" | null>(null)

  async function go(provider: "google" | "apple") {
    setBusy(provider)
    try {
      await signInWithSocial(provider)
      onDone()
    } catch {
      // error text is shown by the login screen from the auth context
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <button
        type="button"
        onClick={() => go("apple")}
        disabled={busy !== null}
        className="flex h-14 items-center justify-center gap-2.5 rounded-full bg-black text-[17px] font-semibold text-white disabled:opacity-60"
      >
        <BrandIcon path={siApple.path} className="size-5" />
        {t("Continue with Apple")}
      </button>
      <button
        type="button"
        onClick={() => go("google")}
        disabled={busy !== null}
        className="flex h-14 items-center justify-center gap-2.5 rounded-full border-[1.5px] border-[#E2E8E3] bg-white text-[17px] font-semibold text-[#16231D] disabled:opacity-60"
      >
        <FcGoogle className="size-5" aria-hidden />
        {t("Continue with Google")}
      </button>
      <p className="text-center text-[13px] text-[#64736B]">
        {t("New here? Google or Apple will create your account.")}
      </p>
    </div>
  )
}
