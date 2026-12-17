export function getFunctions() { return {} }
export function connectFunctionsEmulator() {}
export function httpsCallable() {
  return async () => ({
    data: { plan: "pro", planName: "Pro", maxTechnicians: 3, used: 2, status: "trial", trialEndsAt: new Date(Date.now() + 74 * 86400000).toISOString() },
  })
}
