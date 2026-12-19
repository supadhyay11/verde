import { LanguageToggle, useT } from "@/lib/i18n"
import { VerdeMark } from "@/components/VerdeMark"
import * as React from "react"
import { Navigate, useNavigate } from "react-router-dom"
import { ArrowRight } from "lucide-react"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { AddressFields } from "@/components/AddressFields"
import { useAuth } from "@/lib/auth-context"
import { composeAddress, isAddressComplete, EMPTY_ADDRESS, type AddressParts } from "@/lib/address"

/** Shown once, right after someone's first Google/Apple sign-in: we have
 * their name and email, but still need their business (or an invite code). */
export function FinishSetupPage() {
  const t = useT()
  const navigate = useNavigate()
  const { needsSetup, socialProfile, completeSetup, logout, error, clearError, loading, user } = useAuth()
  const [kind, setKind] = React.useState<"provider" | "owner">("provider")
  const [name, setName] = React.useState("")
  const [phone, setPhone] = React.useState("")
  const [businessName, setBusinessName] = React.useState("")
  const [addr, setAddr] = React.useState<AddressParts>(EMPTY_ADDRESS)
  const [inviteCode, setInviteCode] = React.useState("")
  const [submitting, setSubmitting] = React.useState(false)

  React.useEffect(() => {
    if (socialProfile?.name) setName((n) => n || socialProfile.name)
  }, [socialProfile])

  if (user) return <Navigate to="/dashboard" replace />
  if (!loading && !needsSetup) return <Navigate to="/login" replace />

  const valid =
    name.trim() !== "" &&
    (kind === "provider" ? businessName.trim() !== "" && isAddressComplete(addr) : inviteCode.trim().length >= 4)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    clearError()
    setSubmitting(true)
    try {
      if (kind === "provider") {
        await completeSetup({
          role: "provider",
          name: name.trim(),
          businessName: businessName.trim(),
          businessAddress: composeAddress(addr),
          phone: phone.trim() || undefined,
        })
      } else {
        await completeSetup({
          role: "owner",
          name: name.trim(),
          inviteCode,
          phone: phone.trim() || undefined,
        })
      }
      navigate("/dashboard", { replace: true })
    } catch {
      // error text comes from the auth context
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="flex min-h-full flex-col items-center bg-[#F7F8F5] px-6 py-10 text-[#16231D]" style={{ minHeight: "100dvh" }}>
      <LanguageToggle className="absolute top-4 right-4" />
      <div className="flex w-full max-w-[440px] flex-col gap-5">
        <span className="flex size-14 items-center justify-center rounded-2xl bg-[#174C3C] text-white">
          <VerdeMark className="size-9" />
        </span>
        <div className="flex flex-col gap-1">
          <h1 className="font-display text-[28px] leading-tight font-extrabold">{t("Almost there")}</h1>
          <p className="text-[15px] text-[#64736B]">
            {t("Tell us a little about you so we can finish setting up your account.")}
          </p>
          {socialProfile?.email && (
            <p className="text-[13px] text-[#64736B]">
              {t("Signed in as")} {socialProfile.email}
            </p>
          )}
        </div>

        <div className="flex rounded-full bg-[#E7EFE8] p-1 text-sm font-semibold">
          {(["provider", "owner"] as const).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => {
                clearError()
                setKind(k)
              }}
              className={`h-10 flex-1 rounded-full ${kind === k ? "bg-white text-[#174C3C] shadow-sm" : "text-[#64736B]"}`}
            >
              {k === "provider" ? t("I run a garden business") : t("I have an invite code")}
            </button>
          ))}
        </div>

        <form onSubmit={submit} className="flex flex-col gap-4">
          <div className="space-y-1.5">
            <Label>{t("Your name")}</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} required />
          </div>
          {kind === "provider" ? (
            <>
              <div className="space-y-1.5">
                <Label>{t("Business Name")}</Label>
                <Input
                  placeholder={t("e.g. Green Thumb Gardens")}
                  value={businessName}
                  onChange={(e) => setBusinessName(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label>{t("Business Address")}</Label>
                <AddressFields value={addr} onChange={setAddr} />
              </div>
            </>
          ) : (
            <div className="space-y-1.5">
              <Label>{t("Invite code")}</Label>
              <Input
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                autoCapitalize="characters"
                required
              />
            </div>
          )}
          <div className="space-y-1.5">
            <Label>{t("Phone (optional)")}</Label>
            <Input type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
          </div>

          {error && <p className="text-sm text-destructive">{error}</p>}

          <button
            type="submit"
            disabled={!valid || submitting}
            className="mt-1 flex h-14 items-center justify-center gap-2 rounded-full bg-[#247A52] text-[17px] font-bold text-white disabled:opacity-60"
          >
            {submitting ? t("Please wait...") : t("Finish setup")}
            <ArrowRight className="size-5" />
          </button>
          <button
            type="button"
            onClick={() => logout().then(() => navigate("/login", { replace: true }))}
            className="text-sm font-semibold text-[#247A52] hover:underline"
          >
            {t("Use a different account")}
          </button>
        </form>
      </div>
    </div>
  )
}
