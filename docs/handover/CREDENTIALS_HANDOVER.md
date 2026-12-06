# Secure credentials handover

This file lists **what** must be handed over and **how**, never the values. Do not put secrets in
this repository, email, chat or tickets.

## How

1. The client creates a password manager vault (Bitwarden, 1Password or similar) with at least two client administrators as owners.
2. The development team adds each item below to the vault, then confirms in writing.
3. Where a service allows it, ownership is moved to the client's own account (Atlas organisation, Razorpay account, Meta Business, DLT entity, domain registrar, host). Account logins move rather than being shared.
4. **Rotate after handover**: the client changes every password and regenerates every key the development team has seen (list below), then confirms the site still works (RUNBOOK §3 smoke test). The development team's staff accounts are suspended in Admin › Users and removed from every provider account.
5. Both sides sign the checklist.

## Checklist

| Item | Where it is used | Rotate after handover? | Handed over (date / by) |
| --- | --- | --- | --- |
| Hosting account (web/API) and the environment variables screen | Deploys, environment | Change password, enable 2FA | |
| Worker / VPS host and SSH keys | Worker, ClamAV | Replace SSH keys | |
| MongoDB Atlas organisation (owner role) and the database user in `MONGO_URI` | Database | New database user password, update `MONGO_URI` | |
| Redis account and `REDIS_URL` | Queues | New password | |
| `JWT_ACCESS_SECRET` | Sign-in tokens | Yes (users are signed out once) | |
| `FIELD_ENCRYPTION_KEYS` | Encrypted bank and ID numbers | Add a new version (`2:…`), **keep the old one** | |
| `HASH_PEPPER` | Searchable hashes | **No, never change** (keep it secret) | |
| `NOTIFICATION_WEBHOOK_TOKEN` | Delivery receipts | Yes, update the relay too | |
| Razorpay account (owner) and live key id, key secret, webhook secret | Payments | Regenerate keys and webhook secret | |
| SMS gateway account and the API key inside `SMS_HTTP_URL` | SMS | Regenerate key | |
| DLT portal login (entity, header, templates) | SMS compliance | Change password | |
| Meta Business Manager (admin), WhatsApp system-user token | WhatsApp | New system-user token | |
| SMTP credentials in `SMTP_URL` | Email | New SMTP password | |
| VAPID key pair | Browser push | Optional (rotating ends existing subscriptions) | |
| Domain registrar and DNS | Domain, email records | Change password, enable 2FA | |
| Git repository (owner/admin) | Source code | Remove developer access when support ends | |
| Super Admin accounts on the platform | Administration | Client creates their own, then suspends the developer accounts | |
| Backup storage location and encryption key | Backups | New key for new backups | |

Signed for the client: ______________________ Date: __________

Signed for the development team: ______________________ Date: __________
