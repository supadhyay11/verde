# Verde subscriptions: store setup (Shail's steps)

Verde sells its plans through Apple and Google, not Stripe (Shail, Dec 13 and
Dec 15, 2026). The app and server side are built. These steps happen in the
stores' own websites, signed in as DayoLabs, and only Shail can do them.

The two plans, the same in both stores:

| Plan    | Product ID              | Price          | Crew        |
|---------|-------------------------|----------------|-------------|
| Pro     | `verde_pro_monthly`     | $39.99 / month | up to 3     |
| Premium | `verde_premium_monthly` | $69.99 / month | up to 10    |

More than 10 crew: "contact us" in the app (no store product).
No free-trial offer in the stores: Verde's own free trial runs before any
purchase, with no card.

## Apple (App Store Connect, appstoreconnect.apple.com)

1. Agreements, Tax, and Banking: the Paid Apps agreement must be active, with
   bank and tax details. Nothing can be sold until it is.
2. Optional but worth it: enroll in the App Store Small Business Program
   (Apple's fee drops from 30% to 15%).
3. Apps > Verde (bundle ID `com.dayolabs.verde`) > Monetization >
   Subscriptions: make one subscription group named "Verde plans", then two
   subscriptions in it, with the product IDs above, duration 1 month, prices
   $39.99 and $69.99, and an English and Spanish display name and description.
   Put Premium above Pro in the group's order (that tells Apple Premium is the
   upgrade).
4. App Information > App Store Server Notifications: Production and Sandbox
   URL both set to
   `https://us-central1-verde-gardener-app.cloudfunctions.net/appleStoreNotifications`,
   Version 2. (This address works once the billing backend is deployed.)
5. Each subscription needs a review screenshot of the plan screen; they are
   submitted together with the first app version.

## Google (Play Console, play.google.com/console)

1. Payments profile linked to the developer account (Setup > Payments
   profile). Optional: the 15% service fee tier is automatic for the first
   $1M a year.
2. Google Cloud console (console.cloud.google.com), project
   verde-gardener-app, signed in as the project's owner:
   - APIs & Services > Library: turn on "Google Play Android Developer API"
     and "Cloud Pub/Sub API".
   - IAM & Admin > IAM: give
     `firebase-adminsdk-fbsvc@verde-gardener-app.iam.gserviceaccount.com`
     (the account GitHub deploys with) the role "Pub/Sub Admin".
   Then Claude runs the "Google Play billing setup" workflow (it makes the
   notification topic and lets Google Play publish to it) and turns on the
   googlePlayNotifications function. Until then, Android purchases are still
   checked with Google when they are made, but renewals and cancellations
   made in Google Play are not seen by Verde.
3. Users and permissions > Invite new users: invite
   `575984972955-compute@developer.gserviceaccount.com` with "View financial
   data" and "Manage orders and subscriptions" for the Verde app. This lets
   Verde's server check each purchase with Google.
4. Monetize with Play > Monetization setup > Real-time developer
   notifications: topic name `projects/verde-gardener-app/topics/verde-play-billing`,
   notification content "Subscriptions, voided purchases, and all one-time
   products". Press "Send test notification".
5. Monetize with Play > Products > Subscriptions (this appears only after an
   app bundle has been uploaded once): make `verde_pro_monthly` and
   `verde_premium_monthly`, each with one base plan whose ID is `monthly`,
   auto-renewing, billing period 1 month, price $39.99 / $69.99, and activate
   both.
6. Setup > License testing: add your Gmail so your own test purchases are free.

## Testing before release

- iPhone: TestFlight builds buy with sandbox accounts (App Store Connect >
  Users and Access > Sandbox). Renewals run fast (a month is a few minutes).
- Android: an internal testing track plus the license testers above.
- The server marks these as test purchases (`storeEnvironment`), so they are
  easy to tell apart from real ones.

## What the app does

- Phone app, Subscription screen: the plans with the store's own price, a
  Subscribe button, Restore purchases, Manage subscription (opens the
  store's own page), and the renewal terms with links to the Terms of Use and
  Privacy Policy, as Apple and Google require.
- Web browser: shows the plan and says to subscribe in the phone app.
- The server checks every purchase with Apple or Google before the plan
  changes, and follows renewals, payment problems and cancellations from the
  stores' notifications.
- Deleting a business account cancels a Google Play subscription
  automatically. An App Store subscription can only be cancelled by the
  person in iPhone Settings; the delete screen says so.
