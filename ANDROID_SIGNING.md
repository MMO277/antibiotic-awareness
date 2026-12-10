# Android release signing

The APK workflow used to run `./gradlew assembleDebug` on a fresh runner, so
Gradle created a new debug keystore on every build and the signing certificate
fingerprint changed each time. That broke Google sign-in: the app asks Android's
AccountManager for an OAuth token, and Google only issues one for a package name
plus signing certificate that is registered on the Firebase project.

The workflow now signs every APK with one fixed release keystore, so the
fingerprint stays the same build after build.

## How the key is stored

`android-signing/release.keystore.enc` is the PKCS12 release keystore, encrypted
with AES-256-CBC and PBKDF2 (600,000 iterations). The passphrase is the only
secret involved: it is a repository secret and it doubles as the keystore and key
password, so there is a single value to keep.

- Keystore alias: `antibiotic-release`
- Certificate: RSA 2048, valid until 27 April 2054

## The one repository secret

Settings -> Secrets and variables -> Actions -> New repository secret:

| Secret | Value |
| --- | --- |
| `ANDROID_KEYSTORE_PASSPHRASE` | the passphrase the keystore is encrypted with |

The workflow stops with an error if it is missing, instead of publishing a
debug-signed APK.

The same passphrase is kept in the vault as the login entry
`Android release keystore antibiotic-awareness`, so it can be recovered if the
secret is ever lost.

## Certificate fingerprints to register in Firebase

Firebase console -> Project settings -> Your apps -> Antibiotic Awareness
Android -> Add fingerprint:

- SHA-1: `E1:E6:2E:8E:16:0A:E1:BE:32:DA:E8:C1:75:F2:23:F0:95:E6:0E:2B`
- SHA-256: `CC:F5:48:0F:EA:53:FD:BD:B9:94:52:E7:3F:6E:36:2C:10:EA:00:F1:D6:78:26:EA:F2:AC:48:9C:79:B6:60:89`

Both belong to the same certificate. Register the SHA-1; the SHA-256 is there so
the key can be identified later.

## Rotating the key

To replace the keystore:

1. Create a new keystore with the same alias and a new passphrase.
2. Encrypt it over `android-signing/release.keystore.enc`:
   `openssl enc -aes-256-cbc -pbkdf2 -iter 600000 -pass env:ANDROID_KEYSTORE_PASSPHRASE -in release.keystore -out android-signing/release.keystore.enc`
3. Update the `ANDROID_KEYSTORE_PASSPHRASE` secret and the vault entry.
4. Add the new SHA-1 fingerprint in Firebase. Keep the old fingerprint registered
   as long as APKs signed with the old key are still installed somewhere.

## Version and release

The workflow sets `versionCode 2` and `versionName "1.1.0"` on the generated
`android/app/build.gradle`, so the release-signed APK is distinguishable from the
debug-signed 1.0.0 build.

Each build publishes to the `v1.1.0` release as `Antibiotic-Awareness-1.1.0.apk`.
The `v1.0.0` release and its `Antibiotic-Awareness.apk` are never touched, so
both downloads keep working. Bump the version in the workflow and the tag in the
publish step together when the next build should be a new release.

## Installing over the current build

An APK signed with a different key cannot be installed over an app that is
already on the phone. The currently published APK is debug signed, so the first
release-signed build has to be installed after uninstalling the old app.

Firestore data is untouched. App-local storage is cleared by the uninstall,
which includes the Gemini API key saved in `localStorage` and the cached list of
device Google accounts.
