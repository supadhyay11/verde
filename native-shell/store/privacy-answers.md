# Answers for the stores' privacy forms (draft)

For Apple "App Privacy" in App Store Connect and Google Play "Data safety".
Based on what the code does today (no ads, no analytics, no tracking SDKs, no
device location). Recheck if store billing adds a purchase SDK.

## Tracking / ads
- Tracking across other companies' apps or sites: No.
- Ads: No. Data sold: No.

## Data collected (all linked to the user's account, used only to run the app)
| Data | Apple category | Google category | Why |
|---|---|---|---|
| Name | Contact Info > Name | Personal info > Name | Account, shown to crew and customers |
| Email address | Contact Info > Email | Personal info > Email | Sign-in, codes, invoices |
| Phone number | Contact Info > Phone | Personal info > Phone | Crew sign-in by phone, contact |
| Property addresses | Contact Info > Physical address | Personal info > Address | Jobs, routes |
| Photos | User Content > Photos | Photos and videos > Photos | Visit photo reports |
| Chat messages | User Content > Other user content | Messages > Other in-app messages | Chat between business and customer |
| Job notes, invoices | User Content > Other user content | App activity > Other user-generated content | Running jobs and billing |
| Zelle / Venmo handle the business enters | Contact Info > Other | Personal info > Other info | Shown on invoices so customers can pay |
| Push notification token | Identifiers > Device ID | Device or other IDs | Sending notifications |
| Subscription purchase status | Purchases > Purchase history | Financial info > Purchase history | Unlocking paid plans (once store billing is on) |

Purpose for every row: App functionality. Not used for advertising,
analytics or personalization.

## Sharing (Google asks this separately)
- Text of chat messages and notes is sent to Google Cloud Translation to
  translate it. Google counts a service provider acting for you as not
  "sharing", so answer No for sharing.
- Email goes out through Resend (service provider), same answer.

## Security and deletion
- Data is encrypted in transit: Yes (HTTPS only).
- Users can delete their account and data: Yes, in Profile > Delete account.
  Web link for Google's form: https://verde-gardener-app.web.app/privacy.html
  (its "your choices" part explains deleting the account in the app or by
  writing to admin@dayolabs.com).

## Apple review notes
- Demo login: still to set up (a demo business with a crew member and a
  customer, so reviewers can see each role).
- Camera use: taking visit photos. Notifications: new messages and job updates.
