import * as React from "react"
import { LanguageToggle, useT } from "@/lib/i18n"
import { Icon } from "@/components/olivio/Icon"
import { VerdeMark } from "@/components/VerdeMark"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { isBizAdmin, useAuth } from "@/lib/auth-context"
import { useJobsStore } from "@/lib/jobs-store"
import {
  disablePushNotifications,
  enablePushNotifications,
  getPushSupport,
  type PushPermissionState,
} from "@/lib/push-notifications"
import {
  biometricLockEnabled,
  biometricLockSupported,
  setBiometricLockEnabled,
} from "@/lib/biometric-lock"
import { Link, useNavigate } from "react-router-dom"

const CARD = "rounded-2xl border border-border bg-card shadow-[0_1px_10px_rgba(23,76,60,0.06)]"

function SectionLabel({ children }: { children: React.ReactNode }) {
  return <h3 className="font-display px-1 pt-2 text-[15px] font-semibold text-muted-foreground">{children}</h3>
}

/** A rounded card holding rows separated by hairlines. */
function Group({ children }: { children: React.ReactNode }) {
  return <div className={`${CARD} divide-y divide-border overflow-hidden`}>{children}</div>
}

function Row({
  icon,
  title,
  subtitle,
  to,
  onClick,
  right,
  danger,
}: {
  icon: string
  title: string
  subtitle?: string
  to?: string
  onClick?: () => void
  right?: React.ReactNode
  danger?: boolean
}) {
  const inner = (
    <>
      <Icon name={icon} className={`text-[24px] ${danger ? "text-destructive" : "text-primary"}`} />
      <span className="min-w-0 flex-1 text-left">
        <span className={`block text-[15px] font-semibold ${danger ? "text-destructive" : ""}`}>{title}</span>
        {subtitle && <span className="block truncate text-sm text-muted-foreground">{subtitle}</span>}
      </span>
      {right ?? (
        (to || onClick) && <Icon name="chevron_right" className={`text-[22px] ${danger ? "text-destructive" : "text-muted-foreground"}`} />
      )}
    </>
  )
  const cls = "flex min-h-14 w-full items-center gap-3 px-4 py-2.5"
  if (to) return <Link to={to} className={cls}>{inner}</Link>
  if (onClick) return <button type="button" onClick={onClick} className={cls}>{inner}</button>
  return <div className={cls}>{inner}</div>
}

function Tile({ to, icon, title, subtitle, badge }: { to: string; icon: string; title: string; subtitle?: string; badge?: string }) {
  return (
    <Link to={to} className={`${CARD} flex min-h-[112px] flex-1 flex-col items-center justify-center gap-1 p-2 text-center`}>
      <Icon name={icon} className="text-[30px] text-primary" />
      <span className="text-[14px] leading-tight font-semibold">{title}</span>
      {badge ? (
        <span className="mt-0.5 rounded-full bg-secondary px-2.5 py-0.5 text-xs font-semibold text-primary">{badge}</span>
      ) : (
        <span className="text-xs leading-tight text-muted-foreground">{subtitle}</span>
      )}
    </Link>
  )
}

export function ProfilePage() {
  const t = useT()
  const { user, logout, resetPassword, updateUserProfile, deleteMyAccount } = useAuth()
  const { business, updateBusiness, uploadBusinessLogo } = useJobsStore()
  const navigate = useNavigate()
  const [resetState, setResetState] = React.useState<
    "idle" | "sending" | "sent" | "error"
  >("idle")

  const [pushState, setPushState] = React.useState<PushPermissionState | "checking">("checking")
  const [pushBusy, setPushBusy] = React.useState(false)

  React.useEffect(() => {
    getPushSupport().then(setPushState)
  }, [])

  // Face ID / fingerprint lock (store apps only; on by default).
  const [lockSupported, setLockSupported] = React.useState(false)
  const [lockOn, setLockOn] = React.useState(biometricLockEnabled)
  React.useEffect(() => {
    biometricLockSupported().then(setLockSupported)
  }, [])

  async function handleTogglePush() {
    if (!user) return
    setPushBusy(true)
    try {
      if (pushState === "granted") {
        await disablePushNotifications(user.id)
        setPushState("default")
      } else {
        const result = await enablePushNotifications(user.id)
        setPushState(result)
      }
    } finally {
      setPushBusy(false)
    }
  }

  const [editingAccount, setEditingAccount] = React.useState(false)
  const [accountName, setAccountName] = React.useState("")
  const [accountPhone, setAccountPhone] = React.useState("")
  const [savingAccount, setSavingAccount] = React.useState(false)

  function startEditingAccount() {
    setAccountName(user?.name ?? "")
    setAccountPhone(user?.phone ?? "")
    setEditingAccount(true)
  }

  async function handleSaveAccount() {
    if (!accountName.trim()) return
    setSavingAccount(true)
    try {
      await updateUserProfile({ name: accountName.trim(), phone: accountPhone.trim() })
      setEditingAccount(false)
    } finally {
      setSavingAccount(false)
    }
  }

  const [editingBusiness, setEditingBusiness] = React.useState(false)
  const [businessName, setBusinessName] = React.useState("")
  const [businessAddress, setBusinessAddress] = React.useState("")
  const [businessPhone, setBusinessPhone] = React.useState("")
  const [businessWebsite, setBusinessWebsite] = React.useState("")
  const [businessHours, setBusinessHours] = React.useState("")
  const [savingBusiness, setSavingBusiness] = React.useState(false)

  const logoInputRef = React.useRef<HTMLInputElement>(null)
  const [logoUploading, setLogoUploading] = React.useState(false)
  const [logoError, setLogoError] = React.useState<string | null>(null)

  async function handleLogoChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ""
    if (!file) return
    setLogoError(null)
    setLogoUploading(true)
    try {
      await uploadBusinessLogo(file)
    } catch (err) {
      setLogoError(err instanceof Error ? err.message : t("Couldn't upload logo."))
    } finally {
      setLogoUploading(false)
    }
  }

  function startEditingBusiness() {
    setBusinessName(business?.name ?? "")
    setBusinessAddress(business?.address ?? "")
    setBusinessPhone(business?.phone ?? "")
    setBusinessWebsite(business?.website ?? "")
    setBusinessHours(business?.hours ?? "")
    setEditingBusiness(true)
  }

  async function handleSaveBusiness() {
    if (!businessName.trim() || !businessAddress.trim()) return
    setSavingBusiness(true)
    try {
      await updateBusiness({
        name: businessName.trim(),
        address: businessAddress.trim(),
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        phone: (businessPhone.trim() || null) as any,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        website: (businessWebsite.trim() || null) as any,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        hours: (businessHours.trim() || null) as any,
      })
      setEditingBusiness(false)
    } finally {
      setSavingBusiness(false)
    }
  }

  const [editingPayment, setEditingPayment] = React.useState(false)
  const [venmoUsername, setVenmoUsername] = React.useState("")
  const [zelleContact, setZelleContact] = React.useState("")
  const [savingPayment, setSavingPayment] = React.useState(false)

  function startEditingPayment() {
    setVenmoUsername(business?.venmoUsername ?? "")
    setZelleContact(business?.zelleContact ?? "")
    setEditingPayment(true)
  }

  async function handleSavePayment() {
    setSavingPayment(true)
    try {
      await updateBusiness({
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        venmoUsername: (venmoUsername.trim() || null) as any,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        zelleContact: (zelleContact.trim() || null) as any,
      })
      setEditingPayment(false)
    } finally {
      setSavingPayment(false)
    }
  }


  const [confirmingDeleteAccount, setConfirmingDeleteAccount] = React.useState(false)
  const [deleteConfirmText, setDeleteConfirmText] = React.useState("")
  const [deletingAccount, setDeletingAccount] = React.useState(false)
  const [deleteError, setDeleteError] = React.useState<string | null>(null)

  if (!user) return null

  async function handleLogout() {
    await logout()
    navigate("/login", { replace: true })
  }

  async function handleDeleteAccount() {
    setDeletingAccount(true)
    setDeleteError(null)
    try {
      await deleteMyAccount()
      navigate("/login", { replace: true })
    } catch {
      setDeleteError(t("Couldn't delete your account. Try again in a moment, or contact support."))
      setDeletingAccount(false)
    }
  }

  async function handleChangePassword() {
    setResetState("sending")
    try {
      await resetPassword(user!.email)
      setResetState("sent")
    } catch {
      setResetState("error")
    }
  }

  const admin = isBizAdmin(user)
  const initials = user.name
    .split(" ")
    .filter(Boolean)
    .map((n) => n[0])
    .slice(0, 2)
    .join("")
    .toUpperCase()

  return (
    <div className="relative flex min-h-full flex-col bg-background pb-8">
      <div className="relative z-10 flex items-center gap-4 px-4 pt-8 pb-5">
        <span className="font-display flex size-[72px] shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#2E8B4A] to-[#174C3C] text-[24px] font-semibold text-white shadow-md ring-4 ring-white">
          {initials}
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="font-display truncate text-[24px] leading-8 font-semibold">{user.name}</h2>
          <span className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-secondary px-2.5 py-1 text-[13px] font-semibold whitespace-nowrap text-primary">
            <Icon name="verified_user" className="text-[16px]" />
            {user.role === "provider"
              ? admin
                ? t("Service Provider \u00b7 Admin")
                : t("Crew member")
              : t("Property Owner")}
          </span>
        </div>
        {!editingAccount && (
          <button
            type="button"
            aria-label={t("Edit")}
            onClick={startEditingAccount}
            className="flex size-11 shrink-0 items-center justify-center rounded-full border border-border bg-card shadow-sm"
          >
            <Icon name="edit" className="text-[20px]" />
          </button>
        )}
      </div>

      <div className="relative z-10 flex flex-col gap-3 px-4">
        {business && (
          <div className={`${CARD} flex flex-col gap-3 p-4`}>
            <div className="flex items-center gap-3">
              <button
                type="button"
                disabled={!admin || logoUploading}
                onClick={() => logoInputRef.current?.click()}
                aria-label={business.logoUrl ? t("Change logo") : t("Add a logo")}
                className="flex size-[76px] shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-secondary"
              >
                {business.logoUrl ? (
                  <img src={business.logoUrl} alt={t("Business logo")} className="size-full object-contain" />
                ) : (
                  <VerdeMark className="size-10 text-primary" />
                )}
              </button>
              <input ref={logoInputRef} type="file" accept="image/*" className="hidden" onChange={handleLogoChange} />
              <button
                type="button"
                disabled={!admin || editingBusiness}
                onClick={startEditingBusiness}
                className="flex min-w-0 flex-1 items-center gap-2 border-l border-border pl-3 text-left"
              >
                <span className="min-w-0 flex-1">
                  <span className="font-display block truncate text-[19px] font-semibold">{business.name}</span>
                  <span className="mt-0.5 flex items-center gap-1.5 text-sm text-muted-foreground">
                    <Icon name="location_on" className="shrink-0 text-[18px]" />
                    <span className="truncate">{business.address}</span>
                  </span>
                  {business.phone && (
                    <span className="mt-0.5 flex items-center gap-1.5 text-sm text-muted-foreground">
                      <Icon name="call" className="shrink-0 text-[18px]" /> {business.phone}
                    </span>
                  )}
                </span>
                {admin && !editingBusiness && <Icon name="chevron_right" className="text-[22px] text-muted-foreground" />}
              </button>
            </div>
            {logoError && <p className="text-xs text-destructive">{logoError}</p>}
            {logoUploading && <p className="text-xs text-muted-foreground">{t("Uploading...")}</p>}

            {editingBusiness && (
              <div className="flex flex-col gap-3 border-t border-border pt-3">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="businessName">{t("Business name")}</Label>
                  <Input id="businessName" value={businessName} onChange={(e) => setBusinessName(e.target.value)} />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="businessAddress">{t("Address")}</Label>
                  <Input id="businessAddress" value={businessAddress} onChange={(e) => setBusinessAddress(e.target.value)} />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="businessPhone">{t("Phone")}</Label>
                  <Input id="businessPhone" type="tel" placeholder="+1 555 123 4567" value={businessPhone} onChange={(e) => setBusinessPhone(e.target.value)} />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="businessWebsite">{t("Website (optional)")}</Label>
                  <Input id="businessWebsite" placeholder={t("verde-gardener-app.web.app")} value={businessWebsite} onChange={(e) => setBusinessWebsite(e.target.value)} />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="businessHours">{t("Hours (optional)")}</Label>
                  <Input id="businessHours" placeholder={t("Mon-Fri, 8am-5pm")} value={businessHours} onChange={(e) => setBusinessHours(e.target.value)} />
                </div>
                <div className="flex gap-2">
                  <Button variant="outline" className="flex-1" onClick={() => setEditingBusiness(false)} disabled={savingBusiness}>
                    {t("Cancel")}
                  </Button>
                  <Button className="flex-1" onClick={handleSaveBusiness} disabled={savingBusiness || !businessName.trim() || !businessAddress.trim()}>
                    {savingBusiness ? t("Saving...") : t("Save")}
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}

        {admin && (
          <div className="flex gap-3">
            <Tile to="/team" icon="groups" title={t("Team")} subtitle={t("Manage your crew")} />
            <Tile to="/plan" icon="workspace_premium" title={t("Plan & Subscription")} subtitle={t("View plan, billing & usage")} />
            <Tile to="/referrals" icon="redeem" title={t("Refer & Earn")} badge={t("3 months free")} />
          </div>
        )}

        <div className={`${CARD} flex items-center gap-3 p-4`}>
          <Icon name="language" className="text-[26px] text-primary" />
          <div className="min-w-0 flex-1">
            <p className="font-display text-[15px] font-semibold whitespace-nowrap">{t("Language / Idioma")}</p>
            <p className="text-xs text-muted-foreground">{t("Choose your app language")}</p>
          </div>
          <LanguageToggle />
        </div>

        <SectionLabel>{t("Account & Security")}</SectionLabel>
        {editingAccount ? (
          <div className={`${CARD} flex flex-col gap-3 p-4`}>
            <p className="font-display font-semibold">{t("Account")}</p>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="accountName">{t("Name")}</Label>
              <Input id="accountName" value={accountName} onChange={(e) => setAccountName(e.target.value)} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="accountPhone">{t("Phone")}</Label>
              <Input id="accountPhone" type="tel" placeholder="+1 555 123 4567" value={accountPhone} onChange={(e) => setAccountPhone(e.target.value)} />
            </div>
            <p className="text-xs text-muted-foreground">
              {t("Email can't be changed here - contact support if it needs to update.")}
            </p>
            <div className="flex gap-2">
              <Button variant="outline" className="flex-1" onClick={() => setEditingAccount(false)} disabled={savingAccount}>
                {t("Cancel")}
              </Button>
              <Button className="flex-1" onClick={handleSaveAccount} disabled={savingAccount || !accountName.trim()}>
                {savingAccount ? t("Saving...") : t("Save")}
              </Button>
            </div>
          </div>
        ) : (
          <Group>
            {user.email && <Row icon="mail" title={t("Account")} subtitle={user.email} onClick={startEditingAccount} />}
            {user.phone && <Row icon="call" title={t("Phone")} subtitle={user.phone} onClick={startEditingAccount} />}
            {admin && (
              <Row
                icon="lock"
                title={t("Change Password")}
                subtitle={
                  resetState === "sent"
                    ? `${t("Check your email (")}${user.email}${t(") for a link to set a new password.")}`
                    : resetState === "error"
                      ? t("Couldn't send the reset email. Try again in a moment.")
                      : undefined
                }
                onClick={resetState === "sending" ? undefined : handleChangePassword}
              />
            )}
            {lockSupported && (
              <Row
                icon="lock"
                title={t("Require Face ID / fingerprint")}
                subtitle={t("Ask for Face ID, fingerprint or your phone passcode when you reopen Olivio.")}
                right={
                  <button
                    type="button"
                    role="switch"
                    aria-checked={lockOn}
                    aria-label={t("Require Face ID / fingerprint")}
                    onClick={() => {
                      setBiometricLockEnabled(!lockOn)
                      setLockOn(!lockOn)
                    }}
                    className={`relative h-8 w-14 shrink-0 rounded-full transition-colors ${lockOn ? "bg-primary" : "bg-border"}`}
                  >
                    <span className={`absolute top-1 size-6 rounded-full bg-white shadow transition-all ${lockOn ? "left-7" : "left-1"}`} />
                  </button>
                }
              />
            )}
            {pushState !== "unsupported" && (
              <Row
                icon="notifications"
                title={t("Push Notifications")}
                subtitle={
                  pushState === "denied"
                    ? t("Notifications are blocked for Olivio in your browser/phone settings - turn them back on there to enable this.")
                    : user.role === "provider"
                      ? t("Get alerts for new messages, jobs and more")
                      : t("Get notified when your provider messages you, schedules a new visit, or finishes a job.")
                }
                right={
                  pushState === "denied" ? undefined : (
                    <button
                      type="button"
                      role="switch"
                      aria-checked={pushState === "granted"}
                      aria-label={t("Push Notifications")}
                      disabled={pushBusy || pushState === "checking"}
                      onClick={handleTogglePush}
                      className={`relative h-8 w-14 shrink-0 rounded-full transition-colors disabled:opacity-60 ${pushState === "granted" ? "bg-primary" : "bg-border"}`}
                    >
                      <span className={`absolute top-1 size-6 rounded-full bg-white shadow transition-all ${pushState === "granted" ? "left-7" : "left-1"}`} />
                    </button>
                  )
                }
              />
            )}
          </Group>
        )}

        {business && admin && (
          <>
            <SectionLabel>{t("Payments")}</SectionLabel>
            <div className={`${CARD} flex flex-col gap-3 p-4`}>
              <div className="flex items-center justify-between">
                <p className="font-display flex items-center gap-2 text-[16px] font-semibold">
                  <Icon name="credit_card" className="text-[24px] text-primary" /> {t("Payment Settings")}
                </p>
                {!editingPayment && (
                  <button type="button" onClick={startEditingPayment} className="text-[15px] font-semibold text-primary">
                    {t("Edit")}
                  </button>
                )}
              </div>
              <p className="text-sm text-muted-foreground">
                {t("Shown on invoices you send, so customers can pay you directly. Customers pay manually \u2014 mark invoices as paid once received.")}
              </p>
              {editingPayment ? (
                <div className="flex flex-col gap-3">
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="venmoUsername">{t("Venmo username")}</Label>
                    <Input id="venmoUsername" placeholder={t("your-venmo-handle")} value={venmoUsername} onChange={(e) => setVenmoUsername(e.target.value)} />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="zelleContact">{t("Zelle email or phone")}</Label>
                    <Input id="zelleContact" placeholder={t("you@example.com")} value={zelleContact} onChange={(e) => setZelleContact(e.target.value)} />
                  </div>
                  <div className="flex gap-2">
                    <Button variant="outline" className="flex-1" onClick={() => setEditingPayment(false)} disabled={savingPayment}>
                      {t("Cancel")}
                    </Button>
                    <Button className="flex-1" onClick={handleSavePayment} disabled={savingPayment}>
                      {savingPayment ? t("Saving...") : t("Save")}
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col gap-2.5">
                  <div className="flex items-center gap-3">
                    <img src="/brand/venmo-icon.png" alt="" width={28} height={28} className="size-7 rounded-lg" />
                    <span className="text-[16px] font-semibold">Venmo</span>
                    <span className="ml-auto text-[15px]">{business.venmoUsername || t("Not set")}</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <img src="/brand/zelle-icon.png" alt="" width={28} height={28} className="size-7 rounded-lg" />
                    <span className="text-[16px] font-semibold">Zelle</span>
                    <span className="ml-auto text-[15px]">{business.zelleContact || t("Not set")}</span>
                  </div>
                </div>
              )}
            </div>
          </>
        )}

        <SectionLabel>{t("Support")}</SectionLabel>
        <Group>
          <Row icon="support" title={t("Help & Support")} to="/support" />
          <Row icon="logout" title={t("Sign Out")} onClick={handleLogout} />
        </Group>

        {!confirmingDeleteAccount ? (
          <div className="overflow-hidden rounded-2xl border border-destructive/30 bg-destructive/5">
            <Row icon="delete" title={t("Delete Account")} danger onClick={() => setConfirmingDeleteAccount(true)} />
          </div>
        ) : (
          <div className="flex flex-col gap-3 rounded-2xl border border-destructive/30 bg-destructive/5 p-4">
            <p className="text-sm font-semibold text-destructive">{t("Delete Account")}</p>
            <p className="text-xs text-muted-foreground">
              {user.role === "provider"
                ? admin
                  ? t("Permanently deletes your login. If you're the only admin on this business, this also deletes the whole business - every customer, job, and message tied to it. This can't be undone.")
                  : t("Permanently deletes your login. Your business's customers, jobs, and other team accounts are not affected.")
                : t("Permanently deletes your login and disconnects you from your provider. Your service history stays with your provider's records.")}
            </p>
            <p className="text-xs text-destructive">
              {user.role === "provider" && admin
                ? t("If you're the only admin, this deletes your account and every customer, job, and message in your business. Type DELETE to confirm.")
                : t("This permanently deletes your account. Type DELETE to confirm.")}
            </p>
            <Input value={deleteConfirmText} onChange={(e) => setDeleteConfirmText(e.target.value)} placeholder={t("DELETE")} disabled={deletingAccount} />
            {deleteError && <p className="text-xs text-destructive">{deleteError}</p>}
            <div className="flex gap-2">
              <Button
                variant="outline"
                className="flex-1"
                disabled={deletingAccount}
                onClick={() => {
                  setConfirmingDeleteAccount(false)
                  setDeleteConfirmText("")
                  setDeleteError(null)
                }}
              >
                {t("Cancel")}
              </Button>
              <Button
                variant="destructive"
                className="flex-1"
                disabled={deletingAccount || deleteConfirmText.trim() !== "DELETE"}
                onClick={handleDeleteAccount}
              >
                {deletingAccount ? t("Deleting...") : t("Permanently Delete")}
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
