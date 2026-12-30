# StudForge test account recovery and moderation

These controls run on the dedicated US checkout preview and simulated test server. Apply `db/studforge/d1/0012_test_members.sql` after 0011 on the test database only. It copies the original public passkey records into the test registry and keeps the existing account identifiers, collections, orders and support records. No staff access is granted. Production still uses the original sign-in flow.

## Prepare before losing a device

1. On the stable preview address, open **My collection → Account → Passkeys & recovery**. Check the list of keys, recent security changes and active session count.
2. Choose **Add backup passkey**. Verify an existing passkey, then save the second one on a different device, password manager or security key. Up to five active keys are allowed. Try signing in with the backup before retiring the first key.
3. For an ordinary test account, choose **Create recovery code**. Verify your passkey again. Save the one-use code offline before closing the panel. Anyone who obtains the code can replace the account's passkeys. Never send it to support or paste it into chat. Replacing or disabling it invalidates the old code.
4. After losing a device, sign in with another key, then remove the lost one using a different key. Removal signs out every session and revokes the saved code. Sign in again and save a fresh code. If only a browser session was left open, use **Sign out other sessions**.
5. After losing every key, open **Sign in → Lost your passkey?**. Enter the saved code and create a new passkey. Save the replacement recovery code. Sign in with the new passkey. A successful replacement invalidates every old key, session and outstanding recovery attempt. If all keys and the code are lost, a separate inventory export can be imported into a new account. It cannot restore identity or the original order history.

Reviewer and finance accounts can use backup passkeys only. Enrolling a staff role revokes an existing recovery code. Issue spare keys before granting staff access. No password, email, staff reset or in-app role elevation is available.

The app uses the existing WebAuthn verifier for registration and authentication. Changes require a fresh verified assertion secured to the action, account, session and origin. A replacement uses a 256-bit random offline secret and a new registration. Only a digest of the secret is saved. Security changes appear inside the account. Before any paid pilot, add a separate verified notification channel for key changes and review recovery assurance, including whether an additional factor or delay is necessary. See [WebAuthn user handles](https://www.w3.org/TR/webauthn-3/#user-handle), [NIST account recovery](https://pages.nist.gov/800-63-4/sp800-63b.html#account-recovery) and [OWASP guidance for changing factors](https://cheatsheetseries.owasp.org/cheatsheets/Multifactor_Authentication_Cheat_Sheet.html).

## Report and review

- Open a member's listing, bounty or received offer and choose **Report**. Select a reason, then submit. Check status in **Marketplace → Safety**. Use **Test orders** for a delivery issue or refund, and **Support** for casework.
- A report does not penalize anyone automatically. A separately enrolled test reviewer who is neither party can claim it. Review the original post or the private offer price and shipping method. No private bin, inventory picks, tracking number, passkey, account identifier or reporter identity appears in the review screen. Staff cannot recover the contents of a deleted post. If evidence is insufficient, take no action.
- Reviewers can dismiss, hide, or hide and pause new marketplace activity for seven days. A hidden post remains hidden after the pause ends. A member may appeal once. A different reviewer can overturn that decision without clearing unrelated restrictions. Handling a complaint never rewrites a verified rating.
- Existing paid orders, receipts, support and refunds remain available. New reservations, offers and unpaid checkout attempts are blocked. A Stripe session issued before the decision can still settle. Review outstanding orders before taking action. Prior order records can retain the original terms.
- App actions do not grant staff permissions. For two-person review, use two separately verified test accounts in `sf_test_reviewers`. No finance access is required.

## Pilot limits and retention

| Data | Test handling |
| --- | --- |
| Sign-in starts and recovery attempts | Up to 45 sign-in starts and 8 recovery attempts per network per 10-minute window. Hashed, time-scoped counters use the [Vercel client address](https://vercel.com/docs/headers/request-headers#x-forwarded-for). |
| Account changes and posting | 16 verification starts and 30 posting, reservation or negotiation attempts per account per 10 minutes. Up to 8 reports per account per hour, one per item. Failed attempts count. |
| Verification challenges | Single use, expire in three minutes. |
| Sessions and key history | Sessions expire in 30 days. Security events expire in 90 days. Retired credentials cannot be reused. |
| Reports | Clear dismissals and overturned decisions after 90 days. Keep unresolved and upheld decisions on file. |
| Listing photos | Clear 30 days after withdrawal or expiry outside active holds, open reports or pending appeals. |
| Payment notifications and dispute evidence | Existing daily cleanup and seven-day expiry remain in force. |
| Inventory and transaction records | Retained separately. Closing a case never deletes a collection or accounting record. |

Expiry checks take effect immediately. The first new rate-limit bucket each UTC day triggers database cleanup, so unused test environments can retain expired data until activity resumes. These are pilot defaults. Review account deletion, retained transaction data, incident response, moderation staffing, coordinated abuse and external notifications before broader access.

## Physical-device acceptance check

Use a disposable test account and sample inventory on the stable protected preview. Keep production and staff accounts out of this exercise.

- Register on one phone and save a spare key on a separate device or hardware key. Verify the same inventory appears when signing in on the second device. Try a canceled prompt.
- Remove one key from the other device. Confirm earlier sessions no longer work and the retained key can sign in.
- Save an offline code, sign out and create a replacement key on the second device. Check the original collection, rejected old credentials and one-use recovery behavior. Destroy the test code afterward.
- Check the same flows on Safari with an iPhone or iPad and Chrome on Android, including a shared device. Verify that closing the account panel removes the displayed recovery code.

Automated coverage uses disposable software credentials and a local browser with virtual authenticators. Hardware and synced passkey managers still require the above checks.
