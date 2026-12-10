# Removing the email-derived password bridge

Status: prepared on a local clone, not pushed, not deployed. Read this before publishing anything.

## 1. What was wrong

`authContext.tsx` computed a Firebase password from the user's email address
(`computeFirebaseAppBridgeSecret`) and linked it to their account on every Google sign-in, so the
Android app could sign into the same account without a Google credential. The salt and the
algorithm were compiled into the public bundle, so anyone who knew a user's email address could
compute that password and sign in as them. The Firebase project also holds health profiles,
treatment schedules, prescriptions and research study data.

## 2. What the change does

- Deletes `computeFirebaseAppBridgeSecret` and `getEmailBridgeDocId`. No password is derived,
  linked or stored anywhere in the client.
- Replaces `syncGoogleBridgeToFirestore` with `rememberDeviceAccount`, which stores the account
  on that device only and writes nothing to Firestore.
- Deletes the pre-auth Firestore read of `settings/gbridge_{email}` and the password sign-in and
  sign-up fallbacks built on it.
- Keeps the real Google credential path: the Android account picker returns an OAuth access
  token, and the app signs in with `signInWithCredential`.
- Adds a server-side exchange for when that credential is rejected: `mintCustomTokenFromGoogle`
  verifies the same Google token with Google and returns a Firebase custom token, which the app
  redeems with `signInWithCustomToken`.
- Retires the "open this link in Chrome to activate the account" handoff, and the overlay and
  card that supported it, because nothing needs to travel between the website and the app any
  more.

## 3. What happens to existing users

| Who | First sign-in after the change |
|---|---|
| Signed in with Google on the web | Nothing changes. Same uid, same Firestore data, same role |
| Android, device returns a Google token | Signs in as before, through the Google credential, falling back to the custom-token exchange if Firebase rejects the credential |
| Android, device returns no token | Sees a clear message to open the website and sign in with Google once. Nothing is lost: all data is keyed by uid, not by device |
| Real email/password account (registered in the app) | Unaffected by the code change. Only affected if you rotate passwords, see below |

No Firestore migration of user data is needed. The account, uid and every document stay exactly
where they are.

## 4. What code alone does not fix

The bridge passwords already exist on those accounts, and the derivation is public in the git
history and in every bundle deployed so far. Removing the client code stops new passwords being
created; it does not remove the old ones. So three cleanup steps are required, in this order.

**Step 1. Deploy the functions first.** `mintCustomTokenFromGoogle` must exist before clients
stop using the password path, otherwise Android users have no fallback.

```bash
firebase functions:secrets:set GOOGLE_OAUTH_CLIENT_IDS
# value: the web client id and the Android client id, comma separated
npm --prefix functions run build
firebase deploy --only functions
```

**Step 2. Publish the new frontend** (the normal Pages deploy on push to main).

**Step 3. Neutralise the existing bridge passwords.** Two options:

- *Fast, blunt:* disable the Email/Password provider in the Firebase console under
  Authentication, sign-in method. This closes the takeover immediately, and it also removes the
  app's own email/password sign-in.
- *Recommended:* rotate the password of every account that has a password provider, then let
  those users reset. Zero new infrastructure: after rotation the existing "forgot password"
  button in the app sends the standard Firebase reset email. A one-off script with the Admin SDK:

```js
// node rotate-bridge-passwords.js  (run with a service account, never commit the key)
const admin = require('firebase-admin');
const crypto = require('crypto');
admin.initializeApp({ credential: admin.credential.applicationDefault() });

(async () => {
  let pageToken;
  let rotated = 0;
  do {
    const page = await admin.auth().listUsers(1000, pageToken);
    for (const user of page.users) {
      const hasPassword = user.providerData.some((p) => p.providerId === 'password');
      if (!hasPassword) continue;
      await admin.auth().updateUser(user.uid, {
        password: crypto.randomBytes(24).toString('base64url'),
      });
      rotated += 1;
      console.log('rotated', user.uid);
    }
    pageToken = page.pageToken;
  } while (pageToken);
  console.log('done, rotated', rotated);
})();
```

If rotating every password account is too broad, restrict it to the accounts that have a
`settings/gbridge_<sanitized email>` document: those are exactly the ones the bridge linked.

**Step 4. Publish the closed rules** (`firestore.rules` in this change), then delete the leftover
documents:

```bash
# delete settings/gbridge_* and settings/google_app_accounts_list
firebase firestore:delete settings/gbridge_<sanitized-email> --recursive
```

They hold an email address, a display name and a flag, no tokens, but they should not exist.

## 5. What breaks the moment the rules are published

- Any client still running the old bundle or an old APK loses the Android "activate account"
  handoff, because it reads `settings/gbridge_{email}` before it is signed in. Those users see
  the sign-in screen and can still sign in with Google on the web.
- `settings/ai_config` stops being readable by the client, which is the point. The Gemini key
  must not be there; see `docs/phase3-ai-proxy.md`.
- Nothing else in the app reads `settings/*` except the admin dashboard, which is an admin and
  keeps working.

Anyone still on an old bundle can keep using the deterministic password until Step 3 is done, so
Step 3 is not optional.
