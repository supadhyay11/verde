import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { MemoryRouter, Route, Routes } from "react-router-dom"
import "../src/index.css"
import { I18nProvider } from "@/lib/i18n"
import { AppShell } from "@/components/layout/AppShell"
import { JobsListPage } from "@/pages/JobsListPage"
import { DashboardPage } from "@/pages/DashboardPage"
import { CustomersPage } from "@/pages/CustomersPage"
import { LoginPage } from "@/pages/LoginPage"
import { JobDetailPage } from "@/pages/JobDetailPage"
import { AssignJobPage } from "@/pages/AssignJobPage"
import { ChatListPage } from "@/pages/ChatListPage"
import { ChatThreadPage } from "@/pages/ChatThreadPage"
import { CustomerProfilePage } from "@/pages/CustomerProfilePage"
import { ProfilePage } from "@/pages/ProfilePage"
import { TeamPage } from "@/pages/TeamPage"
import { MyInvoicesPage } from "@/pages/MyInvoicesPage"
import { InvoicePage } from "@/pages/InvoicePage"
import { JobReportPage } from "@/pages/JobReportPage"
import { SignUpPage } from "@/pages/SignUpPage"
import { CustomerBillingPage } from "@/pages/CustomerBillingPage"
import { PlanPage } from "@/pages/PlanPage"
import { BillingPage } from "@/pages/BillingPage"
import { InvoiceDetailPage } from "@/pages/InvoiceDetailPage"
import { LegalPage } from "@/pages/LegalPage"
import { ReferralsPage } from "@/pages/ReferralsPage"
import { SupportPage } from "@/pages/SupportPage"

const q = new URLSearchParams(location.search)
const start = q.get("route") ?? "/jobs"
if (q.get("lang")) localStorage.setItem("verde-lang", q.get("lang")!)

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <I18nProvider>
      <MemoryRouter initialEntries={[start]}>
        <Routes>
          <Route path="/signup" element={<SignUpPage />} />
          <Route path="/report/:jobId" element={<JobReportPage />} />
          <Route path="/invoice/:invoiceId" element={<InvoicePage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/privacy" element={<LegalPage kind="privacy" />} />
          <Route path="/terms" element={<LegalPage kind="terms" />} />
          <Route path="/support-info" element={<LegalPage kind="support" />} />
          <Route element={<AppShell />}>
            <Route path="/" element={<DashboardPage />} />
            <Route path="/chat" element={<ChatListPage />} />
            <Route path="/chat/:propertyId" element={<ChatThreadPage />} />
            <Route path="/customers/:id" element={<CustomerProfilePage />} />
            <Route path="/profile" element={<ProfilePage />} />
            <Route path="/team" element={<TeamPage />} />
            <Route path="/my-billing" element={<MyInvoicesPage />} />
            <Route path="/customers" element={<CustomersPage />} />
            <Route path="/jobs/new" element={<AssignJobPage />} />
            <Route path="/jobs/:id" element={<JobDetailPage />} />
            <Route path="/jobs" element={<JobsListPage />} />
            <Route path="/plan" element={<PlanPage />} />
            <Route path="/referrals" element={<ReferralsPage />} />
            <Route path="/support" element={<SupportPage />} />
            <Route path="/billing" element={<BillingPage />} />
            <Route path="/billing/customers/:id" element={<CustomerBillingPage />} />
            <Route path="/billing/invoices/:id" element={<InvoiceDetailPage />} />
            <Route path="*" element={<div className="p-6">Not in harness</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    </I18nProvider>
  </StrictMode>
)
