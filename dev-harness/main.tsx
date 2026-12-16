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
import { BillingPage } from "@/pages/BillingPage"
import { InvoiceDetailPage } from "@/pages/InvoiceDetailPage"

const q = new URLSearchParams(location.search)
const start = q.get("route") ?? "/jobs"
if (q.get("lang")) localStorage.setItem("verde-lang", q.get("lang")!)

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <I18nProvider>
      <MemoryRouter initialEntries={[start]}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route element={<AppShell />}>
            <Route path="/" element={<DashboardPage />} />
            <Route path="/customers" element={<CustomersPage />} />
            <Route path="/jobs/:id" element={<JobDetailPage />} />
            <Route path="/jobs" element={<JobsListPage />} />
            <Route path="/billing" element={<BillingPage />} />
            <Route path="/billing/invoices/:id" element={<InvoiceDetailPage />} />
            <Route path="*" element={<div className="p-6">Not in harness</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    </I18nProvider>
  </StrictMode>
)
