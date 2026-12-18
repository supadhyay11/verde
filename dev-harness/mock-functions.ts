export function getFunctions() { return {} }
export function connectFunctionsEmulator() {}
export function httpsCallable(_f: unknown, name?: string) {
  return async () => ({
    data:
      name === "listTechnicianInvites"
        ? { invites: [{ id: "9255550123", name: "Marco Ruiz", phone: "+19255550123" }] }
        : { plan: "pro", planName: "Pro", maxTechnicians: 3, used: 2, status: "trial", trialEndsAt: new Date(Date.now() + 74 * 86400000).toISOString() },
  })
}
