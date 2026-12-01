# Calm Web Support

A Chrome/Edge Manifest V3 starter that combines personal website blocking, opt-in screenshot reports, visitor/staff chat, and a profanity confirmation before sending text.

## Implementation plan and current scope

1. **Extension shell and privacy controls (implemented):** the toolbar popup manages up to 100 blocked domains using dynamic `declarativeNetRequest` rules. Screenshot capture starts only when the user explicitly selects an area. The screenshot is cropped locally, previewed, and stored in session storage; drafts older than one hour are discarded when opened or when a later draft is created.
2. **Reports and chat (implemented):** report details, page URL/title, screenshot, and realtime messages use Firebase Authentication, Cloud Firestore, and Cloud Storage. The visitor is anonymous; no screenshot is uploaded until the user submits the report.
3. **Staff website (starter implemented):** deploy the included staff page to Firebase Hosting. Staff sign in with Firebase email/password; Firestore and Storage rules require the `staff: true` custom claim. Authorized staff can read reports and send realtime replies.
4. **Production hardening (next):** set staff custom claims from a trusted Admin SDK environment, configure Firebase Auth providers and app domains, deploy and test rules in the Firebase Emulator Suite, add message retention/deletion and abuse limits, and test the extension in Chrome and Edge. The local profanity list is only a lightweight warning, not a complete moderation service.

## Tech stack

- Chrome/Edge Manifest V3, TypeScript, Vite, `chrome.declarativeNetRequest`, and `chrome.storage.local`
- Firebase Authentication (anonymous visitors and authorized staff), Cloud Firestore (reports/chat), Cloud Storage (selected screenshots), and Firebase Hosting (staff inbox)

## Local setup

1. Create a Firebase project and register a Web app. Enable Anonymous and Email/Password sign-in.
2. Copy `.env.example` to `.env` and add the Firebase Web app configuration values. These client configuration values are not server credentials; enforce access with the included rules.
3. Install and build:

   ```sh
   npm install
   npm run build
   ```

4. Open `chrome://extensions`, enable Developer mode, and choose **Load unpacked**. Select the generated `dist` folder.
5. Deploy `firestore.rules`, `storage.rules`, and Hosting with the Firebase CLI after selecting your project. The hosting rewrite exposes the staff page at `/staff`.
6. Create staff users in Firebase Authentication and assign the `staff: true` custom claim using a trusted Firebase Admin SDK script or server. Never add Admin SDK credentials to this extension or website bundle.

## Data model

- `reports/{reportId}`: owner UID, issue details, originating page URL without query/fragment, optional Storage path, status, timestamps.
- `reports/{reportId}/messages/{messageId}`: message text, visitor/staff role, author UID, timestamp.
- `reports/{visitorUid}/{reportId}.jpg` in Cloud Storage: user-approved screenshot crop.

The included rules restrict report creation and chat to authenticated owners, and restrict inbox/report listing and screenshot access to staff accounts with the custom claim. The extension requests only the active-tab and Firebase network access it needs; it does not install page-wide typing interception.
